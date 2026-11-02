import {
  PlanEditorDto,
  PlanEditorInputDto,
  editorInput,
} from './plan-editor.dto.js';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { ImageProcessor, type ImageUpload } from '../media/image-processor.js';
import { LocalPhotoStorage } from '../media/local-photo-storage.js';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Res,
  Get,
  Header,
  Inject,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import {
  AuthMutationGuard,
  RequireRoles,
  type AuthRequest,
} from '../auth/auth.guards.js';
import {
  ApartmentInputDto,
  FloorDto,
  GenerateInputDto,
  ManagedApartmentDto,
  PlanDto,
} from './inventory.dto.js';
import { InventoryService } from './inventory.service.js';
class PreviewDto extends ApartmentInputDto {
  @ApiProperty() floor!: number;
}
@ApiTags('Inventory')
@ApiCookieAuth('session')
@Controller('admin/buildings/:buildingId')
@UseGuards(AuthMutationGuard)
@RequireRoles('ADMIN', 'OWNER')
export class InventoryController {
  constructor(
    @Inject(InventoryService) private readonly inventory: InventoryService,
    @Inject(ImageProcessor) private readonly images: ImageProcessor,
    @Inject(LocalPhotoStorage) private readonly storage: LocalPhotoStorage,
  ) {}
  @Header('Cache-Control', 'no-store')
  @Get('plans')
  @ApiOkResponse({ type: [PlanDto] })
  plans(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
  ) {
    return this.inventory.plans(req.currentUser.id, b);
  }
  @Header('Cache-Control', 'no-store')
  @Get('plans/:planId/editor')
  @ApiOkResponse({ type: PlanEditorDto })
  editor(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('planId', ParseUUIDPipe) p: string,
  ) {
    return this.inventory.editor(req.currentUser.id, b, p);
  }
  @Header('Cache-Control', 'no-store')
  @Put('plans/:planId/editor')
  @ApiBody({ type: PlanEditorInputDto })
  @ApiOkResponse({ type: PlanEditorDto })
  saveEditor(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('planId', ParseUUIDPipe) p: string,
    @Body() input: unknown,
  ) {
    return this.inventory.editor(req.currentUser.id, b, p, editorInput(input));
  }
  @Get('plans/:planId/drawing')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ description: 'Приватная подложка редактора, image/webp' })
  async drawing(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('planId', ParseUUIDPipe) p: string,
    @Res() res: Response,
  ) {
    const key = await this.inventory.drawing(req.currentUser.id, b, p);
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(await this.storage.get(key));
  }
  @Post('plans')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'file'],
      properties: {
        name: { type: 'string', maxLength: 160 },
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 1 },
    }),
  )
  @ApiOkResponse({ type: PlanDto })
  async plan(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Body('name') name: string,
    @UploadedFile() file: ImageUpload,
  ) {
    await this.inventory.plans(req.currentUser.id, b);
    const image = await this.images.process(file, {
      maxBytes: 5 * 1024 * 1024,
      minDimension: 100,
      maxDimension: 2400,
    });
    const key = randomUUID() + '.webp';
    await this.storage.put(key, image.data);
    try {
      return await this.inventory.createPlan(
        req.currentUser.id,
        b,
        name ?? '',
        '/api/media/drawings/' + key,
      );
    } catch (e) {
      await this.storage.remove(key);
      throw e;
    }
  }
  @Put('plans/:planId')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'revision', 'mode', 'geometryAction'],
      properties: {
        name: { type: 'string', maxLength: 160 },
        revision: { type: 'integer', minimum: 0 },
        mode: { type: 'string', enum: ['update', 'copy'] },
        geometryAction: { type: 'string', enum: ['keep', 'reset'] },
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiOkResponse({
    schema: { type: 'object', properties: { id: { type: 'string' } } },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 4 },
    }),
  )
  async updatePlan(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('planId', ParseUUIDPipe) id: string,
    @Body()
    data: {
      name?: unknown;
      revision?: unknown;
      mode?: unknown;
      geometryAction?: unknown;
    },
    @UploadedFile() file?: ImageUpload,
  ) {
    await this.inventory.plans(req.currentUser.id, b);
    if (!['update', 'copy'].includes(String(data.mode)))
      throw new BadRequestException();
    let key: string | undefined;
    if (file) {
      const image = await this.images.process(file, {
        maxBytes: 5 * 1024 * 1024,
        minDimension: 100,
        maxDimension: 2400,
      });
      key = randomUUID() + '.webp';
      await this.storage.put(key, image.data);
    }
    try {
      return await this.inventory.managePlan(
        req.currentUser.id,
        b,
        id,
        data,
        key ? '/api/media/drawings/' + key : undefined,
      );
    } catch (e) {
      if (key) await this.storage.remove(key);
      throw e;
    }
  }
  @Delete('plans/:planId')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['revision'],
      properties: { revision: { type: 'integer', minimum: 0 } },
    },
  })
  @ApiOkResponse({
    schema: { type: 'object', properties: { id: { type: 'string' } } },
  })
  removePlan(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('planId', ParseUUIDPipe) id: string,
    @Body() data: { revision?: unknown },
  ) {
    return this.inventory.managePlan(req.currentUser.id, b, id, {
      ...data,
      mode: 'delete',
    });
  }
  @Get('photos/:id')
  async image(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const key = await this.inventory.image(req.currentUser.id, b, id);
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(await this.storage.get(key));
  }
  @Delete('photos/:id')
  @ApiOkResponse({
    schema: { type: 'object', properties: { removed: { type: 'boolean' } } },
  })
  async removePhoto(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const key = await this.inventory.image(req.currentUser.id, b, id, true);
    await this.storage.remove(key);
    return { removed: true };
  }
  @Post('apartments/:id/photos')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 },
    }),
  )
  @ApiOkResponse({
    schema: { type: 'object', properties: { id: { type: 'string' } } },
  })
  async photo(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: ImageUpload,
  ) {
    await this.inventory.plans(req.currentUser.id, b);
    const image = await this.images.process(file, {
      maxBytes: 5 * 1024 * 1024,
      minDimension: 100,
      maxDimension: 2400,
    });
    const key = randomUUID() + '.webp';
    await this.storage.put(key, image.data);
    try {
      return await this.inventory.photo(req.currentUser.id, b, id, key);
    } catch (e) {
      await this.storage.remove(key);
      throw e;
    }
  }
  @Header('Cache-Control', 'no-store')
  @Get('floors')
  @ApiOkResponse({ type: [FloorDto] })
  floors(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
  ) {
    return this.inventory.floors(req.currentUser.id, b);
  }
  @Post('floors/:floor/apartments')
  @ApiBody({ type: ApartmentInputDto })
  @ApiOkResponse({ type: ManagedApartmentDto })
  create(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('floor', ParseIntPipe) f: number,
    @Body() data: unknown,
  ) {
    return this.inventory.save(req.currentUser.id, b, f, data);
  }
  @Put('floors/:floor/apartments/:id')
  @ApiBody({ type: ApartmentInputDto })
  @ApiOkResponse({ type: ManagedApartmentDto })
  update(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Param('floor', ParseIntPipe) f: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() data: unknown,
  ) {
    return this.inventory.save(req.currentUser.id, b, f, data, id);
  }
  @Post('preview')
  @ApiBody({ type: GenerateInputDto })
  @ApiOkResponse({ type: [PreviewDto] })
  preview(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Body() data: unknown,
  ) {
    return this.inventory.generate(req.currentUser.id, b, data, true);
  }
  @Post('generate')
  @ApiBody({ type: GenerateInputDto })
  @ApiOkResponse({ type: [PreviewDto] })
  generate(
    @Req() req: AuthRequest,
    @Param('buildingId', ParseUUIDPipe) b: string,
    @Body() data: unknown,
  ) {
    return this.inventory.generate(req.currentUser.id, b, data, false);
  }
}
