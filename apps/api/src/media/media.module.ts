import { PublicationsController } from './publications.controller.js';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { MediaController, MediaMutationGuard } from './media.controller.js';
import { MediaService } from './media.service.js';
import { LocalPhotoStorage } from './local-photo-storage.js';
@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [MediaController, PublicationsController],
  providers: [MediaService, LocalPhotoStorage, MediaMutationGuard],
})
export class MediaModule {}
