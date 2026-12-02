import { Prisma } from '@prisma/client';

export interface ProductResponse {
  id: number;
  name: string;
  desc: string;
  price: number;
  type: string;
  category?: string;
  isActive: boolean;
  images: string[];
}

export type ProductWithImages = Prisma.ProductGetPayload<{ include: { images: true } }>;

/** Shapes a product (with its images) for JSON responses — shared by the public catalog and the admin panel. */
export function toProductResponse(product: ProductWithImages): ProductResponse {
  return {
    id: product.id,
    name: product.name,
    desc: product.desc,
    price: Number(product.price),
    type: product.type,
    category: product.category ?? undefined,
    isActive: product.isActive,
    images: [...product.images].sort((a, b) => a.sortWeight - b.sortWeight).map((img) => img.imgurl),
  };
}
