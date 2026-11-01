import { CatalogController } from './catalog.controller.js';
import { InventoryMediaController } from './inventory-media.controller.js';
import { ImageProcessor } from './image-processor.js';
import { LogoService } from './logo.service.js';
import { PublicationsController } from './publications.controller.js';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { MediaController, MediaMutationGuard } from './media.controller.js';
import { MediaService } from './media.service.js';
import { LocalPhotoStorage } from './local-photo-storage.js';
@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [
    CatalogController,
    MediaController,
    PublicationsController,
    InventoryMediaController,
  ],
  providers: [
    MediaService,
    LocalPhotoStorage,
    MediaMutationGuard,
    ImageProcessor,
    LogoService,
  ],
})
export class MediaModule {}
