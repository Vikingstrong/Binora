import { Prisma } from '../generated/prisma/client.js';
import { InventoryService } from './inventory.service.js';
import { editorInput } from './plan-editor.dto.js';
import type { PrismaService } from '../database/prisma.service.js';
const geometry = { version: 1, units: 'm', defaults: { height: 2.8, thickness: 0.2 }, points: [], walls: [] };
const input = () => ({ revision: 0, geometry, calibration: null });
describe('Plan editor persistence and permissions', () => {
  let plan: Record<string, unknown>;
  let actor: Record<string, unknown>;
  let service: InventoryService;
  let writes: number;
  beforeEach(() => {
    writes = 0;
    plan = { id: 'plan', developerId: 'company', name: 'Plan', drawingUrl: '/api/media/drawings/test.webp', editorRevision: 0, geometry: null, editorCalibration: null };
    actor = { id: 'actor', role: 'ADMIN', developerId: 'company', isActive: true };
    const tx = {
      $executeRaw: vi.fn(), user: { findUnique: async () => actor },
      building: { findFirst: async ({ where }: { where: { developerId?: string } }) => !where.developerId || where.developerId === 'company' ? { id: 'building', developerId: 'company' } : null },
      floorPlan: {
        findFirst: async ({ where }: { where: { id: string; developerId: string } }) => where.id === plan.id && where.developerId === plan.developerId ? plan : null,
        findFirstOrThrow: async () => plan,
        updateMany: async ({ where, data }: { where: { editorRevision: number }; data: Record<string, unknown> }) => {
          if (where.editorRevision !== plan.editorRevision) return { count: 0 };
          writes++; plan = { ...plan, ...data, editorCalibration: data.editorCalibration === Prisma.DbNull ? null : data.editorCalibration, editorRevision: Number(plan.editorRevision) + 1 }; return { count: 1 };
        },
      },
    };
    service = new InventoryService({ $transaction: async (work: (arg: typeof tx) => Promise<unknown>) => work(tx) } as unknown as PrismaService);
  });
  it('reads an empty project and saves geometry with a revision', async () => {
    expect(await service.editor('actor', 'building', 'plan')).toMatchObject({ revision: 0, geometry: null });
    expect(await service.editor('actor', 'building', 'plan', input())).toMatchObject({ revision: 1, geometry });
    expect(writes).toBe(1);
  });
  it('persists material selections and validates them at the API boundary', async () => {
    const materials = { wall: { id: 'plaster', width: 0.5, height: 0.5 }, floor: { id: 'oak', rotation: 90 } };
    const payload = editorInput({ ...input(), geometry: { ...geometry, materials } });
    await service.editor('actor', 'building', 'plan', payload);
    expect(await service.editor('actor', 'building', 'plan')).toMatchObject({ revision: 1, geometry: { materials } });
    await service.editor('actor', 'building', 'plan', { ...payload, revision: 1 });
    expect(writes).toBe(1);
    for (const material of [{ id: 'external' }, { id: 'oak', width: 0 }, { id: 'oak', rotation: 45 }, { id: 'oak', url: 'https://example.com/tile' }]) {
      expect(() => editorInput({ ...input(), geometry: { ...geometry, materials: { floor: material } } })).toThrow();
    }
  });
  it('round-trips rooms, floor material and metadata with revision checks', async () => {
    const floor = { outline: [{x:0,z:0},{x:6,z:0},{x:6,z:5},{x:0,z:5}] };
    const rooms = [{ id: 'bedroom', name: 'Спальня', type: 'bedroom', referenceArea: 15, outline: [{x:.1,z:.1},{x:2.9,z:.1},{x:2.9,z:4.9},{x:.1,z:4.9}], material: { id: 'oak', width: .2, height: 1.2, rotation: 90 } }];
    const payload = editorInput({ ...input(), geometry: { ...geometry, floor, rooms } });
    await service.editor('actor', 'building', 'plan', payload);
    await expect(service.editor('actor', 'building', 'plan')).resolves.toMatchObject({ revision: 1, geometry: { floor, rooms } });
    await service.editor('actor', 'building', 'plan', { ...payload, revision: 1 }); expect(writes).toBe(1);
    await expect(service.editor('actor', 'building', 'plan', { ...payload, geometry: { ...payload.geometry, rooms: [] } })).rejects.toMatchObject({ status: 409 });
    expect(() => editorInput({ ...input(), geometry: { ...geometry, floor, rooms: [rooms[0], { ...rooms[0], id: 'overlap' }] } })).toThrow();
    expect(() => editorInput({ ...input(), geometry: { ...geometry, floor, rooms: [{ ...rooms[0], area: 100 }] } })).toThrow();
  });
  it('does not rewrite identical JSON, including a different object key order', async () => {
    await service.editor('actor', 'building', 'plan', input());
    const reordered = { ...input(), revision: 1, geometry: { walls: [], points: [], defaults: { thickness: 0.2, height: 2.8 }, units: 'm', version: 1 } };
    await expect(service.editor('actor', 'building', 'plan', reordered)).resolves.toMatchObject({ revision: 1, geometry });
    expect(writes).toBe(1);
    await expect(service.editor('actor', 'building', 'plan', input())).rejects.toMatchObject({ status: 409 });
    expect(writes).toBe(1);
  });
  it('rejects a stale revision without overwriting saved geometry', async () => {
    await service.editor('actor', 'building', 'plan', input());
    await expect(service.editor('actor', 'building', 'plan', input())).rejects.toMatchObject({ status: 409 });
    expect(writes).toBe(1);
  });
  it('CAS only accepts one of two requests with the same revision', async () => {
    const results = await Promise.allSettled([service.editor('actor', 'building', 'plan', input()), service.editor('actor', 'building', 'plan', input())]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1); expect(writes).toBe(1);
  });
  it('denies an administrator of another company and a foreign plan', async () => {
    actor.developerId = 'other';
    await expect(service.editor('actor', 'building', 'plan', input())).rejects.toMatchObject({ status: 404 });
    actor.developerId = 'company'; plan.developerId = 'other';
    await expect(service.editor('actor', 'building', 'plan', input())).rejects.toMatchObject({ status: 404 });
    expect(writes).toBe(0);
  });
  it('rechecks revoked role and inactive user inside the transaction', async () => {
    actor.role = 'MEMBER'; await expect(service.editor('actor', 'building', 'plan')).rejects.toMatchObject({ status: 403 });
    actor.role = 'ADMIN'; actor.isActive = false; await expect(service.editor('actor', 'building', 'plan')).rejects.toMatchObject({ status: 403 });
  });
  it('allows Owner to edit any company', async () => {
    actor.role = 'OWNER'; actor.developerId = null;
    await expect(service.editor('actor', 'building', 'plan', input())).resolves.toMatchObject({ revision: 1 });
  });
  it('requires an existing drawing for calibration', async () => {
    plan.drawingUrl = null;
    await expect(service.editor('actor', 'building', 'plan', { ...input(), calibration: { width: 100, height: 100, scale: 0.01 } })).rejects.toMatchObject({ status: 400 });
    expect(writes).toBe(0);
  });
  it('persists window/door openings and client defaults in the same geometry snapshot', async () => {
    const extended = { ...geometry, floor: { outline: [{x:0,z:0},{x:4,z:0},{x:4,z:3},{x:0,z:3}] }, points: [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 4, z: 0 }], walls: [{ id: 'ab', startPointId: 'a', endPointId: 'b', doors: [{ type: "entrance", hinge: "end", swing: "sideB", offset: 1, width: 0.9, height: 2.1 }], windows: [{ type: "panoramic", offset: 2, width: 1, height: 2.8, sill: 0, frameWidth: 0.04, frameDepth: 0.06, framePosition: "sideB", panels: 2 }] }], viewer: { lighting: 'night', spawn: { x: 1, z: 1, yaw: 0.5 } } };
    await service.editor('actor', 'building', 'plan', { ...input(), geometry: extended });
    expect(await service.editor('actor', 'building', 'plan')).toMatchObject({ revision: 1, geometry: extended });
  });
  it('round-trips calibration separately from geometry', async () => {
    const calibration = { width: 100, height: 200, scale: 0.01 };
    await expect(service.editor('actor', 'building', 'plan', { ...input(), calibration })).resolves.toMatchObject({ calibration, geometry });
  });
});
describe('Editor input validation', () => {
  it('rejects bad geometry, revision, calibration and extra fields', () => {
    for (const value of [{ ...input(), revision: -1 }, { ...input(), revision: 0.5 }, { ...input(), revision: 2147483647 }, { ...input(), geometry: { ...geometry, units: 'cm' } }, { ...input(), unexpected: true }, { ...input(), calibration: { width: 2500, height: 100, scale: 1 } }, { ...input(), calibration: { width: 100, height: 100, scale: Infinity } }, { ...input(), calibration: { width: 100, height: 100, scale: -1 } }, { ...input(), calibration: { width: 100, height: 100, scale: 1, url: 'https://example.com' } }]) expect(() => editorInput(value)).toThrow();
  });
});

describe('underlay placement', () => {
  it('accepts offsets and preserves old calibration payloads', () => {
    const calibration = { width: 100, height: 200, scale: 0.01, x: -2.5, z: 3 };
    expect(editorInput({ ...input(), calibration }).calibration).toEqual(calibration);
    expect(editorInput({ ...input(), calibration: { width: 100, height: 200, scale: 0.01 } }).calibration).toEqual({ width: 100, height: 200, scale: 0.01 });
  });
  it('rejects invalid and out-of-range offsets', () => {
    for (const x of [NaN, Infinity, '2', null, 10001, -10001])
      expect(() => editorInput({ ...input(), calibration: { width: 100, height: 100, scale: 0.01, x } })).toThrow();
  });
});
