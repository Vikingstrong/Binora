import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PublicApartmentDto } from './public-apartment.dto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';

// Explicit allowlist: private JSON geometry and internal metadata are never selected.
export const publicApartmentSelect = {
  description: true,
  photos: { select: { id: true }, orderBy: { createdAt: 'asc' } },
  id: true,
  number: true,
  rooms: true,
  area: true,
  price: true,
  currency: true,
  status: true,
  floorPlan: { select: { drawingUrl: true, geometryVersion: true } },
  floor: {
    select: {
      number: true,
      building: {
        select: {
          name: true,
          floorsCount: true,
          project: {
            select: {
              id: true,
              name: true,
              city: true,
              address: true,
              developer: { select: { id: true, name: true } },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.ApartmentSelect;

@Injectable()
export class ApartmentsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(projectId: string) {
    const rows = await this.prisma.apartment.findMany({
      where: {
        publicationStatus: 'PUBLISHED',
        floor: {
          building: {
            projectId,
            project: {
              publicationStatus: 'PUBLISHED',
              developer: { publicationStatus: 'PUBLISHED' },
            },
          },
        },
      },
      select: publicApartmentSelect,
      orderBy: [{ id: 'asc' }],
    });
    return rows.map((row) => this.serialize(row));
  }
  async findPublic(id: string): Promise<PublicApartmentDto> {
    const row = await this.prisma.apartment.findFirst({
      where: {
        id,
        publicationStatus: 'PUBLISHED',
        floor: {
          building: {
            project: {
              publicationStatus: 'PUBLISHED',
              developer: { publicationStatus: 'PUBLISHED' },
            },
          },
        },
      },
      select: publicApartmentSelect,
    });
    // Draft and nonexistent IDs have the same public behavior.
    if (!row) throw new NotFoundException();
    return this.serialize(row);
  }
  private serialize(
    row: Prisma.ApartmentGetPayload<{ select: typeof publicApartmentSelect }>,
  ): PublicApartmentDto {
    return {
      description: row.description,
      photos: row.photos.map((p) => `/api/media/apartment-photos/${p.id}`),
      id: row.id,
      number: row.number,
      rooms: row.rooms,
      area: row.area.toFixed(2),
      price: row.price?.toFixed(2) ?? null,
      currency: row.currency,
      status: row.status,
      floor: row.floor.number,
      building: {
        name: row.floor.building.name,
        floorsCount: row.floor.building.floorsCount,
      },
      project: {
        id: row.floor.building.project.id,
        name: row.floor.building.project.name,
        city: row.floor.building.project.city,
        address: row.floor.building.project.address,
      },
      developer: {
        id: row.floor.building.project.developer.id,
        name: row.floor.building.project.developer.name,
      },
      drawingUrl: row.floorPlan?.drawingUrl ?? null,
      has3d: row.floorPlan?.geometryVersion != null,
    };
  }
}
