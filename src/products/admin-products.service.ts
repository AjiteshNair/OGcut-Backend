import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductImagesService } from './product-images.service';
import { toProductResponse } from './product-response.mapper';

const WITH_IMAGES = { images: { orderBy: { sortWeight: 'asc' } } } satisfies Prisma.ProductInclude;

@Injectable()
export class AdminProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly productImages: ProductImagesService,
  ) {}

  async findAll() {
    const products = await this.prisma.product.findMany({
      orderBy: { id: 'desc' },
      include: WITH_IMAGES,
    });

    return { success: true, data: products.map(toProductResponse) };
  }

  async create(dto: CreateProductDto) {
    const uploaded = await this.productImages.uploadAll(dto.images);

    try {
      const product = await this.prisma.product.create({
        data: {
          name: dto.name.trim(),
          desc: dto.desc.trim(),
          price: dto.price,
          type: dto.type ?? 'STANDARD',
          category: dto.category?.trim() || null,
          isActive: dto.isActive ?? true,
          images: {
            create: uploaded.map((file, index) => ({ imgurl: file.url, sortWeight: index })),
          },
        },
        include: WITH_IMAGES,
      });

      return { success: true, data: toProductResponse(product) };
    } catch (error) {
      await this.productImages.discard(uploaded);
      throw error;
    }
  }

  async update(id: number, dto: UpdateProductDto) {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: { images: true },
    });
    if (!existing) {
      throw new NotFoundException(`Product with ID ${id} not found`);
    }

    const fields: Prisma.ProductUpdateInput = {
      ...(dto.name !== undefined && { name: dto.name.trim() }),
      ...(dto.desc !== undefined && { desc: dto.desc.trim() }),
      ...(dto.price !== undefined && { price: dto.price }),
      ...(dto.type !== undefined && { type: dto.type }),
      ...(dto.category !== undefined && { category: dto.category.trim() || null }),
      ...(dto.isActive !== undefined && { isActive: dto.isActive }),
    };

    // Fields only — no photo changes requested.
    if (dto.images === undefined) {
      const product = await this.prisma.product.update({ where: { id }, data: fields, include: WITH_IMAGES });
      return { success: true, data: toProductResponse(product) };
    }

    // Work out which entries are existing photos to keep and which are new uploads.
    const existingByUrl = new Map(existing.images.map((image) => [image.imgurl, image]));
    const kept: { id: number; position: number }[] = [];
    const incoming: { dataUrl: string; position: number }[] = [];
    const seen = new Set<string>();

    dto.images.forEach((entry, position) => {
      if (entry.startsWith('data:')) {
        incoming.push({ dataUrl: entry, position });
        return;
      }

      const match = existingByUrl.get(entry);
      if (!match) {
        throw new BadRequestException('An image in the list does not belong to this product');
      }
      if (seen.has(entry)) {
        throw new BadRequestException('The same photo appears more than once');
      }
      seen.add(entry);
      kept.push({ id: match.id, position });
    });

    const keptIds = kept.map((image) => image.id);
    const removedUrls = existing.images.filter((image) => !keptIds.includes(image.id)).map((image) => image.imgurl);

    const uploaded = await this.productImages.uploadAll(incoming.map((image) => image.dataUrl));

    try {
      // One transaction: either the product, its removed photos, the new
      // order and the new photos all change together, or none of it does.
      await this.prisma.$transaction([
        this.prisma.productImage.deleteMany({ where: { pid: id, id: { notIn: keptIds } } }),
        ...kept.map((image) =>
          this.prisma.productImage.update({ where: { id: image.id }, data: { sortWeight: image.position } }),
        ),
        ...incoming.map((image, index) =>
          this.prisma.productImage.create({
            data: { pid: id, imgurl: uploaded[index].url, sortWeight: image.position },
          }),
        ),
        this.prisma.product.update({ where: { id }, data: fields }),
      ]);
    } catch (error) {
      await this.productImages.discard(uploaded);
      throw error;
    }

    // Only after the database change has committed is it safe to delete the old files.
    await this.productImages.removeByUrls(removedUrls);

    const product = await this.prisma.product.findUnique({ where: { id }, include: WITH_IMAGES });
    return { success: true, data: toProductResponse(product!) };
  }

  /**
   * Permanently deletes a product and its photos. Refused (409) when the item
   * is the design studio's base product or appears in any past order — order
   * history must keep pointing at real products, so those can only be hidden.
   */
  async remove(id: number) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { images: true },
    });
    if (!product) {
      throw new NotFoundException(`Product with ID ${id} not found`);
    }

    if (product.type === 'CUSTOMIZABLE') {
      throw new ConflictException(
        'Customizable base items power the design studio and can’t be deleted. Hide it from the store instead if needed.',
      );
    }

    const orderCount = await this.prisma.orderItem.count({ where: { pid: id } });
    if (orderCount > 0) {
      throw new ConflictException(
        `This item appears in ${orderCount} past order${orderCount === 1 ? '' : 's'}, so it can’t be deleted. Hide it from the store instead.`,
      );
    }

    try {
      // Photo rows are removed with the product by the database (onDelete: Cascade).
      await this.prisma.product.delete({ where: { id } });
    } catch (error) {
      // An order was placed for it between the check above and now — the
      // database's own Restrict rule caught it.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new ConflictException('This item was just ordered, so it can’t be deleted. Hide it from the store instead.');
      }
      throw error;
    }

    // Only after the database row is gone is it safe to delete the files.
    await this.productImages.removeByUrls(product.images.map((image) => image.imgurl));

    return { success: true, data: { id } };
  }

  async setActive(id: number, isActive: boolean) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Product with ID ${id} not found`);
    }

    const product = await this.prisma.product.update({
      where: { id },
      data: { isActive },
      include: WITH_IMAGES,
    });

    return { success: true, data: toProductResponse(product) };
  }
}
