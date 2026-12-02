import { BadRequestException } from '@nestjs/common';

const IMAGE_DATA_URL = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export interface ParsedImage {
  buffer: Buffer;
  contentType: string;
  extension: string;
}

/** Decodes a base64 image data URL, rejecting anything that isn't a reasonably-sized PNG/JPEG/WebP. */
export function parseImageDataUrl(dataUrl: string): ParsedImage {
  const match = IMAGE_DATA_URL.exec(dataUrl);
  if (!match) {
    throw new BadRequestException('Images must be PNG, JPEG or WebP');
  }

  const [, contentType, base64] = match;
  const buffer = Buffer.from(base64, 'base64');

  if (buffer.length === 0) {
    throw new BadRequestException('Image data is empty');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new BadRequestException(`Each image must be under ${MAX_IMAGE_BYTES / (1024 * 1024)}MB`);
  }

  return { buffer, contentType, extension: EXTENSIONS[contentType] };
}
