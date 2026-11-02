import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { parseGeometry, type FloorPlanGeometry } from '@binora/geometry';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
export const VIEW_ACCESS_MS = 168 * 60 * 60 * 1000;
export function viewableGeometry(value: unknown, version: number | null): FloorPlanGeometry | null {
  if (version !== 1 || !value || typeof value !== 'object') return null;
  const raw = value as { points?: unknown; walls?: unknown };
  if (!Array.isArray(raw.points) || !Array.isArray(raw.walls) || raw.points.length > 1000 || raw.walls.length > 1000) return null;
  try {
    const geometry = parseGeometry(value);
    // Rendering bounds, shared with the first editor UI; don't charge for unusable scenes.
    if (!geometry.walls.length || geometry.walls.length > 1000 || geometry.points.length > 1000 ||
      geometry.points.some(p => Math.abs(p.x) > 10000 || Math.abs(p.z) > 10000) ||
      geometry.defaults.height > 1000 || geometry.defaults.thickness > 1000 ||
      geometry.walls.some(w => (w.height ?? 0) > 1000 || (w.thickness ?? 0) > 1000)) return null;
    return geometry;
  } catch { return null; }
}
@Injectable()
export class ViewerService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  private run<T>(actor: string, apartmentId: string, work: (tx: Prisma.TransactionClient, state: {
    balance: number; now: Date; expiresAt: Date | null; geometry: FloorPlanGeometry | null; number: string;
  }) => Promise<T>) {
    return this.db.$transaction(async tx => {
      // Serialize all balance/grant operations for this user, including different apartments.
      // Role/deactivation changes also update this row and therefore cannot pass the lock.
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${actor}::uuid FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: actor }, select: { isActive: true, viewBalance: true } });
      if (!user?.isActive) throw new UnauthorizedException();
      const apartment = await tx.apartment.findFirst({
        where: { id: apartmentId, publicationStatus: 'PUBLISHED', floor: { building: { project: { publicationStatus: 'PUBLISHED', developer: { publicationStatus: 'PUBLISHED' } } } } },
        select: { number: true, floorPlan: { select: { geometry: true, geometryVersion: true } } },
      });
      if (!apartment) throw new NotFoundException();
      const geometry = apartment.floorPlan ? viewableGeometry(apartment.floorPlan.geometry, apartment.floorPlan.geometryVersion) : null;
      const grant = await tx.apartmentViewGrant.findUnique({ where: { userId_apartmentId: { userId: actor, apartmentId } } });
      // Database clock after acquiring the lock; waiting never shortens a fresh 168h grant.
      const [clock] = await tx.$queryRaw<{ nowMs: number }[]>`SELECT (extract(epoch from clock_timestamp()) * 1000)::double precision AS "nowMs"`;
      if (!clock || !Number.isFinite(clock.nowMs)) throw new Error('Database clock unavailable');
      return work(tx, { balance: user.viewBalance, now: new Date(clock.nowMs), expiresAt: grant?.expiresAt ?? null, geometry, number: apartment.number });
    }, { timeout: 15000 });
  }
  status(actor: string, apartmentId: string) {
    return this.run(actor, apartmentId, async (_tx, state) => {
      const active = state.expiresAt !== null && state.expiresAt > state.now;
      return { apartmentId, available: state.geometry !== null, active, balance: state.balance, expiresAt: active ? state.expiresAt!.toISOString() : null, cost: active ? 0 : 1 };
    });
  }
  async unlock(actor: string, apartmentId: string, input: unknown) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length) throw new BadRequestException();
    return this.run(actor, apartmentId, async (tx, state) => {
      if (!state.geometry) throw new ConflictException({ code: 'VIEW_GEOMETRY_UNAVAILABLE' });
      if (state.expiresAt && state.expiresAt > state.now) return { apartmentId, available: true, active: true, balance: state.balance, expiresAt: state.expiresAt.toISOString(), cost: 0 };
      if (state.balance < 1) throw new ForbiddenException({ code: 'VIEW_BALANCE_EMPTY' });
      const expiresAt = new Date(state.now.getTime() + VIEW_ACCESS_MS);
      const updated = await tx.user.updateMany({ where: { id: actor, isActive: true, viewBalance: { gte: 1 } }, data: { viewBalance: { decrement: 1 } } });
      if (updated.count !== 1) throw new ForbiddenException({ code: 'VIEW_BALANCE_EMPTY' });
      await tx.apartmentViewGrant.upsert({ where: { userId_apartmentId: { userId: actor, apartmentId } }, create: { userId: actor, apartmentId, expiresAt }, update: { expiresAt } });
      await tx.viewBalanceEntry.create({ data: { userId: actor, apartmentId, delta: -1, balanceAfter: state.balance - 1 } });
      return { apartmentId, available: true, active: true, balance: state.balance - 1, expiresAt: expiresAt.toISOString(), cost: 1 };
    });
  }
  geometry(actor: string, apartmentId: string) {
    return this.run(actor, apartmentId, async (_tx, state) => {
      if (!state.expiresAt || state.expiresAt <= state.now) throw new ForbiddenException({ code: 'VIEW_ACCESS_REQUIRED' });
      if (!state.geometry) throw new ConflictException({ code: 'VIEW_GEOMETRY_UNAVAILABLE' });
      return { apartmentId, number: state.number, expiresAt: state.expiresAt.toISOString(), geometry: state.geometry };
    });
  }
}
