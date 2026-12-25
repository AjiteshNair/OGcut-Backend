import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { ProductType } from '@prisma/client';

/** Every field is optional — only what's sent gets changed. */
export class UpdateProductDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  desc?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  price?: number;

  @IsOptional()
  @IsEnum(ProductType)
  type?: ProductType;

  /** An empty string clears the category. */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  category?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  /**
   * The complete, final photo list in display order (first = cover). Each
   * entry is either the URL of a photo this product already has (kept) or a
   * base64 data URL (new upload). Any existing photo left out is removed.
   */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @Matches(/^(data:image\/(png|jpeg|webp);base64,|https?:\/\/)/, {
    each: true,
    message: 'Each image must be an existing photo URL or a PNG, JPEG or WebP data URL',
  })
  images?: string[];
}
