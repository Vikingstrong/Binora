import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import type { PrismaService } from '../src/database/prisma.service.js';
import {
  FloorLayoutService,
  readBuildingAssembly,
} from '../src/admin/floor-layout.service.js';
import { ViewerService } from '../src/viewer/viewer.service.js';
import { emptyFloorLayout } from '@binora/geometry';
const url = process.env.TEST_DATABASE_URL;
if (
  !url ||
  !new URL(url).pathname.endsWith('_test') ||
  process.env.NODE_ENV === 'production'
)
  throw Error('Isolated TEST_DATABASE_URL required');
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url }),
});
const service = new FloorLayoutService(db as unknown as PrismaService),
  viewer = new ViewerService(db as unknown as PrismaService);
const ids = Object.fromEntries(
  [
    'company',
    'other',
    'project',
    'b',
    'f1',
    'f5',
    'p',
    'a1',
    'a5',
    'admin',
    'owner',
    'foreign',
    'member',
  ].map((k) => [k, randomUUID()]),
);
const geometry = {
  version: 1,
  units: 'm',
  defaults: { height: 2.8, thickness: 0.2 },
  points: [
    { id: 'a', x: 0, z: 0 },
    { id: 'b', x: 4, z: 0 },
    { id: 'c', x: 4, z: 6 },
    { id: 'd', x: 0, z: 6 },
  ],
  walls: [
    {
      id: 'a',
      startPointId: 'a',
      endPointId: 'b',
      windows: [{ offset: 1, width: 1.5, height: 1.4, sill: 0.8 }],
    },
    { id: 'b', startPointId: 'b', endPointId: 'c' },
    { id: 'c', startPointId: 'c', endPointId: 'd' },
    { id: 'd', startPointId: 'd', endPointId: 'a' },
  ],
};
const layout = () => ({
  ...emptyFloorLayout(),
  outline: [
    { x: -12, z: -10 },
    { x: 12, z: -10 },
    { x: 12, z: 10 },
    { x: -12, z: 10 },
  ],
  apartments: [
    { apartmentId: ids.a1!, planId: ids.p!, revision: 1, x: 6, z: -4, yaw: 90 },
  ],
});
beforeAll(async () => {
  await db.developer.createMany({
    data: [
      {
        id: ids.company!,
        name: 'Floor layout fixture',
        publicationStatus: 'PUBLISHED',
      },
      { id: ids.other!, name: 'Other floor fixture' },
    ],
  });
  await db.project.create({
    data: {
      id: ids.project!,
      developerId: ids.company!,
      name: 'Floor fixture',
      city: 'test',
      address: 'test',
      publicationStatus: 'PUBLISHED',
    },
  });
  await db.building.create({
    data: {
      id: ids.b!,
      developerId: ids.company!,
      projectId: ids.project!,
      name: 'A',
      floorsCount: 5,
    },
  });
  await db.floor.createMany({
    data: [
      { id: ids.f1!, number: 1 },
      { id: ids.f5!, number: 5 },
    ].map((f) => ({ ...f, buildingId: ids.b!, developerId: ids.company! })),
  });
  await db.floorPlan.create({
    data: {
      id: ids.p!,
      developerId: ids.company!,
      name: 'Floor test',
      geometry,
      geometryVersion: 1,
      editorRevision: 1,
    },
  });
  await db.apartment.createMany({
    data: [
      { id: ids.a1!, floorId: ids.f1!, number: '1' },
      { id: ids.a5!, floorId: ids.f5!, number: '51' },
    ].map((a) => ({
      ...a,
      developerId: ids.company!,
      floorPlanId: ids.p!,
      area: 24,
      rooms: 1,
      publicationStatus: 'PUBLISHED',
    })),
  });
  await db.user.createMany({
    data: [
      { id: ids.admin!, role: 'ADMIN' as const, developerId: ids.company! },
      { id: ids.owner!, role: 'OWNER' as const },
      { id: ids.foreign!, role: 'ADMIN' as const, developerId: ids.other! },
      { id: ids.member!, role: 'MEMBER' as const },
    ].map((u) => ({ ...u, email: `${u.id}@floor.test`, passwordHash: 'test' })),
  });
});
beforeEach(async () => {
  await db.floorLayout.deleteMany({
    where: { floor: { building: { projectId: ids.project! } } },
  });
  await db.floor.deleteMany({
    where: { buildingId: ids.b!, number: { in: [2, 3, 4] } },
  });
  await db.floorPlan.update({
    where: { id: ids.p! },
    data: { editorRevision: 1 },
  });
});
afterAll(async () => {
  await db.user.deleteMany({
    where: { id: { in: [ids.admin!, ids.owner!, ids.foreign!, ids.member!] } },
  });
  await db.apartment.deleteMany({ where: { id: { in: [ids.a1!, ids.a5!] } } });
  await db.floor.deleteMany({ where: { buildingId: ids.b! } });
  await db.floorPlan.deleteMany({ where: { id: ids.p! } });
  await db.building.deleteMany({ where: { id: ids.b! } });
  await db.project.deleteMany({ where: { id: ids.project! } });
  await db.developer.deleteMany({
    where: { id: { in: [ids.company!, ids.other!] } },
  });
  await db.$disconnect();
});
it('saves floor geometry without touching apartments; no-op and image revisions preserve the layout', async () => {
  const first = await service.get(ids.admin!, ids.b!, 1);
  expect(first.enabled).toBe(true);
  expect(first.revision).toBe(0);
  expect(first.apartments[0]?.plan?.windows).toHaveLength(1);
  const saved = await service.save(ids.admin!, ids.b!, 1, {
    revision: 0,
    layout: layout(),
  });
  expect(saved.revision).toBe(1);
  const noop = await service.save(ids.owner!, ids.b!, 1, {
    revision: 1,
    layout: JSON.parse(JSON.stringify(layout())),
  });
  expect(noop.revision).toBe(1);
  const image = await service.image(
    ids.admin!,
    ids.b!,
    1,
    1,
    randomUUID() + '.webp',
    600,
    500,
  );
  expect(image.revision).toBe(2);
  expect(image.layout).toEqual(saved.layout);
  expect(image.drawing?.url).toContain('/layout/drawing');
  expect(
    (await db.apartment.findUniqueOrThrow({ where: { id: ids.a1! } }))
      .floorPlanId,
  ).toBe(ids.p);
});
it('rejects foreign roles, floors, overlapping regions and stale source geometry', async () => {
  await expect(service.get(ids.member!, ids.b!, 1)).rejects.toMatchObject({
    status: 403,
  });
  await expect(service.get(ids.foreign!, ids.b!, 1)).rejects.toMatchObject({
    status: 404,
  });
  await expect(service.get(ids.admin!, ids.b!, 2)).rejects.toMatchObject({
    status: 404,
  });
  await expect(
    service.save(ids.admin!, ids.b!, 1, {
      revision: 0,
      layout: {
        ...layout(),
        apartments: [{ ...layout().apartments[0], apartmentId: ids.a5 }],
      },
    }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    service.save(ids.admin!, ids.b!, 1, {
      revision: 0,
      layout: {
        ...layout(),
        apartments: [{ ...layout().apartments[0], revision: 2 }],
      },
    }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    service.save(ids.admin!, ids.b!, 1, {
      revision: 0,
      layout: {
        ...layout(),
        spaces: [
          {
            id: 'lift',
            kind: 'lift',
            outline: [
              { x: 5, z: -5 },
              { x: 7, z: -5 },
              { x: 7, z: -3 },
              { x: 5, z: -3 },
            ],
          },
        ],
      },
    }),
  ).rejects.toMatchObject({ status: 400 });
  expect(await db.floorLayout.count({ where: { floorId: ids.f1! } })).toBe(0);
});
it('concurrent saves use CAS; copying remaps apartments explicitly and protects the target revision', async () => {
  const results = await Promise.allSettled([
    service.save(ids.admin!, ids.b!, 1, { revision: 0, layout: layout() }),
    service.save(ids.owner!, ids.b!, 1, { revision: 0, layout: layout() }),
  ]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  const copy = {
    targetFloor: 5,
    sourceRevision: 1,
    targetRevision: 0,
    mapping: [{ source: ids.a1!, target: ids.a5! }],
  };
  const target = await service.copy(ids.owner!, ids.b!, 1, copy);
  expect(target.revision).toBe(1);
  expect(
    (target.layout as ReturnType<typeof layout>).apartments[0]?.apartmentId,
  ).toBe(ids.a5);
  await expect(service.copy(ids.admin!, ids.b!, 1, copy)).rejects.toMatchObject(
    { status: 409 },
  );
  const a = await viewer.geometry(ids.member!, ids.a1!),
    b = await viewer.geometry(ids.member!, ids.a5!);
  expect(a.setting.assembly?.floors).toHaveLength(2);
  expect(b.setting.elevation).toBeCloseTo(12.6);
  expect(JSON.stringify(a.setting.assembly)).not.toContain('drawing');
  expect(JSON.stringify(a.setting.assembly)).not.toContain(ids.a5!);
  await db.floorPlan.update({
    where: { id: ids.p! },
    data: { editorRevision: 2 },
  });
  expect(
    await db.$transaction((tx) => readBuildingAssembly(tx, ids.b!, ids.a1!)),
  ).toMatchObject({
    floors: expect.arrayContaining([
      expect.objectContaining({
        layout: expect.objectContaining({ apartments: [] }),
      }),
    ]),
  });
});

it('a contour alone changes the building; one range covers empty floors without creating apartments', async () => {
  const shape = { ...layout(), apartments: [] };
  const source = await service.save(ids.admin!, ids.b!, 1, {
    revision: 0,
    layout: shape,
  });
  expect(
    (await viewer.geometry(ids.member!, ids.a1!)).setting.assembly?.floors[0]
      ?.layout.outline,
  ).toEqual(shape.outline);
  const input = {
    revision: source.revision,
    targets: [{ buildingId: ids.b!, from: 1, to: 5 }],
  };
  const preview = await service.range(ids.admin!, ids.b!, 1, input);
  expect(preview.count).toBe(5);
  expect(await db.floor.count({ where: { buildingId: ids.b! } })).toBe(2);
  const applied = await service.range(
    ids.owner!,
    ids.b!,
    1,
    { ...input, stamp: preview.stamp },
    true,
  );
  expect(applied.applied).toBe(true);
  expect(
    await db.floorLayout.count({ where: { floor: { buildingId: ids.b! } } }),
  ).toBe(5);
  expect(
    await db.apartment.count({ where: { floor: { buildingId: ids.b! } } }),
  ).toBe(2);
  expect(
    (await viewer.geometry(ids.member!, ids.a5!)).setting.assembly?.floors,
  ).toHaveLength(5);
});
it('range applies to sibling buildings, expands reserved bounds and refuses stale previews and foreign buildings', async () => {
  const otherId = randomUUID();
  await db.building.create({
    data: {
      id: otherId,
      projectId: ids.project!,
      developerId: ids.company!,
      name: 'Range sibling',
      floorsCount: 3,
    },
  });
  try {
    const shape = {
      ...layout(),
      outline: [
        { x: -18, z: -15 },
        { x: 18, z: -15 },
        { x: 18, z: 15 },
        { x: -18, z: 15 },
      ],
    };
    const saved = await service.save(ids.admin!, ids.b!, 1, {
      revision: 0,
      layout: shape,
    });
    const input = {
      revision: saved.revision,
      targets: [{ buildingId: otherId, from: 1, to: 3 }],
    };
    const preview = await service.range(ids.admin!, ids.b!, 1, input);
    await expect(
      service.range(ids.foreign!, ids.b!, 1, input),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      service.range(ids.admin!, ids.b!, 1, {
        ...input,
        targets: [{ buildingId: randomUUID(), from: 1, to: 2 }],
      }),
    ).rejects.toMatchObject({ status: 404 });
    await service.range(
      ids.admin!,
      ids.b!,
      1,
      { ...input, stamp: preview.stamp },
      true,
    );
    const model = await viewer.geometry(ids.member!, ids.a1!);
    expect(model.setting.buildingAssemblies[otherId]?.floors).toHaveLength(3);
    const sibling = await db.floor.findFirstOrThrow({
      where: { buildingId: otherId, number: 1 },
      include: { layout: true },
    });
    expect(
      (sibling.layout!.document as { apartments: object[] }).apartments,
    ).toEqual([]);
    expect(
      (sibling.layout!.document as { facadeWindows: object[] }).facadeWindows
        .length,
    ).toBeGreaterThan(0);
    await expect(
      service.range(
        ids.admin!,
        ids.b!,
        1,
        { ...input, stamp: preview.stamp },
        true,
      ),
    ).rejects.toMatchObject({ status: 409 });
    const pose = model.setting.environment?.buildings.find(
      (b) => b.id === otherId,
    );
    expect(pose?.width).toBeGreaterThanOrEqual(36);
  } finally {
    await db.floor.deleteMany({ where: { buildingId: otherId } });
    await db.building.delete({ where: { id: otherId } });
  }
});
