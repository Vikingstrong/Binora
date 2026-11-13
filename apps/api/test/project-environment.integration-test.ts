import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import type { PrismaService } from '../src/database/prisma.service.js';
import { AdminService } from '../src/admin/admin.service.js';
import { ViewerService } from '../src/viewer/viewer.service.js';
const url = process.env.TEST_DATABASE_URL;
if (
  !url ||
  !new URL(url).pathname.endsWith('_test') ||
  process.env.NODE_ENV === 'production'
)
  throw Error('Isolated TEST_DATABASE_URL ending in _test required');
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url }),
});
const admin = new AdminService(db as unknown as PrismaService),
  viewer = new ViewerService(db as unknown as PrismaService);
const ids = Object.fromEntries(
  [
    'owner',
    'admin',
    'foreign',
    'member',
    'other',
    'company',
    'companyB',
    'project',
    'building',
    'buildingB',
    'floor2',
    'floor20',
    'plan',
    'planB',
    'apt2',
    'apt20',
  ].map((k) => [k, randomUUID()]),
);
const plan = {
  version: 1,
  units: 'm',
  defaults: { height: 2.8, thickness: 0.2 },
  points: [
    { id: 'a', x: 0, z: 0 },
    { id: 'b', x: 6, z: 0 },
    { id: 'c', x: 6, z: 5 },
    { id: 'd', x: 0, z: 5 },
  ],
  walls: [
    { id: 'a', startPointId: 'a', endPointId: 'b' },
    { id: 'b', startPointId: 'b', endPointId: 'c' },
    { id: 'c', startPointId: 'c', endPointId: 'd' },
    { id: 'd', startPointId: 'd', endPointId: 'a' },
  ],
};
beforeAll(async () => {
  await db.developer.createMany({
    data: [
      {
        id: ids.company,
        name: 'Environment fixture',
        publicationStatus: 'PUBLISHED',
      },
      { id: ids.companyB, name: 'Foreign environment fixture' },
    ],
  });
  await db.project.create({
    data: {
      id: ids.project,
      developerId: ids.company,
      name: 'Environment fixture',
      city: 'test',
      address: 'test',
      publicationStatus: 'PUBLISHED',
    },
  });
  await db.building.createMany({
    data: [ids.building, ids.buildingB].map((id, i) => ({
      id,
      developerId: ids.company,
      projectId: ids.project,
      name: `B${i}`,
      floorsCount: 24,
    })),
  });
  await db.floor.createMany({
    data: [
      {
        id: ids.floor2,
        buildingId: ids.building,
        developerId: ids.company,
        number: 2,
      },
      {
        id: ids.floor20,
        buildingId: ids.building,
        developerId: ids.company,
        number: 20,
      },
    ],
  });
  await db.floorPlan.createMany({
    data: [
      {
        id: ids.plan,
        developerId: ids.company,
        name: 'A',
        geometry: plan,
        geometryVersion: 1,
      },
      {
        id: ids.planB,
        developerId: ids.company,
        name: 'B',
        geometry: {
          ...plan,
          points: plan.points.map((p) => ({ ...p, x: p.x + 20, z: p.z + 30 })),
        },
        geometryVersion: 1,
      },
    ],
  });
  await db.apartment.createMany({
    data: [
      { id: ids.apt2, floorId: ids.floor2, floorPlanId: ids.plan },
      { id: ids.apt20, floorId: ids.floor20, floorPlanId: ids.planB },
    ].map((v) => ({
      ...v,
      developerId: ids.company,
      number: '1',
      rooms: 1,
      area: '30',
      publicationStatus: 'PUBLISHED',
    })),
  });
  await db.user.createMany({
    data: [
      { id: ids.owner, role: 'OWNER' as const },
      { id: ids.admin, role: 'ADMIN' as const, developerId: ids.company },
      { id: ids.foreign, role: 'ADMIN' as const, developerId: ids.companyB },
      { id: ids.member, role: 'MEMBER' as const },
      { id: ids.other, role: 'MEMBER' as const },
    ].map((v) => ({
      ...v,
      email: `${v.id}@environment.test`,
      passwordHash: 'unused',
    })),
  });
});
beforeEach(async () => {
  await db.project.update({
    where: { id: ids.project },
    data: { environment: undefined, environmentRevision: 0 },
  });
  await db.$executeRaw`UPDATE "Project" SET "environment" = NULL WHERE "id" = ${ids.project}::uuid`;
});
afterAll(async () => {
  await db.user.deleteMany({
    where: {
      id: { in: [ids.owner, ids.admin, ids.foreign, ids.member, ids.other] },
    },
  });
  await db.apartment.deleteMany({
    where: { id: { in: [ids.apt2, ids.apt20] } },
  });
  await db.floor.deleteMany({
    where: { id: { in: [ids.floor2, ids.floor20] } },
  });
  await db.floorPlan.deleteMany({
    where: { id: { in: [ids.plan, ids.planB] } },
  });
  await db.building.deleteMany({ where: { projectId: ids.project } });
  await db.project.delete({ where: { id: ids.project } });
  await db.developer.deleteMany({
    where: { id: { in: [ids.company, ids.companyB] } },
  });
  await db.$disconnect();
});
it('concurrent first opens persist one project JSON shared by apartments, users and floors', async () => {
  const [a, b] = await Promise.all([
    viewer.geometry(ids.member, ids.apt2),
    viewer.geometry(ids.other, ids.apt20),
  ]);
  expect(a.setting.environment).toEqual(b.setting.environment);
  expect(a.setting.buildingId).toBe(b.setting.buildingId);
  expect(a.setting.elevation).toBeCloseTo(3.6);
  expect(b.setting.elevation).toBeCloseTo(57.6);
  const stored = await db.project.findUniqueOrThrow({
    where: { id: ids.project },
  });
  expect(stored.environmentRevision).toBe(1);
  expect(stored.environment).toEqual(a.setting.environment);
  await viewer.geometry(ids.member, ids.apt2);
  expect(
    (await db.project.findUniqueOrThrow({ where: { id: ids.project } }))
      .environmentRevision,
  ).toBe(1);
});
it('preview never publishes; applying pose and storey height changes all floor views consistently', async () => {
  const current = await admin.environment(ids.admin, ids.project);
  const unchanged = await admin.environment(
    ids.admin,
    ids.project,
    {
      seed: current.environment.seed,
      buildings: current.environment.buildings,
    },
    true,
  );
  const noOp = await admin.environment(ids.admin, ids.project, {
    revision: current.revision,
    environment: unchanged.environment,
  });
  expect(noOp.revision).toBe(current.revision);

  const buildings = current.environment.buildings.map((b) =>
    b.id === ids.building
      ? { ...b, yaw: 90, floorHeight: 3.4, groundHeight: 1 }
      : b,
  );
  const preview = await admin.environment(
    ids.admin,
    ids.project,
    { seed: 12345, buildings },
    true,
  );
  expect(
    (await db.project.findUniqueOrThrow({ where: { id: ids.project } }))
      .environment,
  ).toEqual(current.environment);
  const saved = await admin.environment(ids.owner, ids.project, {
    revision: current.revision,
    environment: preview.environment,
  });
  expect(saved.revision).toBe(2);
  const a = await viewer.geometry(ids.member, ids.apt2),
    b = await viewer.geometry(ids.member, ids.apt20);
  expect(a.setting.elevation).toBeCloseTo(4.4);
  expect(b.setting.elevation).toBeCloseTo(65.6);
  expect(a.setting.environment).toEqual(saved.environment);
  expect(b.setting.environment).toEqual(saved.environment);
});
it('CAS prevents lost updates; normal users and another company cannot edit the project', async () => {
  const current = await admin.environment(ids.owner, ids.project);
  const p = await admin.environment(
    ids.owner,
    ids.project,
    { seed: 333, buildings: current.environment.buildings },
    true,
  );
  const results = await Promise.allSettled([
    admin.environment(ids.admin, ids.project, {
      revision: current.revision,
      environment: p.environment,
    }),
    admin.environment(ids.owner, ids.project, {
      revision: current.revision,
      environment: p.environment,
    }),
  ]);
  expect(results.filter((v) => v.status === 'fulfilled')).toHaveLength(1);
  expect(results.filter((v) => v.status === 'rejected')).toHaveLength(1);
  await expect(
    admin.environment(ids.member, ids.project),
  ).rejects.toMatchObject({ status: 403 });
  await expect(
    admin.environment(ids.foreign, ids.project),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    admin.environment(
      ids.admin,
      ids.project,
      {
        seed: 12,
        buildings: [{ ...current.environment.buildings[0], id: randomUUID() }],
      },
      true,
    ),
  ).rejects.toMatchObject({ status: 400 });
});
