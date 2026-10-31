import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import sharp from 'sharp';
export type ImageUpload = { buffer: Buffer; mimetype: string };
@Injectable()
export class ImageProcessor {
  private processing = 0;
  async process(
    file: ImageUpload | undefined,
    options: { maxBytes: number; minDimension: number; maxDimension: number },
  ) {
    if (
      !file?.buffer?.length ||
      file.buffer.length > options.maxBytes ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)
    )
      throw new BadRequestException();
    if (this.processing >= 2) throw new ServiceUnavailableException();
    this.processing++;
    try {
      const decoder = sharp(file.buffer, {
        limitInputPixels: 24000000,
        failOn: 'warning',
      });
      const metadata = await decoder.metadata();
      if (
        !metadata.format ||
        !['jpeg', 'png', 'webp'].includes(metadata.format) ||
        (metadata.pages ?? 1) > 1 ||
        !metadata.width ||
        !metadata.height ||
        metadata.width < options.minDimension ||
        metadata.height < options.minDimension
      )
        throw new Error('Invalid image');
      const result = await decoder
        .rotate()
        .resize({
          width: options.maxDimension,
          height: options.maxDimension,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: 82 })
        .toBuffer({ resolveWithObject: true });
      return {
        data: result.data,
        width: result.info.width,
        height: result.info.height,
      };
    } catch {
      throw new BadRequestException();
    } finally {
      this.processing--;
    }
  }
}
