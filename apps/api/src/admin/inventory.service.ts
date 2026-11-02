import { isDeepStrictEqual } from 'node:util';
import { editorInput } from './plan-editor.dto.js';
import { Prisma as PrismaValues } from '../generated/prisma/client.js';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { apartmentInput } from './inventory.dto.js';
const select = {
  id: true,
  description: true,
  photos: { select: { id: true }, orderBy: { createdAt: 'asc' } },
  number: true,
  rooms: true,
  area: true,
  price: true,
  currency: true,
  status: true,
  publicationStatus: true,
  floorPlanId: true,
} as const;
@Injectable()
export class InventoryService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  private async run<T>(
    actorId: string,
    buildingId: string,
    work: (
      tx: Prisma.TransactionClient,
      b: { id: string; developerId: string; floorsCount: number },
    ) => Promise<T>,
  ) {
    try {
      return await this.db.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(72460921)`;
          const actor = await tx.user.findUnique({ where: { id: actorId } });
          if (!actor?.isActive || !['OWNER', 'ADMIN'].includes(actor.role))
            throw new ForbiddenException();
          const b = await tx.building.findFirst({
            where: {
              id: buildingId,
              ...(actor.role === 'ADMIN'
                ? { developerId: actor.developerId ?? '' }
                : {}),
            },
          });
          if (!b) throw new NotFoundException();
          return work(tx, b);
        },
        { timeout: 15000 },
      );
    } catch (e) {
      if (e && typeof e === 'object' && 'code' in e && e.code === 'P2002')
        throw new ConflictException({ code: 'APARTMENT_NUMBER_EXISTS' });
      throw e;
    }
  }
  plans(actor: string, b: string) {
    return this.run(actor, b, (tx, building) =>
      tx.floorPlan.findMany({
        where: { developerId: building.developerId },
        select: {
          id: true,
          name: true,
          drawingUrl: true,
          editorRevision: true,
          _count: { select: { apartments: true } },
        },
        orderBy: { name: 'asc' },
      }),
    );
  }
  editor(actor: string, b: string, planId: string, input?: unknown) {
    const data = input === undefined ? undefined : editorInput(input);
    return this.run(actor, b, async (tx, building) => {
      const where = { id: planId, developerId: building.developerId };
      const plan = await tx.floorPlan.findFirst({ where });
      if (!plan) throw new NotFoundException();
      const view = (result: typeof plan) => ({
        id: result.id,
        name: result.name,
        drawingUrl: result.drawingUrl
          ? `/api/admin/buildings/${b}/plans/${planId}/drawing`
          : null,
        revision: result.editorRevision,
        geometry: result.geometry,
        calibration: result.editorCalibration,
      });
      if (data) {
        if (data.calibration && !plan.drawingUrl)
          throw new BadRequestException();
        // Check revision even for an identical payload: a stale tab must reload.
        if (plan.editorRevision !== data.revision)
          throw new ConflictException({ code: 'EDITOR_REVISION_CONFLICT' });
        // JSONB object key order is irrelevant. Repeated saves must not rewrite
        // the same snapshot or advance its optimistic concurrency token.
        if (
          isDeepStrictEqual(plan.geometry, data.geometry) &&
          isDeepStrictEqual(plan.editorCalibration, data.calibration) &&
          plan.geometryVersion === 1
        )
          return view(plan);
        const changed = await tx.floorPlan.updateMany({
          where: { ...where, editorRevision: data.revision },
          data: {
            geometry: JSON.parse(
              JSON.stringify(data.geometry),
            ) as Prisma.InputJsonValue,
            geometryVersion: 1,
            editorRevision: { increment: 1 },
            editorCalibration: data.calibration ?? PrismaValues.DbNull,
          },
        });
        if (changed.count !== 1)
          throw new ConflictException({ code: 'EDITOR_REVISION_CONFLICT' });
      }
      const result = data
        ? await tx.floorPlan.findFirstOrThrow({ where })
        : plan;
      return view(result);
    });
  }
  drawing(actor: string, b: string, planId: string) {
    return this.run(actor, b, async (tx, building) => {
      const plan = await tx.floorPlan.findFirst({
        where: { id: planId, developerId: building.developerId },
        select: { drawingUrl: true },
      });
      const key = plan?.drawingUrl?.match(
        /^\/api\/media\/drawings\/([0-9a-f-]{36}\.webp)$/,
      )?.[1];
      if (!key) throw new NotFoundException();
      return key;
    });
  }
  createPlan(actor: string, b: string, name: string, url: string) {
    if (!name.trim() || name.length > 160) throw new BadRequestException();
    return this.run(actor, b, (tx, building) =>
      tx.floorPlan.create({
        data: {
          developerId: building.developerId,
          name: name.trim(),
          drawingUrl: url,
        },
        select: {
          id: true,
          name: true,
          drawingUrl: true,
          editorRevision: true,
          _count: { select: { apartments: true } },
        },
      }),
    );
  }
  managePlan(
    actor: string,
    b: string,
    id: string,
    input: {
      name?: unknown;
      revision?: unknown;
      mode?: unknown;
      geometryAction?: unknown;
    },
    url?: string,
  ) {
    const revision = Number(input.revision);
    if (
      !Number.isInteger(revision) ||
      revision < 0 ||
      revision >= 2147483647 ||
      input.revision === undefined ||
      !['update', 'copy', 'delete'].includes(String(input.mode))
    )
      throw new BadRequestException();
    if (
      input.mode !== 'delete' &&
      (typeof input.name !== 'string' ||
        !input.name.trim() ||
        input.name.length > 160 ||
        !['keep', 'reset'].includes(String(input.geometryAction)))
    )
      throw new BadRequestException();
    return this.run(actor, b, async (tx, building) => {
      const plan = await tx.floorPlan.findFirst({
        where: { id, developerId: building.developerId },
      });
      if (!plan) throw new NotFoundException();
      if (plan.editorRevision !== revision)
        throw new ConflictException(
          'Планировка изменилась. Обновите список и повторите.',
        );
      if (input.mode === 'delete') {
        if (await tx.apartment.count({ where: { floorPlanId: id } }))
          throw new ConflictException(
            'Планировка используется квартирами. Сначала выберите для них другую планировку.',
          );
        await tx.floorPlan.delete({ where: { id } });
        return { id };
      }
      const data = {
        name: (input.name as string).trim(),
        drawingUrl: url ?? plan.drawingUrl,
        geometry:
          input.geometryAction === 'reset'
            ? PrismaValues.DbNull
            : ((plan.geometry ?? PrismaValues.DbNull) as
                Prisma.InputJsonValue | typeof PrismaValues.DbNull),
        geometryVersion:
          input.geometryAction === 'reset' ? null : plan.geometryVersion,
        // A new image must be calibrated again, even when walls are retained.
        editorCalibration:
          url || input.geometryAction === 'reset'
            ? PrismaValues.DbNull
            : ((plan.editorCalibration ?? PrismaValues.DbNull) as
                Prisma.InputJsonValue | typeof PrismaValues.DbNull),
      };
      if (input.mode === 'copy')
        return tx.floorPlan.create({
          data: { ...data, developerId: building.developerId },
          select: { id: true },
        });
      const result = await tx.floorPlan.updateMany({
        where: { id, editorRevision: revision },
        data: { ...data, editorRevision: { increment: 1 } },
      });
      if (result.count !== 1)
        throw new ConflictException('Планировка изменилась. Обновите список.');
      return { id };
    });
  }
  image(actor: string, b: string, id: string, remove = false) {
    return this.run(actor, b, async (tx) => {
      const photo = await tx.apartmentPhoto.findFirst({
        where: { id, apartment: { floor: { buildingId: b } } },
      });
      if (!photo) throw new NotFoundException();
      if (remove) await tx.apartmentPhoto.delete({ where: { id } });
      return photo.storageKey;
    });
  }
  photo(actor: string, b: string, id: string, key: string) {
    return this.run(actor, b, async (tx) => {
      if (
        !(await tx.apartment.findFirst({
          where: { id, floor: { buildingId: b } },
        }))
      )
        throw new NotFoundException();
      if ((await tx.apartmentPhoto.count({ where: { apartmentId: id } })) >= 12)
        throw new BadRequestException('Не более 12 фотографий');
      return tx.apartmentPhoto.create({
        data: { apartmentId: id, storageKey: key },
        select: { id: true },
      });
    });
  }
  floors(actor: string, b: string) {
    return this.run(actor, b, (tx) =>
      tx.floor.findMany({
        where: { buildingId: b },
        orderBy: { number: 'asc' },
        select: {
          id: true,
          number: true,
          apartments: { select, orderBy: { number: 'asc' } },
        },
      }),
    );
  }
  save(actor: string, b: string, floor: number, value: unknown, id?: string) {
    const data = apartmentInput(value);
    return this.run(actor, b, async (tx, building) => {
      if (!Number.isInteger(floor) || floor < 1 || floor > building.floorsCount)
        throw new BadRequestException('Этаж вне диапазона корпуса');
      if (
        data.floorPlanId &&
        !(await tx.floorPlan.findFirst({
          where: { id: data.floorPlanId, developerId: building.developerId },
        }))
      )
        throw new BadRequestException('Планировка другой компании');
      const f = await tx.floor.upsert({
        where: { buildingId_number: { buildingId: b, number: floor } },
        create: {
          buildingId: b,
          number: floor,
          developerId: building.developerId,
        },
        update: {},
      });
      if (
        await tx.apartment.findFirst({
          where: {
            number: data.number,
            floor: { buildingId: b },
            ...(id ? { id: { not: id } } : {}),
          },
        })
      )
        throw new ConflictException({ code: 'APARTMENT_NUMBER_EXISTS' });
      if (id) {
        if (!(await tx.apartment.findFirst({ where: { id, floorId: f.id } })))
          throw new NotFoundException();
        return tx.apartment.update({ where: { id }, data, select });
      }
      return tx.apartment.create({
        data: { ...data, floorId: f.id, developerId: building.developerId },
        select,
      });
    });
  }
  generate(actor: string, b: string, value: unknown, preview: boolean) {
    const v = value as {
      from: number;
      to: number;
      startNumber: number;
      apartments: unknown[];
    };
    if (
      !v ||
      ![v.from, v.to, v.startNumber].every(Number.isSafeInteger) ||
      v.from < 1 ||
      v.to < v.from ||
      v.startNumber < 1 ||
      v.startNumber > Number.MAX_SAFE_INTEGER - 500 ||
      !Array.isArray(v.apartments) ||
      !v.apartments.length ||
      (v.to - v.from + 1) * v.apartments.length > 500
    )
      throw new BadRequestException('За один раз можно создать до 500 квартир');
    const templates = v.apartments.map(apartmentInput);
    return this.run(actor, b, async (tx, building) => {
      if (v.to > building.floorsCount)
        throw new BadRequestException('Этаж вне диапазона корпуса');
      for (const t of templates)
        if (
          t.floorPlanId &&
          !(await tx.floorPlan.findFirst({
            where: { id: t.floorPlanId, developerId: building.developerId },
          }))
        )
          throw new BadRequestException('Планировка другой компании');
      const rows = Array.from(
        { length: (v.to - v.from + 1) * templates.length },
        (_, i) => ({
          ...templates[i % templates.length],
          number: String(v.startNumber + i),
          floor: v.from + Math.floor(i / templates.length),
        }),
      );
      if (
        await tx.apartment.findFirst({
          where: {
            floor: { buildingId: b },
            number: { in: rows.map((r) => r.number) },
          },
        })
      )
        throw new ConflictException({ code: 'APARTMENT_NUMBER_EXISTS' });
      if (!preview)
        for (let n = v.from; n <= v.to; n++) {
          const f = await tx.floor.upsert({
            where: { buildingId_number: { buildingId: b, number: n } },
            create: {
              buildingId: b,
              number: n,
              developerId: building.developerId,
            },
            update: {},
          });
          await tx.apartment.createMany({
            data: rows
              .filter((r) => r.floor === n)
              .map(({ floor: _floor, ...r }) => ({
                ...r,
                floorId: f.id,
                developerId: building.developerId,
              })),
          });
        }
      return rows;
    });
  }
}
