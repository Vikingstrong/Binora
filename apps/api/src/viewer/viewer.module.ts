import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { ViewerController } from './viewer.controller.js';
import { ViewerService } from './viewer.service.js';
@Module({ imports: [AuthModule, DatabaseModule], controllers: [ViewerController], providers: [ViewerService] })
export class ViewerModule {}
