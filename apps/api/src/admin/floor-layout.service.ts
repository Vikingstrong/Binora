import { createHash } from 'node:crypto';
import { readProjectEnvironment } from './project-environment.js';
import {
  apartmentToFloor,
  outlineCenter,
  generateEnvironment,
  type FloorLayout,
} from '@binora/geometry';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import {
  emptyFloorLayout,
  parseFloorLayout,
  validateFloorLayout,
  generateFloorOutline,
  parseGeometry,
  type LayoutPlan,
  type BuildingAssembly,
} from '@binora/geometry';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
export async function floorLayoutReady(tx: Prisma.TransactionClient) {
  const rows = await tx.$queryRaw<
    { ready: boolean }[]
  >`SELECT to_regclass('public."FloorLayout"') IS NOT NULL AS ready`;
  return rows[0]?.ready === true;
}
export function layoutPlan(p: {
  id: string;
  editorRevision: number;
  geometry: unknown;
  geometryVersion: number | null;
}): LayoutPlan | null {
  try {
    if (p.geometryVersion !== 1) return null;
    const g = parseGeometry(p.geometry),
      outline = generateFloorOutline(g);
    if (!outline || outline.length > 128 || g.walls.length > 1000) return null;
    const points = new Map(g.points.map((p) => [p.id, p]));
    return {
      id: p.id,
      revision: p.editorRevision,
      outline: [...outline],
      windows: g.walls.flatMap((w) => {
        const a = points.get(w.startPointId)!,
          b = points.get(w.endPointId)!,
          len = Math.hypot(b.x - a.x, b.z - a.z);
        return (w.windows ?? []).map((v) => ({
          a: {
            x: a.x + ((b.x - a.x) * v.offset) / len,
            z: a.z + ((b.z - a.z) * v.offset) / len,
          },
          b: {
            x: a.x + ((b.x - a.x) * (v.offset + v.width)) / len,
            z: a.z + ((b.z - a.z) * (v.offset + v.width)) / len,
          },
          sill: v.sill,
          height: v.height,
        }));
      }),
    };
  } catch {
    return null;
  }
}
const floorSelect = {
  id: true,
  number: true,
  apartments: {
    select: {
      id: true,
      number: true,
      floorPlanId: true,
      floorPlan: {
        select: {
          id: true,
          editorRevision: true,
          geometry: true,
          geometryVersion: true,
        },
      },
    },
    orderBy: { number: 'asc' as const },
  },
} as const;
@Injectable()
export class FloorLayoutService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  private run<T>(
    actorId: string,
    buildingId: string,
    work: (
      tx: Prisma.TransactionClient,
      b: {
        id: string;
        developerId: string;
        floorsCount: number;
        projectId: string;
      },
    ) => Promise<T>,
  ) {
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(72460921)`;
        const actor = await tx.user.findUnique({
          where: { id: actorId },
          select: { role: true, isActive: true, developerId: true },
        });
        if (!actor?.isActive || !['ADMIN', 'OWNER'].includes(actor.role))
          throw new ForbiddenException();
        const b = await tx.building.findFirst({
          where: {
            id: buildingId,
            ...(actor.role === 'ADMIN'
              ? { developerId: actor.developerId ?? '' }
              : {}),
          },
          select: {
            id: true,
            developerId: true,
            floorsCount: true,
            projectId: true,
          },
        });
        if (!b) throw new NotFoundException();
        await tx.$queryRaw`SELECT "id" FROM "Building" WHERE "id"=${buildingId}::uuid FOR UPDATE`;
        return work(tx, b);
      },
      { timeout: 15000 },
    );
  }
  private async snapshot(
    tx: Prisma.TransactionClient,
    buildingId: string,
    number: number,
  ) {
    if (!Number.isInteger(number) || number < 1 || number > 2147483647)
      throw new BadRequestException();
    const floor = await tx.floor.findUnique({
      where: { buildingId_number: { buildingId, number } },
      select: floorSelect,
    });
    if (!floor) throw new NotFoundException();
    const enabled = await floorLayoutReady(tx);
    const saved = enabled
      ? await tx.floorLayout.findUnique({ where: { floorId: floor.id } })
      : null;
    const apartments = floor.apartments.map((a) => ({
      id: a.id,
      number: a.number,
      planId: a.floorPlanId,
      plan: a.floorPlan ? layoutPlan(a.floorPlan) : null,
    }));
    const building = await tx.building.findUniqueOrThrow({
      where: { id: buildingId },
      select: {
        project: {
          select: {
            buildings: {
              select: { id: true, name: true, floorsCount: true },
              orderBy: { name: 'asc' },
            },
          },
        },
      },
    });
    return {
      buildings: building.project.buildings,
      enabled,
      floorId: floor.id,
      number,
      revision: saved?.revision ?? 0,
      layout: saved?.document ?? emptyFloorLayout(),
      drawing: saved?.drawingKey
        ? {
            url: `/api/admin/buildings/${buildingId}/floors/${number}/layout/drawing?r=${saved.revision}`,
            width: saved.drawingWidth!,
            height: saved.drawingHeight!,
          }
        : null,
      apartments,
    };
  }
  get(actor: string, b: string, n: number) {
    return this.run(actor, b, (tx) => this.snapshot(tx, b, n));
  }
  save(actor: string, b: string, n: number, raw: unknown) {
    return this.run(actor, b, async (tx) => {
      const current = await this.snapshot(tx, b, n);
      if (!current.enabled)
        throw new ServiceUnavailableException({
          code: 'FLOOR_LAYOUT_MIGRATION_REQUIRED',
        });
      const input = raw as { revision?: unknown; layout?: unknown };
      if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input) ||
        Object.keys(input).some((k) => !['revision', 'layout'].includes(k))
      )
        throw new BadRequestException();
      if (
        !Number.isInteger(input.revision) ||
        input.revision !== current.revision
      )
        throw new ConflictException({ code: 'FLOOR_LAYOUT_CONFLICT' });
      let next;
      try {
        next = parseFloorLayout(input.layout);
        if (next.apartments.length) delete next.facadeWindows;
        if (
          next.apartments.some(
            (p) =>
              !current.apartments.some(
                (a) => a.id === p.apartmentId && a.planId === p.planId,
              ),
          )
        )
          throw Error(
            'Квартира не принадлежит этажу или её планировка заменена',
          );
        validateFloorLayout(
          next,
          current.apartments.flatMap((a) => (a.plan ? [a.plan] : [])),
        );
      } catch (e) {
        throw new BadRequestException({
          code: 'INVALID_FLOOR_LAYOUT',
          message: e instanceof Error ? e.message : 'Проверьте схему',
        });
      }
      const meta = await tx.building.findUniqueOrThrow({
        where: { id: b },
        select: { projectId: true },
      });
      const shared = await readProjectEnvironment(tx, meta.projectId);
      const grown = this.growEnvironment(shared.environment, [
        { buildingId: b, layout: next },
      ]);
      if (!isDeepStrictEqual(grown, shared.environment))
        await tx.project.update({
          where: { id: meta.projectId },
          data: {
            environment: grown as unknown as Prisma.InputJsonValue,
            environmentRevision: { increment: 1 },
          },
        });
      if (!isDeepStrictEqual(current.layout, next))
        await tx.floorLayout.upsert({
          where: { floorId: current.floorId },
          create: {
            floorId: current.floorId,
            document: next as unknown as Prisma.InputJsonValue,
          },
          update: {
            document: next as unknown as Prisma.InputJsonValue,
            revision: { increment: 1 },
          },
        });
      return this.snapshot(tx, b, n);
    });
  }
  image(
    actor: string,
    b: string,
    n: number,
    revision: number,
    key: string,
    width: number,
    height: number,
  ) {
    return this.run(actor, b, async (tx) => {
      const current = await this.snapshot(tx, b, n);
      if (!current.enabled)
        throw new ServiceUnavailableException({
          code: 'FLOOR_LAYOUT_MIGRATION_REQUIRED',
        });
      if (!Number.isInteger(revision) || revision !== current.revision)
        throw new ConflictException({ code: 'FLOOR_LAYOUT_CONFLICT' });
      await tx.floorLayout.upsert({
        where: { floorId: current.floorId },
        create: {
          floorId: current.floorId,
          document: current.layout as Prisma.InputJsonValue,
          drawingKey: key,
          drawingWidth: width,
          drawingHeight: height,
        },
        update: {
          drawingKey: key,
          drawingWidth: width,
          drawingHeight: height,
          revision: { increment: 1 },
        },
      });
      return this.snapshot(tx, b, n);
    });
  }
  drawing(actor: string, b: string, n: number) {
    return this.run(actor, b, async (tx) => {
      const current = await this.snapshot(tx, b, n);
      if (!current.enabled) throw new NotFoundException();
      const row = await tx.floorLayout.findUnique({
        where: { floorId: current.floorId },
        select: { drawingKey: true },
      });
      if (!row?.drawingKey) throw new NotFoundException();
      return row.drawingKey;
    });
  }
  private growEnvironment(
    environment: ReturnType<typeof generateEnvironment>,
    rows: { buildingId: string; layout: FloorLayout }[],
  ) {
    try {
      const buildings = environment.buildings.map((b) => {
        const points = rows
          .filter((r) => r.buildingId === b.id)
          .flatMap((r) => r.layout.outline);
        return {
          ...b,
          width: Math.max(b.width, ...points.map((p) => Math.abs(p.x) * 2)),
          length: Math.max(b.length, ...points.map((p) => Math.abs(p.z) * 2)),
        };
      });
      return generateEnvironment(environment.seed, buildings);
    } catch {
      throw new BadRequestException({
        code: 'INVALID_FLOOR_LAYOUT',
        message:
          'Для схемы требуется больше места во дворе. Раздвиньте корпуса; максимальный габарит корпуса — 80 м.',
      });
    }
  }
  range(actor: string, b: string, n: number, raw: unknown, apply = false) {
    return this.run(actor, b, async (tx, building) => {
      const v = raw as {
        revision: number;
        targets: { buildingId: string; from: number; to: number }[];
        stamp?: string;
      };
      if (
        !v ||
        typeof v !== 'object' ||
        Array.isArray(v) ||
        Object.keys(v).some(
          (k) => !['revision', 'targets', 'stamp'].includes(k),
        ) ||
        !Number.isInteger(v.revision) ||
        !Array.isArray(v.targets) ||
        !v.targets.length ||
        v.targets.length > 32
      )
        throw new BadRequestException();
      const source = await this.snapshot(tx, b, n);
      if (!source.enabled) throw new ServiceUnavailableException();
      if (source.revision !== v.revision)
        throw new ConflictException({ code: 'FLOOR_LAYOUT_CONFLICT' });
      let schema: FloorLayout;
      try {
        schema = parseFloorLayout(source.layout);
      } catch {
        throw new BadRequestException({
          code: 'INVALID_FLOOR_LAYOUT',
          message: 'Сначала сохраните замкнутый контур исходного этажа.',
        });
      }
      // Facade panels repeat independently of apartment database identities.
      schema.facadeWindows = [
        ...(schema.facadeWindows ?? []),
        ...schema.apartments.flatMap((p) => {
          const plan = source.apartments.find(
            (a) => a.id === p.apartmentId,
          )?.plan;
          if (!plan || plan.revision !== p.revision) return [];
          const center = outlineCenter(plan.outline);
          return plan.windows.map((w) => ({
            ...w,
            a: apartmentToFloor(w.a, p, center),
            b: apartmentToFloor(w.b, p, center),
          }));
        }),
      ];
      schema.facadeWindows = [
        ...new Map(
          schema.facadeWindows.map((w) => [JSON.stringify(w), w]),
        ).values(),
      ];
      if (schema.facadeWindows.length > 1024) throw new BadRequestException();
      const siblings = await tx.building.findMany({
        where: {
          projectId: building.projectId,
          developerId: building.developerId,
        },
        select: { id: true, name: true, floorsCount: true },
      });
      const seen = new Set<string>();
      const requests: { buildingId: string; number: number; name: string }[] =
        [];
      for (const target of v.targets) {
        if (
          !target ||
          typeof target !== 'object' ||
          Object.keys(target).some(
            (k) => !['buildingId', 'from', 'to'].includes(k),
          ) ||
          typeof target.buildingId !== 'string' ||
          !Number.isInteger(target.from) ||
          !Number.isInteger(target.to) ||
          target.from < 1 ||
          target.to < target.from
        )
          throw new BadRequestException();
        const sibling = siblings.find((s) => s.id === target.buildingId);
        if (!sibling) throw new NotFoundException();
        if (
          target.to > sibling.floorsCount ||
          target.to - target.from + 1 > 400
        )
          throw new BadRequestException();
        for (let number = target.from; number <= target.to; number++) {
          const key = `${target.buildingId}:${number}`;
          if (seen.has(key)) throw new BadRequestException();
          seen.add(key);
          requests.push({
            buildingId: target.buildingId,
            number,
            name: sibling.name,
          });
        }
      }
      if (requests.length > 400)
        throw new BadRequestException({
          code: 'INVALID_FLOOR_LAYOUT',
          message: 'За один раз можно применить схему максимум к 400 этажам.',
        });
      const image = await tx.floorLayout.findUniqueOrThrow({
        where: { floorId: source.floorId },
        select: { drawingKey: true, drawingWidth: true, drawingHeight: true },
      });
      const rows = [];
      for (const r of requests) {
        const floor = await tx.floor.findUnique({
          where: {
            buildingId_number: { buildingId: r.buildingId, number: r.number },
          },
          select: { id: true, layout: true },
        });
        const target = floor
          ? await this.snapshot(tx, r.buildingId, r.number)
          : null;
        const old = target
          ? (target.layout as unknown as FloorLayout)
          : emptyFloorLayout();
        const next = { ...schema, apartments: old.apartments ?? [] };
        if (next.apartments.length) delete next.facadeWindows;
        try {
          validateFloorLayout(
            next,
            target?.apartments.flatMap((a) => (a.plan ? [a.plan] : [])) ?? [],
          );
        } catch (e) {
          throw new BadRequestException({
            code: 'INVALID_FLOOR_LAYOUT',
            message: `${r.name}, этаж ${r.number}: ${e instanceof Error ? e.message : 'проверьте размещение'}`,
          });
        }
        rows.push({
          ...r,
          floorId: floor?.id ?? null,
          revision: floor?.layout?.revision ?? 0,
          layout: next,
          current: floor?.layout ?? null,
        });
      }
      const shared = await readProjectEnvironment(tx, building.projectId),
        environment = this.growEnvironment(shared.environment, rows);
      const stamp = createHash('sha256')
        .update(
          JSON.stringify({
            source: source.revision,
            targets: v.targets,
            environment: shared.revision,
            rows: rows.map((r) => ({
              b: r.buildingId,
              n: r.number,
              id: r.floorId,
              revision: r.revision,
            })),
          }),
        )
        .digest('hex');
      if (apply) {
        if (v.stamp !== stamp)
          throw new ConflictException({ code: 'FLOOR_LAYOUT_CONFLICT' });
        for (const r of rows) {
          if (
            r.current &&
            isDeepStrictEqual(r.current.document, r.layout) &&
            r.current.drawingKey === image.drawingKey &&
            r.current.drawingWidth === image.drawingWidth &&
            r.current.drawingHeight === image.drawingHeight
          )
            continue;
          const floorId =
            r.floorId ??
            (
              await tx.floor.create({
                data: {
                  buildingId: r.buildingId,
                  developerId: building.developerId,
                  number: r.number,
                },
                select: { id: true },
              })
            ).id;
          await tx.floorLayout.upsert({
            where: { floorId },
            create: {
              floorId,
              document: r.layout as unknown as Prisma.InputJsonValue,
              ...image,
            },
            update: {
              document: r.layout as unknown as Prisma.InputJsonValue,
              ...image,
              revision: { increment: 1 },
            },
          });
        }
        if (!isDeepStrictEqual(shared.environment, environment))
          await tx.project.update({
            where: { id: building.projectId },
            data: {
              environment: environment as unknown as Prisma.InputJsonValue,
              environmentRevision: { increment: 1 },
            },
          });
      }
      return {
        stamp,
        count: rows.length,
        floors: rows.map((r) => ({
          buildingId: r.buildingId,
          name: r.name,
          number: r.number,
          existing: !!r.current,
        })),
        applied: apply,
      };
    });
  }
  copy(actor: string, b: string, n: number, raw: unknown) {
    return this.run(actor, b, async (tx) => {
      const v = raw as {
        targetFloor: number;
        sourceRevision: number;
        targetRevision: number;
        mapping: { source: string; target: string }[];
      };
      if (
        !v ||
        typeof v !== 'object' ||
        Array.isArray(v) ||
        Object.keys(v).some(
          (k) =>
            ![
              'targetFloor',
              'sourceRevision',
              'targetRevision',
              'mapping',
            ].includes(k),
        ) ||
        !Number.isInteger(v.targetFloor) ||
        v.targetFloor === n ||
        !Array.isArray(v.mapping) ||
        v.mapping.length > 64 ||
        v.mapping.some(
          (m) =>
            !m ||
            typeof m.source !== 'string' ||
            typeof m.target !== 'string' ||
            Object.keys(m).some((k) => !['source', 'target'].includes(k)),
        )
      )
        throw new BadRequestException();
      const source = await this.snapshot(tx, b, n),
        target = await this.snapshot(tx, b, v.targetFloor);
      if (!source.enabled)
        throw new ServiceUnavailableException({
          code: 'FLOOR_LAYOUT_MIGRATION_REQUIRED',
        });
      if (
        v.sourceRevision !== source.revision ||
        v.targetRevision !== target.revision
      )
        throw new ConflictException({ code: 'FLOOR_LAYOUT_CONFLICT' });
      let layout;
      try {
        layout = parseFloorLayout(source.layout);
        if (
          v.mapping.length !== layout.apartments.length ||
          new Set(v.mapping.map((m) => m.source)).size !== v.mapping.length ||
          new Set(v.mapping.map((m) => m.target)).size !== v.mapping.length
        )
          throw Error('Укажите соответствие для каждой квартиры без повторов');
        layout.apartments = layout.apartments.map((p) => {
          const a = target.apartments.find(
            (a) =>
              a.id ===
              v.mapping.find((m) => m.source === p.apartmentId)?.target,
          );
          if (
            !a?.plan ||
            a.plan.id !== p.planId ||
            a.plan.revision !== p.revision
          )
            throw Error(
              'При копировании выберите квартиры с теми же актуальными планировками',
            );
          return { ...p, apartmentId: a.id };
        });
        validateFloorLayout(
          layout,
          target.apartments.flatMap((a) => (a.plan ? [a.plan] : [])),
        );
      } catch (e) {
        throw new BadRequestException({
          code: 'INVALID_FLOOR_LAYOUT',
          message: e instanceof Error ? e.message : 'Проверьте соответствия',
        });
      }
      const image = await tx.floorLayout.findUniqueOrThrow({
        where: { floorId: source.floorId },
        select: { drawingKey: true, drawingWidth: true, drawingHeight: true },
      });
      await tx.floorLayout.upsert({
        where: { floorId: target.floorId },
        create: {
          floorId: target.floorId,
          document: layout as unknown as Prisma.InputJsonValue,
          ...image,
        },
        update: {
          document: layout as unknown as Prisma.InputJsonValue,
          ...image,
          revision: { increment: 1 },
        },
      });
      return this.snapshot(tx, b, v.targetFloor);
    });
  }
}
/** Public facade data only: no drawings, apartment numbers or interior geometry. */
export async function readBuildingAssembly(
  tx: Prisma.TransactionClient,
  buildingId: string,
  apartmentId: string,
): Promise<BuildingAssembly | undefined> {
  if (!(await floorLayoutReady(tx))) return undefined;
  const building = await tx.building.findUnique({
    where: { id: buildingId },
    select: { floorsCount: true },
  });
  if (!building || building.floorsCount > 200) return undefined;
  const floors = await tx.floor.findMany({
    where: { buildingId, layout: { isNot: null } },
    select: { ...floorSelect, layout: { select: { document: true } } },
    orderBy: { number: 'asc' },
  });
  const plans = new Map<string, LayoutPlan>(),
    result: BuildingAssembly['floors'] = [];
  for (const f of floors) {
    try {
      const layout = parseFloorLayout(f.layout!.document);
      const available = f.apartments.flatMap((a) =>
        a.floorPlan
          ? [layoutPlan(a.floorPlan)].filter((p): p is LayoutPlan => p !== null)
          : [],
      );
      layout.apartments = layout.apartments.filter(
        (p) =>
          f.apartments.some(
            (a) => a.id === p.apartmentId && a.floorPlanId === p.planId,
          ) &&
          available.some((a) => a.id === p.planId && a.revision === p.revision),
      );
      try {
        validateFloorLayout(layout, available);
      } catch {
        layout.apartments = [];
        validateFloorLayout(layout, available);
      }
      for (const p of available)
        if (layout.apartments.some((a) => a.planId === p.id))
          plans.set(p.id, p);
      result.push({
        number: f.number,
        layout: {
          ...layout,
          spaces: layout.spaces.filter((s) => s.kind === 'terrace'),
          underlay: emptyFloorLayout().underlay,
          apartments: layout.apartments.map((a) => ({
            ...a,
            apartmentId:
              a.apartmentId === apartmentId
                ? apartmentId
                : `slot-${f.number}-${layout.apartments.indexOf(a)}`,
          })),
        },
      });
    } catch {
      /* An edited source plan must be reviewed before its floor is published again. */
    }
  }
  if (!result.length) return undefined;
  return {
    floors: result,
    plans: [...plans.values()],
    selectedApartmentId: apartmentId,
  };
}
