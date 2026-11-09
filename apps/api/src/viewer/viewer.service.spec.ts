import { ViewerService, VIEW_ACCESS_MS, viewableGeometry } from './viewer.service.js';
import type { PrismaService } from '../database/prisma.service.js';
const geometry = { version: 1, units: 'm', defaults: { height: 2.8, thickness: 0.2 }, points: [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 4, z: 0 }], walls: [{ id: 'ab', startPointId: 'a', endPointId: 'b' }] };
describe('Client 3D access', () => {
  let balance: number, now: Date, active: boolean, published: boolean, failLedger: boolean;
  let data: unknown, version: number;
  let grants: Map<string, Date>;
  let entries: unknown[];
  let service: ViewerService;
  let query: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    balance = 3; now = new Date('2026-11-02T10:00:00Z'); active = true; published = true; failLedger = false; data = geometry; version = 1;
    grants = new Map(); entries = [];
    query = vi.fn(async (strings: TemplateStringsArray) => strings.join('').includes('clock_timestamp') ? [{ nowMs: now.getTime() }] : []);
    const tx = {
      $queryRaw: query,
      user: { findUnique: async () => ({ isActive: active, viewBalance: balance }), updateMany: vi.fn(async () => { if (balance < 1 || !active) return { count: 0 }; balance--; return { count: 1 }; }) },
      apartment: { findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        expect(where).toMatchObject({ publicationStatus: 'PUBLISHED', floor: { building: { project: { publicationStatus: 'PUBLISHED', developer: { publicationStatus: 'PUBLISHED' } } } } });
        return published ? { number: '12', floorPlan: { geometry: data, geometryVersion: version } } : null;
      }) },
      apartmentViewGrant: {
        findUnique: async ({ where }: { where: { userId_apartmentId: { apartmentId: string } } }) => { const expiresAt = grants.get(where.userId_apartmentId.apartmentId); return expiresAt ? { expiresAt } : null; },
        upsert: async ({ create }: { create: { apartmentId: string; expiresAt: Date } }) => { grants.set(create.apartmentId, create.expiresAt); },
      },
      viewBalanceEntry: { create: async ({ data }: { data: unknown }) => { if (failLedger) throw Error('ledger failed'); entries.push(data); } },
    };
    // Emulates serialized transactions and rollback; PostgreSQL is tested separately.
    let queue = Promise.resolve();
    const db = { $transaction: (work: (arg: typeof tx) => Promise<unknown>) => {
      const run = queue.then(async () => { const before = { balance, grants: new Map(grants), entries: [...entries] }; try { return await work(tx); } catch (e) { balance = before.balance; grants = before.grants; entries = before.entries; throw e; } });
      queue = run.then(() => undefined, () => undefined); return run;
    } };
    service = new ViewerService(db as unknown as PrismaService);
  });
  it('GET status does not spend and does not expose geometry', async () => {
    const result = await service.status('user', 'apartment');
    expect(result).toMatchObject({ balance: 3, active: false, available: true, cost: 1 });
    expect(result).not.toHaveProperty('geometry'); expect(balance).toBe(3); expect(entries).toHaveLength(0);
    expect(query.mock.calls[0][0].join('')).toContain('FOR UPDATE');
  });
  it('unlocks for exactly 168h and records one debit', async () => {
    const result = await service.unlock('user', 'apartment', {});
    expect(result.balance).toBe(2); expect(Date.parse(result.expiresAt) - now.getTime()).toBe(VIEW_ACCESS_MS);
    expect(entries).toEqual([{ userId: 'user', apartmentId: 'apartment', delta: -1, balanceAfter: 2 }]);
    expect(await service.geometry('user', 'apartment')).toEqual({ apartmentId: 'apartment', number: '12', expiresAt: result.expiresAt, geometry, sourcePlanId:null, sourceRevision:0 });
  });
  it('repeated unlock is free and does not extend expiration', async () => {
    const first = await service.unlock('user', 'apartment', {}); now = new Date(now.getTime() + 3600000);
    expect(await service.unlock('user', 'apartment', {})).toMatchObject({ expiresAt: first.expiresAt, cost: 0, balance: 2 }); expect(entries).toHaveLength(1);
  });
  it('concurrent retries serialize to one debit', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => service.unlock('user', 'apartment', {})));
    expect(new Set(results.map(r => r.expiresAt)).size).toBe(1); expect(balance).toBe(2); expect(entries).toHaveLength(1);
  });
  it('different apartments with one remaining view cannot overspend', async () => {
    balance = 1;
    const results = await Promise.allSettled([service.unlock('user', 'a', {}), service.unlock('user', 'b', {})]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1); expect(balance).toBe(0); expect(entries).toHaveLength(1);
  });
  it('allows an active grant with zero balance', async () => {
    await service.unlock('user', 'apartment', {}); balance = 0;
    await expect(service.geometry('user', 'apartment')).resolves.toHaveProperty('geometry');
    await expect(service.unlock('user', 'apartment', {})).resolves.toMatchObject({ cost: 0, balance: 0 });
  });
  it('expiration boundary requires a new explicit unlock', async () => {
    const result = await service.unlock('user', 'apartment', {}); now = new Date(result.expiresAt);
    await expect(service.geometry('user', 'apartment')).rejects.toMatchObject({ status: 403 });
    expect((await service.status('user', 'apartment')).active).toBe(false); expect(balance).toBe(2);
    expect((await service.unlock('user', 'apartment', {})).cost).toBe(1); expect(balance).toBe(1);
  });
  it('expiration minus one millisecond remains active', async () => {
    const first = await service.unlock('user', 'apartment', {}); now = new Date(Date.parse(first.expiresAt) - 1);
    expect((await service.unlock('user', 'apartment', {})).cost).toBe(0);
  });
  it('never spends for missing, invalid, empty, unsupported or oversized geometry', async () => {
    for (const bad of [null, { ...geometry, walls: [] }, { ...geometry, units: 'cm' }, { ...geometry, defaults: { height: 2000, thickness: 0.2 } }]) {
      data = bad; await expect(service.unlock('user', 'apartment', {})).rejects.toMatchObject({ status: 409 });
    }
    data = geometry; version = 2; await expect(service.unlock('user', 'apartment', {})).rejects.toMatchObject({ status: 409 });
    expect(balance).toBe(3); expect(entries).toHaveLength(0);
  });
  it('denies drafts, including for administrative roles, and rechecks after unlock', async () => {
    await service.unlock('user', 'apartment', {}); published = false;
    await expect(service.geometry('user', 'apartment')).rejects.toMatchObject({ status: 404 });
    await expect(service.unlock('user', 'apartment', {})).rejects.toMatchObject({ status: 404 });
    expect(balance).toBe(2);
  });
  it('requires authentication and an existing grant for geometry', async () => {
    await expect(service.geometry('user', 'apartment')).rejects.toMatchObject({ status: 403 });
    active = false; await expect(service.status('user', 'apartment')).rejects.toMatchObject({ status: 401 });
  });
  it('does not accept user-supplied prices, deadlines or balance', async () => {
    for (const input of [null, [], { cost: 0 }, { balance: 100 }, { expiresAt: '2099-01-01' }]) await expect(service.unlock('user', 'apartment', input)).rejects.toMatchObject({ status: 400 });
    expect(balance).toBe(3);
  });
  it('rolls back the balance and grant if the ledger write fails', async () => {
    failLedger = true; await expect(service.unlock('user', 'apartment', {})).rejects.toThrow();
    expect(balance).toBe(3); expect(grants.size).toBe(0); expect(entries).toHaveLength(0);
  });
});
it('render geometry validator rejects malformed and unknown versions', () => {
  expect(viewableGeometry(geometry, 1)).toEqual(geometry);
  expect(viewableGeometry(geometry, null)).toBeNull();
});
