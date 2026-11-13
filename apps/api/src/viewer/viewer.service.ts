import { readBuildingAssembly } from '../admin/floor-layout.service.js';
import { readProjectEnvironment } from '../admin/project-environment.js';
import { isDeepStrictEqual } from 'node:util';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  parseGeometry,
  parseFurniture,
  reconcileFurniture,
  furniturePlacementCheck,
  type FloorPlanGeometry,
} from '@binora/geometry';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { viewerSetting } from './viewer-setting.js';
import { furnitureInput } from './furniture.input.js';
export function viewableGeometry(
  value: unknown,
  version: number | null,
): FloorPlanGeometry | null {
  if (version !== 1 || !value || typeof value !== 'object') return null;
  const raw = value as { points?: unknown; walls?: unknown };
  if (
    !Array.isArray(raw.points) ||
    !Array.isArray(raw.walls) ||
    raw.points.length > 1000 ||
    raw.walls.length > 1000
  )
    return null;
  try {
    const geometry = parseGeometry(value);
    // Rendering bounds, shared with the first editor UI; don't charge for unusable scenes.
    if (
      !geometry.walls.length ||
      geometry.walls.length > 1000 ||
      geometry.points.length > 1000 ||
      geometry.points.some(
        (p) => Math.abs(p.x) > 10000 || Math.abs(p.z) > 10000,
      ) ||
      geometry.defaults.height > 1000 ||
      geometry.defaults.thickness > 1000 ||
      geometry.walls.some(
        (w) => (w.height ?? 0) > 1000 || (w.thickness ?? 0) > 1000,
      )
    )
      return null;
    return geometry;
  } catch {
    return null;
  }
}
@Injectable()
export class ViewerService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  private run<T>(
    actor: string,
    apartmentId: string,
    work: (
      tx: Prisma.TransactionClient,
      state: {
        buildingId: string;
        floorId: string;
        setting: ReturnType<typeof viewerSetting>;
        sourcePlanId: string | null;
        sourceRevision: number;
        geometry: FloorPlanGeometry | null;
        number: string;
      },
    ) => Promise<T>,
  ) {
    return this.db.$transaction(
      async (tx) => {
        // Serialize personal furniture changes for this user.
        // Role/deactivation changes also update this row and therefore cannot pass the lock.
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${actor}::uuid FOR UPDATE`;
        const user = await tx.user.findUnique({
          where: { id: actor },
          select: { isActive: true },
        });
        if (!user?.isActive) throw new UnauthorizedException();
        const apartment = await tx.apartment.findFirst({
          where: {
            id: apartmentId,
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
          select: {
            number: true,
            floor: {
              select: {
                id: true,
                number: true,
                building: {
                  select: { id: true, projectId: true, floorsCount: true },
                },
              },
            },
            floorPlan: {
              select: {
                id: true,
                editorRevision: true,
                geometry: true,
                geometryVersion: true,
              },
            },
          },
        });
        if (!apartment) throw new NotFoundException();
        const geometry = apartment.floorPlan
          ? viewableGeometry(
              apartment.floorPlan.geometry,
              apartment.floorPlan.geometryVersion,
            )
          : null;
        return work(tx, {
          buildingId: apartment.floor.building.id,
          floorId: apartment.floor.id,
          setting: viewerSetting(
            apartment.floor.building.projectId,
            apartment.floor.number,
            apartment.floor.building.floorsCount,
          ),
          geometry,
          number: apartment.number,
          sourcePlanId: apartment.floorPlan?.id ?? null,
          sourceRevision: apartment.floorPlan?.editorRevision ?? 0,
        });
      },
      { timeout: 15000 },
    );
  }
  status(actor: string, apartmentId: string) {
    return this.run(actor, apartmentId, async (_tx, state) => {
      return { apartmentId, available: state.geometry !== null };
    });
  }
  async unlock(actor: string, apartmentId: string, input: unknown) {
    if (
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      Object.keys(input).length
    )
      throw new BadRequestException();
    return this.status(actor, apartmentId);
  }
  geometry(actor: string, apartmentId: string) {
    return this.run(actor, apartmentId, async (_tx, state) => {
      if (!state.geometry)
        throw new ConflictException({ code: 'VIEW_GEOMETRY_UNAVAILABLE' });
      const shared = state.buildingId
        ? await readProjectEnvironment(_tx, state.setting.projectId)
        : null;
      const setting = shared
        ? viewerSetting(
            state.setting.projectId,
            state.setting.floorNumber,
            state.setting.floorsCount,
            shared.environment,
            state.buildingId,
            Object.fromEntries(
              shared.buildings.map((b) => [b.id, b.floorsCount]),
            ),
          )
        : state.setting;
      const buildingAssemblies: Record<
        string,
        NonNullable<Awaited<ReturnType<typeof readBuildingAssembly>>>
      > = {};
      if (shared && state.floorId)
        for (const b of shared.buildings) {
          if (b.id === state.buildingId) continue;
          const assembly = await readBuildingAssembly(_tx, b.id, '');
          if (assembly) buildingAssemblies[b.id] = assembly;
        }
      return {
        apartmentId,
        setting: {
          ...setting,
          buildingAssemblies,
          ...(state.floorId
            ? {
                assembly: await readBuildingAssembly(
                  _tx,
                  state.buildingId,
                  apartmentId,
                ),
              }
            : {}),
        },
        number: state.number,
        geometry: state.geometry,
        sourcePlanId: state.sourcePlanId,
        sourceRevision: state.sourceRevision,
      };
    });
  }
  async furniture(actor: string, apartmentId: string, raw?: unknown) {
    const input = raw === undefined ? undefined : furnitureInput(raw);
    return this.run(actor, apartmentId, async (tx, state) => {
      if (!state.geometry || !state.sourcePlanId)
        throw new ConflictException({ code: 'VIEW_GEOMETRY_UNAVAILABLE' });
      if (input) {
        await tx.$queryRaw`SELECT "id" FROM "FloorPlan" WHERE "id" = ${state.sourcePlanId}::uuid FOR SHARE`;
        const latest = await tx.floorPlan.findUnique({
          where: { id: state.sourcePlanId },
          select: { editorRevision: true },
        });
        if (
          input.sourcePlanId !== state.sourcePlanId ||
          latest?.editorRevision !== input.sourceRevision ||
          latest.editorRevision !== state.sourceRevision
        )
          throw new ConflictException({ code: 'FURNITURE_SOURCE_CHANGED' });
      }
      const where = { userId_apartmentId: { userId: actor, apartmentId } };
      const saved = await tx.apartmentFurniture.findUnique({ where });
      if (input) {
        if (input.revision !== (saved?.revision ?? 0))
          throw new ConflictException({ code: 'FURNITURE_CONFLICT' });
        const check = furniturePlacementCheck(state.geometry);
        for (const f of input.furniture)
          if (!f.review && check(f).error)
            throw new BadRequestException({
              code: 'INVALID_FURNITURE_POSITION',
            });
        if (
          !saved ||
          !isDeepStrictEqual(saved.furniture, input.furniture) ||
          saved.sourcePlanId !== input.sourcePlanId ||
          saved.sourceRevision !== input.sourceRevision
        ) {
          if (saved && saved.revision >= 2147483646)
            throw new ConflictException({ code: 'FURNITURE_REVISION_LIMIT' });
          const data = {
            furniture: input.furniture as unknown as Prisma.InputJsonValue,
            sourcePlanId: input.sourcePlanId,
            sourceRevision: input.sourceRevision,
          };
          await tx.apartmentFurniture.upsert({
            where,
            create: { userId: actor, apartmentId, ...data },
            update: { ...data, revision: { increment: 1 } },
          });
        }
      }
      const result = input
        ? await tx.apartmentFurniture.findUnique({ where })
        : saved;
      const furniture = result
        ? reconcileFurniture({
            ...state.geometry,
            furniture: parseFurniture(result.furniture),
          })
        : [...(state.geometry.furniture ?? [])];
      return {
        revision: result?.revision ?? 0,
        sourcePlanId: state.sourcePlanId,
        sourceRevision: state.sourceRevision,
        personal: !!result,
        sourceChanged:
          !!result &&
          (result.sourcePlanId !== state.sourcePlanId ||
            result.sourceRevision !== state.sourceRevision),
        furniture,
      };
    });
  }
}
