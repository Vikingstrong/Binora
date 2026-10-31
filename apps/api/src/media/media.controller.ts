import { LogoService } from './logo.service.js';
import { LogoDto, CompanyProfileDto } from './logo.dto.js';
import type { ImageUpload } from './image-processor.js';
import {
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
  UploadedFile,
  UseGuards,
  UseInterceptors,
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiOperation,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  RequireRoles,
  sessionToken,
  type AuthRequest,
} from '../auth/auth.guards.js';
import { AuthSettings } from '../auth/auth.settings.js';
import { PublicErrorDto } from '../common/public-error.dto.js';
import { MediaService } from './media.service.js';
import { PhotoDto } from './media.dto.js';
@Injectable()
export class MediaMutationGuard implements CanActivate {
  constructor(@Inject(AuthSettings) private readonly settings: AuthSettings) {}
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    if (req.method === 'GET') return true;
    if (
      req.headers.origin !== this.settings.origin ||
      req.headers['x-binora-request'] !== '1' ||
      !req.is(
        req.method === 'POST' ||
          (req.method === 'PUT' &&
            (req.path.endsWith('/logo') || req.path.endsWith('/profile')))
          ? 'multipart/form-data'
          : 'application/json',
      )
    )
      throw new ForbiddenException();
    return true;
  }
}
@ApiTags('Photos')
@ApiResponse({
  status: 400,
  type: PublicErrorDto,
  description: 'Неверный формат, размер или описание изображения',
})
@ApiResponse({
  status: 401,
  type: PublicErrorDto,
  description: 'Вход не выполнен',
})
@ApiResponse({
  status: 403,
  type: PublicErrorDto,
  description: 'Недостаточно прав или неверный Origin',
})
@ApiResponse({
  status: 404,
  type: PublicErrorDto,
  description: 'Фото или объект не найден',
})
@ApiResponse({
  status: 409,
  type: PublicErrorDto,
  description: 'Лимит фотографий или последнее фото опубликованного объекта',
})
@ApiResponse({
  status: 413,
  type: PublicErrorDto,
  description: 'Файл больше 5 МиБ',
})
@Controller('media')
@UseGuards(MediaMutationGuard)
export class MediaController {
  constructor(
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(LogoService) private readonly logos: LogoService,
    @Inject(AuthSettings) private readonly settings: AuthSettings,
  ) {}
  @Get('developers/:id/logo')
  @RequireRoles('OWNER', 'ADMIN')
  @ApiCookieAuth('session')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({
    schema: {
      nullable: true,
      allOf: [{ $ref: '#/components/schemas/LogoDto' }],
    },
  })
  async logo(
    @Req() req: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ) {
    response.setHeader('Cache-Control', 'no-store');
    response.json(await this.logos.metadata(req.currentUser.id, id));
  }
  @Post('developers/:id/logo')
  @ApiTags('Company logos')
  @ApiOperation({
    summary: 'Добавить первый логотип компании',
    description:
      'multipart/form-data: file (обязательно), altText (необязательно). Повторное создание — 409 LOGO_EXISTS.',
  })
  @ApiResponse({
    status: 409,
    type: PublicErrorDto,
    description: 'LOGO_EXISTS: используйте PUT для замены',
  })
  @ApiResponse({
    status: 413,
    type: PublicErrorDto,
    description: 'Логотип больше 2 МиБ',
  })
  @RequireRoles('OWNER', 'ADMIN')
  @ApiCookieAuth('session')
  @Header('Cache-Control', 'no-store')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        altText: { type: 'string', maxLength: 160 },
      },
    },
  })
  @ApiCreatedResponse({
    type: LogoDto,
    description:
      'Первый логотип создан. Если логотип уже есть — 409 LOGO_EXISTS.',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 2 * 1024 * 1024,
        files: 1,
        fields: 1,
        parts: 2,
        fieldSize: 1000,
      },
    }),
  )
  createLogo(
    @Req() req: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: ImageUpload | undefined,
    @Body() body: unknown,
  ) {
    return this.logos.save(req.currentUser.id, id, file, body, false);
  }
  @Put('developers/:id/logo')
  @ApiTags('Company logos')
  @ApiOperation({
    summary: 'Заменить логотип компании',
    description:
      'multipart/form-data: file (обязательно), altText (необязательно). Если логотипа ещё нет — 404; сначала используйте POST.',
  })
  @ApiResponse({
    status: 413,
    type: PublicErrorDto,
    description: 'Логотип больше 2 МиБ',
  })
  @RequireRoles('OWNER', 'ADMIN')
  @ApiCookieAuth('session')
  @Header('Cache-Control', 'no-store')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        altText: { type: 'string', maxLength: 160 },
      },
    },
  })
  @ApiOkResponse({
    type: LogoDto,
    description: 'Логотип заменён. Если логотипа ещё нет — 404.',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 2 * 1024 * 1024,
        files: 1,
        fields: 1,
        parts: 2,
        fieldSize: 1000,
      },
    }),
  )
  replaceLogo(
    @Req() req: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: ImageUpload | undefined,
    @Body() body: unknown,
  ) {
    return this.logos.save(req.currentUser.id, id, file, body, true);
  }
  @Put('developers/:id/profile')
  @ApiTags('Company logos')
  @ApiOperation({
    summary: 'Сохранить название, описание и логотип компании одной операцией',
  })
  @RequireRoles('OWNER', 'ADMIN')
  @ApiCookieAuth('session')
  @Header('Cache-Control', 'no-store')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'description'],
      properties: {
        name: { type: 'string', maxLength: 160 },
        description: { type: 'string', maxLength: 5000 },
        phone: {
          type: 'string',
          description: 'Международный номер с +; пустая строка удаляет контакт',
        },
        whatsapp: {
          type: 'string',
          description: 'Номер WhatsApp с кодом страны и +',
        },
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiOkResponse({ type: CompanyProfileDto })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 2 * 1024 * 1024,
        files: 1,
        fields: 4,
        parts: 5,
        fieldSize: 20000,
      },
    }),
  )
  saveProfile(
    @Req() req: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: ImageUpload | undefined,
    @Body() body: unknown,
  ) {
    return this.logos.saveProfile(req.currentUser.id, id, file, body);
  }
  @Get('logos/:id')
  @ApiProduces('image/webp')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  async logoImage(
    @Req() req: AuthRequest,
    @Res() res: Response,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.logos.image(
      id,
      sessionToken(req, this.settings.cookieName),
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'image/webp');
    res.send(data);
  }
  @Get('developers/:id')
  @RequireRoles('OWNER', 'ADMIN')
  @ApiCookieAuth('session')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [PhotoDto] })
  company(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.media.list(req.currentUser.id, { kind: 'developer', id });
  }
  @Get('projects/:id')
  @RequireRoles('OWNER', 'ADMIN')
  @ApiCookieAuth('session')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [PhotoDto] })
  project(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.media.list(req.currentUser.id, { kind: 'project', id });
  }
  @Post(':kind/:id')
  @RequireRoles('OWNER', 'ADMIN')
  @ApiCookieAuth('session')
  @Header('Cache-Control', 'no-store')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'altText'],
      properties: {
        file: { type: 'string', format: 'binary' },
        altText: { type: 'string', maxLength: 160 },
      },
    },
  })
  @ApiCreatedResponse({ type: PhotoDto })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
        fields: 1,
        parts: 2,
        fieldSize: 1000,
      },
    }),
  )
  upload(
    @Req() req: AuthRequest,
    @Param('kind') kind: string,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: { buffer: Buffer; mimetype: string } | undefined,
    @Body() body: unknown,
  ) {
    if (!['developers', 'projects'].includes(kind))
      throw new ForbiddenException();
    return this.media.upload(
      req.currentUser.id,
      { kind: kind === 'developers' ? 'developer' : 'project', id },
      file,
      body,
    );
  }
  @Put(':id/cover')
  @RequireRoles('OWNER', 'ADMIN')
  @ApiCookieAuth('session')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [PhotoDto] })
  cover(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.media.cover(req.currentUser.id, id);
  }
  @Delete(':id')
  @RequireRoles('OWNER', 'ADMIN')
  @ApiCookieAuth('session')
  @Header('Cache-Control', 'no-store')
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.media.remove(req.currentUser.id, id);
  }
  @Get(':id')
  @ApiProduces('image/webp')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  async image(
    @Req() req: AuthRequest,
    @Res() res: Response,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.media.image(
      id,
      sessionToken(req, this.settings.cookieName),
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'image/webp');
    res.send(data);
  }
}
