import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { ApartmentsController } from './apartments.controller.js';
import { ApartmentsService } from './apartments.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [ApartmentsController],
  providers: [ApartmentsService],
})
export class ApartmentsModule {}
