import {
  Controller,
  Get,
  Header,
  Inject,
  NotFoundException,
  Param,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { PrismaService } from '../database/prisma.service.js';
import { LocalPhotoStorage } from './local-photo-storage.js';
@Controller('media')
export class InventoryMediaController {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(LocalPhotoStorage) private readonly storage: LocalPhotoStorage,
  ) {}
  @Get('drawings/:key')
  @Header('Content-Type', 'image/webp')
  @Header('X-Content-Type-Options', 'nosniff')
  async drawing(@Param('key') key: string, @Res() res: Response) {
    if (
      !/^[0-9a-f-]{36}\.webp$/.test(key) ||
      !(await this.db.floorPlan.findFirst({
        where: {
          drawingUrl: '/api/media/drawings/' + key,
          apartments: {
            some: {
              publicationStatus: 'PUBLISHED',
              floor: {
                building: {
                  project: {
                    publicationStatus: 'PUBLISHED',
                    developer: { publicationStatus: 'PUBLISHED' },
                  },
                },
              },
            },
          },
        },
      }))
    )
      throw new NotFoundException();
    res.send(await this.storage.get(key));
  }
  @Get('apartment-photos/:id')
  @Header('Content-Type', 'image/webp')
  @Header('X-Content-Type-Options', 'nosniff')
  async photo(@Param('id') id: string, @Res() res: Response) {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new NotFoundException();
    const p = await this.db.apartmentPhoto.findFirst({
      where: {
        id,
        apartment: {
          publicationStatus: 'PUBLISHED',
          floor: {
            building: {
              project: {
                publicationStatus: 'PUBLISHED',
                developer: { publicationStatus: 'PUBLISHED' },
              },
            },
          },
        },
      },
    });
    if (!p) throw new NotFoundException();
    res.send(await this.storage.get(p.storageKey));
  }
}
