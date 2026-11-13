import { FloorLayoutService } from './floor-layout.service.js';
import { FloorLayoutController } from './floor-layout.controller.js';
import { ImageProcessor } from '../media/image-processor.js';
import { LocalPhotoStorage } from '../media/local-photo-storage.js';
import { InventoryController } from './inventory.controller.js';
import { InventoryService } from './inventory.service.js';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';
@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [AdminController, InventoryController, FloorLayoutController],
  providers: [
    FloorLayoutService,
    AdminService,
    InventoryService,
    ImageProcessor,
    LocalPhotoStorage,
  ],
})
export class AdminModule {}
