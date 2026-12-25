import { PrismaService } from '../prisma/prisma.service';
import { ProductResponse } from './product-response.mapper';
export declare class ProductsService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    private toProductResponse;
    findAll(category?: string): Promise<ProductResponse[]>;
    findPricesByIds(ids: number[]): Promise<Record<number, number>>;
    findOne(id: number): Promise<ProductResponse>;
}
