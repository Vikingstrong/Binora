import {
  constructionStatuses,
  type ConstructionStatus,
} from '../owner/owner.dto.js';
import { LogoDto, logoDto, logoSelect } from './logo.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  Controller,
  Get,
  Header,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiProperty,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { PrismaService } from '../database/prisma.service.js';
import { PhotoDto } from './media.dto.js';
import { PublicErrorDto } from '../common/public-error.dto.js';
const photoSelect = {
  id: true,
  altText: true,
  width: true,
  height: true,
  position: true,
} as const;
const photos = {
  select: photoSelect,
  orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
} satisfies Prisma.Developer$photosArgs;
export const companySelect = {
  description: true,
  id: true,
  name: true,
  photos: { ...photos, where: { projectId: null } },
  logo: { select: logoSelect },
} as const;
export const projectSelect = {
  id: true,
  name: true,
  city: true,
  address: true,
  description: true,
  constructionStatus: true,
  completionYear: true,
  developer: {
    select: {
      phone: true,
      whatsapp: true,
      id: true,
      name: true,
      logo: { select: logoSelect },
    },
  },
  photos,
} as const;
export const photoDto = (p: {
  id: string;
  altText: string;
  width: number;
  height: number;
  position: number;
}): PhotoDto => ({ ...p, url: `/api/media/${p.id}` });
export class PublicDeveloperDto {
  @ApiProperty() description!: string;
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: [PhotoDto] }) photos!: PhotoDto[];
  @ApiProperty({ type: LogoDto, nullable: true }) logo!: LogoDto | null;
}
class DeveloperSummaryDto {
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true }) whatsapp!: string | null;
  @ApiProperty({ type: LogoDto, nullable: true }) logo!: LogoDto | null;
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
}
export class PublicProjectDto {
  @ApiProperty({ enum: constructionStatuses, nullable: true })
  constructionStatus!: ConstructionStatus | null;
  @ApiProperty({ type: Number, nullable: true, minimum: 1900, maximum: 2200 })
  completionYear!: number | null;
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() city!: string;
  @ApiProperty() address!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ type: DeveloperSummaryDto }) developer!: DeveloperSummaryDto;
  @ApiProperty({ type: [PhotoDto] }) photos!: PhotoDto[];
}
@ApiTags('Publications')
@ApiResponse({
  status: 404,
  type: PublicErrorDto,
  description: 'Объект отсутствует или не опубликован',
})
@Controller()
export class PublicationsController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  @Get('developers')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [PublicDeveloperDto] })
  async companies() {
    return (
      await this.db.developer.findMany({
        where: { publicationStatus: 'PUBLISHED' },
        select: companySelect,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      })
    ).map((c) => ({
      ...c,
      photos: c.photos.map(photoDto),
      logo: c.logo ? logoDto(c.logo) : null,
    }));
  }
  @Get('developers/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: PublicDeveloperDto })
  async company(@Param('id', ParseUUIDPipe) id: string) {
    const c = await this.db.developer.findFirst({
      where: { id, publicationStatus: 'PUBLISHED' },
      select: companySelect,
    });
    if (!c) throw new NotFoundException();
    return {
      ...c,
      photos: c.photos.map(photoDto),
      logo: c.logo ? logoDto(c.logo) : null,
    };
  }
  @Get('projects')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [PublicProjectDto] })
  async projects() {
    return (
      await this.db.project.findMany({
        where: {
          publicationStatus: 'PUBLISHED',
          developer: { publicationStatus: 'PUBLISHED' },
        },
        select: projectSelect,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      })
    ).map((p) => ({
      ...p,
      developer: {
        ...p.developer,
        logo: p.developer.logo ? logoDto(p.developer.logo) : null,
      },
      photos: p.photos.map(photoDto),
    }));
  }
  @Get('projects/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: PublicProjectDto })
  async project(@Param('id', ParseUUIDPipe) id: string) {
    const p = await this.db.project.findFirst({
      where: {
        id,
        publicationStatus: 'PUBLISHED',
        developer: { publicationStatus: 'PUBLISHED' },
      },
      select: projectSelect,
    });
    if (!p) throw new NotFoundException();
    return {
      ...p,
      developer: {
        ...p.developer,
        logo: p.developer.logo ? logoDto(p.developer.logo) : null,
      },
      photos: p.photos.map(photoDto),
    };
  }
}
