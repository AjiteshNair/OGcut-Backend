import { ProductsService } from './products.service';
export declare class ProductsController {
    private readonly productsService;
    constructor(productsService: ProductsService);
    getProducts(category?: string): Promise<import("./product-response.mapper").ProductResponse[]>;
    getProductPrices(ids?: string): Promise<Record<number, number>>;
    getProductById(id: number): Promise<import("./product-response.mapper").ProductResponse>;
}
