import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProductResponse, toProductResponse } from './product-response.mapper';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(category?: string): Promise<ProductResponse[]> {
    const products = await this.prisma.product.findMany({
      where: {
        isActive: true,
        type: 'STANDARD',
        ...(category ? { category: { equals: category, mode: 'insensitive' } } : {}),
      },
      include: {
        images: {
          orderBy: {
            sortWeight: 'asc', // Keeps them in the correct custom order for cycling
          },
        },
      },
      orderBy: {
        id: 'asc',
      },
    });

    return products.map(toProductResponse);
  }

  async findPricesByIds(ids: number[]): Promise<Record<number, number>> {
    if (ids.length === 0) return {};

    const products = await this.prisma.product.findMany({
      where: {
        id: { in: ids },
        isActive: true,
      },
      select: {
        id: true,
        price: true,
      },
    });

    return products.reduce((acc, product) => {
      // Prisma Decimal type converted to JS number
      acc[product.id] = Number(product.price);
      return acc;
    }, {} as Record<number, number>);
  }

  async findOne(id: number): Promise<ProductResponse> {
    const product = await this.prisma.product.findFirst({
      // Hidden items behave as if they don't exist for the public store.
      where: { id, isActive: true },
      include: {
        images: {
          orderBy: {
            sortWeight: 'asc', // DB-level sorting ensures correct sequence
          },
        },
      },
    });

    if (!product) {
      throw new NotFoundException(`Product with ID ${id} not found`);
    }

    return toProductResponse(product);
  }
}
