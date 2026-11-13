import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AuthSettings } from './auth.settings.js';
import { AuthService } from './auth.service.js';
import type { CurrentUserDto } from './auth.dto.js';

export type AuthRequest = Request & { currentUser: CurrentUserDto };
export function sessionToken(
  request: Request,
  name: string,
): string | undefined {
  const values = (request.headers.cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(name + '='));
  if (values.length !== 1) return;
  const token = values[0].slice(name.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}

@Injectable()
export class AuthMutationGuard implements CanActivate {
  constructor(@Inject(AuthSettings) private readonly settings: AuthSettings) {}
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return true;
    if (
      request.headers.origin !== this.settings.origin ||
      request.headers['x-binora-request'] !== '1' ||
      !request.is(
        (request.method === 'PUT' &&
          /^\/admin\/buildings\/[0-9a-f-]{36}\/plans\/[0-9a-f-]{36}$/.test(
            request.path,
          )) ||
          (request.method === 'POST' &&
            /^\/admin\/buildings\/[0-9a-f-]{36}\/(plans|floors\/[0-9]+\/layout\/drawing|apartments\/[0-9a-f-]{36}\/photos)$/.test(
              request.path,
            ))
          ? 'multipart/form-data'
          : 'application/json',
      )
    )
      throw new ForbiddenException();
    return true;
  }
}
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AuthSettings) private readonly settings: AuthSettings,
  ) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    request.currentUser = await this.auth.authenticate(
      sessionToken(request, this.settings.cookieName),
    );
    return true;
  }
}
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<CurrentUserDto['role'][]>(
      'binora.roles',
      [context.getHandler(), context.getClass()],
    );
    if (
      !roles?.includes(
        context.switchToHttp().getRequest<AuthRequest>().currentUser?.role,
      )
    )
      throw new ForbiddenException();
    return true;
  }
}
@Injectable()
export class CompanyGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const { currentUser, params } = context
      .switchToHttp()
      .getRequest<AuthRequest>();
    if (!currentUser) throw new ForbiddenException();
    if (
      currentUser.role !== 'OWNER' &&
      (currentUser.role !== 'ADMIN' ||
        currentUser.developerId !== params.developerId)
    )
      throw new ForbiddenException();
    return true;
  }
}
export const RequireRoles = (...roles: CurrentUserDto['role'][]) =>
  applyDecorators(
    SetMetadata('binora.roles', roles),
    UseGuards(SessionGuard, RolesGuard),
  );

export const RequireCompany = () =>
  applyDecorators(
    SetMetadata('binora.roles', ['ADMIN', 'OWNER']),
    UseGuards(SessionGuard, RolesGuard, CompanyGuard),
  );
