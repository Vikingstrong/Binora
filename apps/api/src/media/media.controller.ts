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
        req.method === 'POST' ? 'multipart/form-data' : 'application/json',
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
    @Inject(AuthSettings) private readonly settings: AuthSettings,
  ) {}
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
