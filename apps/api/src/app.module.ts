import { ViewerModule } from './viewer/viewer.module.js';
import { MessagesModule } from './messages/messages.module.js';
import { MediaModule } from './media/media.module.js';
import { AdminModule } from './admin/admin.module.js';
import { OwnerModule } from './owner/owner.module.js';
import { AuthModule } from './auth/auth.module.js';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { ApartmentsModule } from './apartments/apartments.module.js';
import { PublicErrorFilter } from './common/public-error.filter.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ApartmentsModule,
    ViewerModule,
    AuthModule,
    OwnerModule,
    AdminModule,
    MediaModule,
    MessagesModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_FILTER, useClass: PublicErrorFilter }],
})
export class AppModule {}
