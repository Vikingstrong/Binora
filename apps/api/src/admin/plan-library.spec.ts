import { InventoryService } from './inventory.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../database/prisma.service.js';
describe('Plan library safety', () => {
  let service: InventoryService;
  let plan: Record<string, unknown>;
  let count: number;
  let actor: { role: string; developerId: string; isActive: boolean };
  const create = vi.fn(),
    remove = vi.fn(),
    update = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    count = 0;
    actor = { role: 'ADMIN', developerId: 'company', isActive: true };
    plan = {
      id: 'plan',
      developerId: 'company',
      name: 'Old',
      drawingUrl: '/old.webp',
      geometry: { walls: [] },
      geometryVersion: 1,
      editorCalibration: { scale: 1 },
      editorRevision: 3,
    };
    create.mockResolvedValue({ id: 'copy' });
    remove.mockResolvedValue(plan);
    update.mockResolvedValue({ count: 1 });
    const tx = {
      $executeRaw: vi.fn(),
      user: { findUnique: async () => actor },
      building: {
        findFirst: async () =>
          actor.developerId === 'company' || actor.role === 'OWNER'
            ? { developerId: 'company' }
            : null,
      },
      apartment: { count: async () => count },
      floorPlan: {
        findFirst: async () => plan,
        create,
        delete: remove,
        updateMany: update,
      },
    };
    service = new InventoryService({
      $transaction: async (work: (t: typeof tx) => Promise<unknown>) =>
        work(tx),
    } as unknown as PrismaService);
  });
  const input = () => ({
    revision: 3,
    mode: 'update',
    name: 'New',
    geometryAction: 'keep',
  });
  it('blocks deleting an assigned plan and accepts an unused one', async () => {
    count = 2;
    await expect(
      service.managePlan('a', 'b', 'plan', { revision: 3, mode: 'delete' }),
    ).rejects.toMatchObject({ status: 409 });
    expect(remove).not.toHaveBeenCalled();
    count = 0;
    await expect(
      service.managePlan('a', 'b', 'plan', { revision: 3, mode: 'delete' }),
    ).resolves.toEqual({ id: 'plan' });
  });
  it('preserves geometry but invalidates calibration when replacing image', async () => {
    await service.managePlan('a', 'b', 'plan', input(), '/new.webp');
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'plan', editorRevision: 3 },
        data: expect.objectContaining({
          drawingUrl: '/new.webp',
          geometry: plan.geometry,
          editorCalibration: Prisma.DbNull,
          editorRevision: { increment: 1 },
        }),
      }),
    );
  });
  it('creates an independent copy without updating linked apartments or source', async () => {
    await expect(
      service.managePlan('a', 'b', 'plan', { ...input(), mode: 'copy' }),
    ).resolves.toEqual({ id: 'copy' });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          developerId: 'company',
          geometry: plan.geometry,
        }),
      }),
    );
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });
  it('explicit reset clears geometry, version and calibration', async () => {
    await service.managePlan('a', 'b', 'plan', {
      ...input(),
      geometryAction: 'reset',
    });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          geometry: Prisma.DbNull,
          geometryVersion: null,
          editorCalibration: Prisma.DbNull,
        }),
      }),
    );
  });
  it('rejects stale writes, revoked roles and foreign admins', async () => {
    await expect(
      service.managePlan('a', 'b', 'plan', { ...input(), revision: 2 }),
    ).rejects.toMatchObject({ status: 409 });
    actor.role = 'MEMBER';
    await expect(
      service.managePlan('a', 'b', 'plan', input()),
    ).rejects.toMatchObject({ status: 403 });
    actor.role = 'ADMIN';
    actor.developerId = 'other';
    await expect(
      service.managePlan('a', 'b', 'plan', input()),
    ).rejects.toMatchObject({ status: 404 });
    expect(update).not.toHaveBeenCalled();
  });
});
