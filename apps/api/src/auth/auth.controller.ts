import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { AuthSettings } from './auth.settings.js';
import { AuthRateLimitService } from './auth-rate-limit.service.js';
import {
  AuthMutationGuard,
  RequireCompany,
  RequireRoles,
  SessionGuard,
  sessionToken,
  type AuthRequest,
} from './auth.guards.js';
import {
  AssignAdminDto,
  ConfirmPasswordDto,
  ConfirmPasswordPipe,
  TransferOwnerDto,
  TransferOwnerPipe,
  AuthCompanyDto,
  CredentialsDto,
  CredentialsPipe,
  CurrentUserDto,
  uuidPattern,
} from './auth.dto.js';
import { PublicErrorDto } from '../common/public-error.dto.js';

@ApiTags('Auth')
@ApiResponse({
  status: 400,
  description: 'Некорректный запрос',
  type: PublicErrorDto,
})
@ApiResponse({
  status: 401,
  description: 'Вход не выполнен или сессия истекла',
  type: PublicErrorDto,
})
@ApiResponse({
  status: 403,
  description: 'Доступ запрещён',
  type: PublicErrorDto,
})
@ApiResponse({
  status: 409,
  description: 'Не удалось зарегистрироваться с этими данными',
  type: PublicErrorDto,
})
@ApiResponse({
  status: 429,
  description: 'Слишком много попыток, повторите через 15 минут',
  type: PublicErrorDto,
})
@ApiResponse({
  status: 503,
  description: 'Сервис временно недоступен',
  type: PublicErrorDto,
})
@Controller('auth')
@UseGuards(AuthMutationGuard)
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AuthSettings) private readonly settings: AuthSettings,
    @Inject(AuthRateLimitService) private readonly limits: AuthRateLimitService,
  ) {}
  private token(request: Request) {
    return sessionToken(request, this.settings.cookieName);
  }
  private cookie(response: Response, token: string) {
    response.cookie(this.settings.cookieName, token, {
      ...this.settings.cookieOptions,
      maxAge: this.settings.ttlMs,
    });
  }
  @Post('register')
  @Header('Cache-Control', 'no-store')
  @ApiBody({ type: CredentialsDto })
  @ApiCreatedResponse({ type: CurrentUserDto })
  async register(
    @Body(CredentialsPipe) credentials: CredentialsDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.limits.consume(request.ip ?? 'unknown', credentials.email);
    const result = await this.auth.register(credentials, this.token(request));
    this.cookie(response, result.token);
    return result.user;
  }
  @Post('login')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @ApiBody({ type: CredentialsDto })
  @ApiOkResponse({ type: CurrentUserDto })
  async login(
    @Body(CredentialsPipe) credentials: CredentialsDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.limits.consume(request.ip ?? 'unknown', credentials.email);
    const result = await this.auth.login(credentials, this.token(request));
    this.cookie(response, result.token);
    return result.user;
  }
  @Get('me')
  @Header('Cache-Control', 'no-store')
  @UseGuards(SessionGuard)
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: CurrentUserDto })
  me(@Req() request: AuthRequest) {
    return request.currentUser;
  }
  @Post('logout')
  @Header('Cache-Control', 'no-store')
  @HttpCode(204)
  @ApiNoContentResponse()
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.logout(this.token(request));
    response.clearCookie(this.settings.cookieName, this.settings.cookieOptions);
  }
  @Delete('account')
  @Header('Cache-Control', 'no-store')
  @UseGuards(SessionGuard)
  @ApiCookieAuth('session')
  @HttpCode(204)
  @ApiBody({ type: ConfirmPasswordDto })
  @ApiNoContentResponse({
    description:
      'Аккаунт и все его сессии удалены; компании и объекты недвижимости сохранены.',
  })
  async deleteAccount(
    @Body(ConfirmPasswordPipe) data: ConfirmPasswordDto,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.limits.consume(
      request.ip ?? 'unknown',
      request.currentUser.email,
    );
    await this.auth.deleteAccount(request.currentUser.id, data.password);
    response.clearCookie(this.settings.cookieName, this.settings.cookieOptions);
  }
  @Post('owner/transfer')
  @Header('Cache-Control', 'no-store')
  @RequireRoles('OWNER')
  @ApiCookieAuth('session')
  @HttpCode(204)
  @ApiBody({ type: TransferOwnerDto })
  @ApiNoContentResponse({
    description:
      'Роль Owner передана. Все сессии обоих аккаунтов отозваны; войдите заново.',
  })
  async transferOwner(
    @Body(TransferOwnerPipe) data: TransferOwnerDto,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.limits.consume(
      request.ip ?? 'unknown',
      request.currentUser.email,
    );
    await this.auth.transferOwner(
      request.currentUser.id,
      data.userId,
      data.password,
    );
    response.clearCookie(this.settings.cookieName, this.settings.cookieOptions);
  }
  @Put('admins/:userId')
  @Header('Cache-Control', 'no-store')
  @RequireRoles('OWNER')
  @ApiCookieAuth('session')
  @ApiBody({ type: AssignAdminDto })
  @ApiOkResponse({ type: CurrentUserDto })
  assign(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() value: unknown,
    @Req() request: AuthRequest,
  ) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new BadRequestException();
    const data = value as Record<string, unknown>;
    if (
      Object.keys(data).length !== 1 ||
      !('developerId' in data) ||
      (data.developerId !== null &&
        (typeof data.developerId !== 'string' ||
          !uuidPattern.test(data.developerId)))
    )
      throw new BadRequestException();
    return this.auth.assignAdmin(
      request.currentUser.id,
      userId,
      data.developerId as string | null,
    );
  }
  @Get('company/:developerId')
  @Header('Cache-Control', 'no-store')
  @RequireCompany()
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: AuthCompanyDto })
  company(@Param('developerId', new ParseUUIDPipe()) developerId: string) {
    return this.auth.company(developerId);
  }
}
