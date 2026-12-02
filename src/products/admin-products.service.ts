import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { parseImageDataUrl } from '../storage/data-url';
import { CreateProductDto } from './dto/create-product.dto';
import { toProductResponse } from './product-response.mapper';

@Injectable()
export class AdminProductsService {
  private readonly bucket: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    config: ConfigService,
  ) {
    // Reuses the bucket the design studio already uploads to unless told otherwise.
    this.bucket = config.get<string>('SUPABASE_PRODUCT_BUCKET') || 'shirt-designs';
  }

  async findAll() {
    const products = await this.prisma.product.findMany({
      orderBy: { id: 'desc' },
      include: { images: { orderBy: { sortWeight: 'asc' } } },
    });

    return { success: true, data: products.map(toProductResponse) };
  }

  async create(dto: CreateProductDto) {
    // Decode and validate every image up front, so a bad file in position 5
    // doesn't leave four already-uploaded orphans behind.
    const parsedImages = dto.images.map(parseImageDataUrl);

    const stamp = Date.now();
    const uploaded: { path: string; url: string }[] = [];

    try {
      for (const [index, image] of parsedImages.entries()) {
        const path = `products/${stamp}-${randomBytes(4).toString('hex')}-${index}.${image.extension}`;
        const url = await this.storage.uploadBuffer(this.bucket, path, image.buffer, image.contentType);
        uploaded.push({ path, url });
      }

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
        include: { images: { orderBy: { sortWeight: 'asc' } } },
      });

      return { success: true, data: toProductResponse(product) };
    } catch (error) {
      await this.storage.remove(this.bucket, uploaded.map((file) => file.path));
      throw error;
    }
  }

  async setActive(id: number, isActive: boolean) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Product with ID ${id} not found`);
    }

    const product = await this.prisma.product.update({
      where: { id },
      data: { isActive },
      include: { images: { orderBy: { sortWeight: 'asc' } } },
    });

    return { success: true, data: toProductResponse(product) };
  }
}
