import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { StorageService } from '../storage/storage.service';
import { parseImageDataUrl } from '../storage/data-url';

export const PRODUCT_IMAGE_PREFIX = 'products/';

export interface UploadedImage {
  path: string;
  url: string;
}

/**
 * Everything about getting product photos in and out of storage, so the
 * create and update flows in AdminProductsService only deal with products.
 */
@Injectable()
export class ProductImagesService {
  private readonly bucket: string;

  constructor(
    private readonly storage: StorageService,
    config: ConfigService,
  ) {
    // Reuses the bucket the design studio already uploads to unless told otherwise.
    this.bucket = config.get<string>('SUPABASE_PRODUCT_BUCKET') || 'shirt-designs';
  }

  /**
   * Decodes and uploads base64 images, returning them in the same order.
   * Everything is validated before the first upload, and if any upload
   * fails the ones already stored are removed again.
   */
  async uploadAll(dataUrls: string[]): Promise<UploadedImage[]> {
    const parsedImages = dataUrls.map(parseImageDataUrl);

    const stamp = Date.now();
    const uploaded: UploadedImage[] = [];

    try {
      for (const [index, image] of parsedImages.entries()) {
        const path = `${PRODUCT_IMAGE_PREFIX}${stamp}-${randomBytes(4).toString('hex')}-${index}.${image.extension}`;
        const url = await this.storage.uploadBuffer(this.bucket, path, image.buffer, image.contentType);
        uploaded.push({ path, url });
      }
      return uploaded;
    } catch (error) {
      await this.discard(uploaded);
      throw error;
    }
  }

  /** Removes files this service just uploaded (used when a later step fails). */
  async discard(uploaded: UploadedImage[]): Promise<void> {
    await this.storage.remove(this.bucket, uploaded.map((file) => file.path));
  }

  /**
   * Removes the stored files behind a list of public URLs. Only files this
   * service itself uploaded (inside products/ in our bucket) are ever
   * touched — photos from anywhere else, such as older catalog items, are
   * left alone.
   */
  async removeByUrls(urls: string[]): Promise<void> {
    const paths = urls.map((url) => this.pathFromUrl(url)).filter((path): path is string => path !== null);
    await this.storage.remove(this.bucket, paths);
  }

  private pathFromUrl(url: string): string | null {
    const marker = `/storage/v1/object/public/${this.bucket}/`;
    const index = url.indexOf(marker);
    if (index === -1) return null;

    let path: string;
    try {
      path = decodeURIComponent(url.slice(index + marker.length).split('?')[0]);
    } catch {
      return null;
    }

    return path.startsWith(PRODUCT_IMAGE_PREFIX) ? path : null;
  }
}
