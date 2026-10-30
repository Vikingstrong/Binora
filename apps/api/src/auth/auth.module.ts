import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthSettings } from './auth.settings.js';
import { AuthRateLimitService } from './auth-rate-limit.service.js';
import {
  AuthMutationGuard,
  SessionGuard,
  RolesGuard,
  CompanyGuard,
} from './auth.guards.js';
import {
  ConfirmPasswordPipe,
  TransferOwnerPipe,
  CredentialsPipe,
} from './auth.dto.js';

@Module({
  imports: [DatabaseModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthSettings,
    AuthRateLimitService,
    AuthMutationGuard,
    SessionGuard,
    RolesGuard,
    CompanyGuard,
    CredentialsPipe,
    ConfirmPasswordPipe,
    TransferOwnerPipe,
  ],
  exports: [
    AuthService,
    AuthSettings,
    SessionGuard,
    RolesGuard,
    CompanyGuard,
    AuthMutationGuard,
  ],
})
export class AuthModule {}
