import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import {
  AuthMutationGuard,
  RequireRoles,
  type AuthRequest,
} from '../auth/auth.guards.js';
import { ImageProcessor, type ImageUpload } from '../media/image-processor.js';
import { LocalPhotoStorage } from '../media/local-photo-storage.js';
import { FloorLayoutService } from './floor-layout.service.js';
import {
  FloorLayoutSnapshotDto,
  SaveFloorLayoutDto,
  CopyFloorLayoutDto,
  RangeFloorLayoutDto,
  RangeFloorLayoutResultDto,
} from './floor-layout.dto.js';
@ApiTags('Floor layouts')
@ApiCookieAuth('session')
@Controller('admin/buildings/:buildingId/floors/:number/layout')
@UseGuards(AuthMutationGuard)
@RequireRoles('ADMIN', 'OWNER')
export class FloorLayoutController {
  constructor(
    @Inject(FloorLayoutService) private readonly layouts: FloorLayoutService,
    @Inject(ImageProcessor) private readonly images: ImageProcessor,
    @Inject(LocalPhotoStorage) private readonly storage: LocalPhotoStorage,
  ) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: FloorLayoutSnapshotDto })
  get(
    @Req() r: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('number', ParseIntPipe) n: number,
  ) {
    return this.layouts.get(r.currentUser.id, b, n);
  }
  @Put()
  @Header('Cache-Control', 'no-store')
  @ApiBody({ type: SaveFloorLayoutDto })
  @ApiOkResponse({ type: FloorLayoutSnapshotDto })
  save(
    @Req() r: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('number', ParseIntPipe) n: number,
    @Body() v: unknown,
  ) {
    return this.layouts.save(r.currentUser.id, b, n, v);
  }
  @Post('range-preview')
  @Header('Cache-Control', 'no-store')
  @ApiBody({ type: RangeFloorLayoutDto })
  @ApiCreatedResponse({ type: RangeFloorLayoutResultDto })
  rangePreview(
    @Req() r: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('number', ParseIntPipe) n: number,
    @Body() v: unknown,
  ) {
    return this.layouts.range(r.currentUser.id, b, n, v);
  }
  @Post('range-apply')
  @Header('Cache-Control', 'no-store')
  @ApiBody({ type: RangeFloorLayoutDto })
  @ApiCreatedResponse({ type: RangeFloorLayoutResultDto })
  rangeApply(
    @Req() r: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('number', ParseIntPipe) n: number,
    @Body() v: unknown,
  ) {
    return this.layouts.range(r.currentUser.id, b, n, v, true);
  }
  @Post('copy')
  @Header('Cache-Control', 'no-store')
  @ApiBody({ type: CopyFloorLayoutDto })
  @ApiCreatedResponse({ type: FloorLayoutSnapshotDto })
  copy(
    @Req() r: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('number', ParseIntPipe) n: number,
    @Body() v: unknown,
  ) {
    return this.layouts.copy(r.currentUser.id, b, n, v);
  }
  @Get('drawing')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ description: 'Приватное изображение image/webp' })
  async drawing(
    @Req() r: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('number', ParseIntPipe) n: number,
    @Res() res: Response,
  ) {
    const key = await this.layouts.drawing(r.currentUser.id, b, n);
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(await this.storage.get(key));
  }
  @Post('drawing')
  @Header('Cache-Control', 'no-store')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'revision'],
      properties: {
        file: { type: 'string', format: 'binary' },
        revision: { type: 'integer', minimum: 0 },
      },
    },
  })
  @ApiCreatedResponse({ type: FloorLayoutSnapshotDto })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 1 },
    }),
  )
  async upload(
    @Req() r: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('number', ParseIntPipe) n: number,
    @Body('revision') revision: string,
    @UploadedFile() file: ImageUpload,
  ) {
    await this.layouts.get(r.currentUser.id, b, n);
    const image = await this.images.process(file, {
      maxBytes: 5 * 1024 * 1024,
      minDimension: 100,
      maxDimension: 2400,
    });
    const key = randomUUID() + '.webp';
    await this.storage.put(key, image.data);
    try {
      return await this.layouts.image(
        r.currentUser.id,
        b,
        n,
        Number(revision),
        key,
        image.width,
        image.height,
      );
    } catch (e) {
      await this.storage.remove(key);
      throw e;
    }
  }
}
