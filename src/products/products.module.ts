import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { ProductsController } from './products.controller';
import { AdminProductsController } from './admin-products.controller';
import { ProductsService } from './products.service';
import { AdminProductsService } from './admin-products.service';
import { ProductImagesService } from './product-images.service';

@Module({
  imports: [StorageModule],
  controllers: [ProductsController, AdminProductsController],
  providers: [ProductsService, AdminProductsService, ProductImagesService],
})
export class ProductsModule {}
