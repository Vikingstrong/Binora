import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AppModule } from '../src/app.module.js';

const url = process.env.TEST_DATABASE_URL;
if (
  !url ||
  !new URL(url).pathname.endsWith('_test') ||
  process.env.NODE_ENV === 'production'
) {
  throw new Error(
    'Integration tests require an isolated TEST_DATABASE_URL with a database name ending in _test',
  );
}
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url }),
});
const ids = Object.fromEntries(
  [
    'developer',
    'otherDeveloper',
    'project',
    'building',
    'floor',
    'plan',
    'otherPlan',
    'apartment',
  ].map((key) => [key, randomUUID()]),
);
let app: INestApplication;

beforeAll(async () => {
  await db.$connect();
  await db.developer.createMany({
    data: [
      {
        id: ids.developer,
        name: 'Integration fixture',
        publicationStatus: 'PUBLISHED',
      },
      { id: ids.otherDeveloper, name: 'Other company fixture' },
    ],
  });
  await db.project.create({
    data: {
      id: ids.project,
      developerId: ids.developer,
      name: 'Test',
      city: 'Test',
      address: 'Synthetic address',
      publicationStatus: 'PUBLISHED',
    },
  });
  await db.building.create({
    data: {
      id: ids.building,
      developerId: ids.developer,
      projectId: ids.project,
      name: '1',
      floorsCount: 12,
    },
  });
  await db.floor.create({
    data: {
      id: ids.floor,
      developerId: ids.developer,
      buildingId: ids.building,
      number: 5,
    },
  });
  await db.floorPlan.createMany({
    data: [
      {
        id: ids.plan,
        developerId: ids.developer,
        name: 'Test plan',
        geometry: { private: 'must-not-leak' },
        geometryVersion: 1,
      },
      {
        id: ids.otherPlan,
        developerId: ids.otherDeveloper,
        name: 'Other company plan',
      },
    ],
  });
  await db.apartment.create({
    data: {
      id: ids.apartment,
      developerId: ids.developer,
      floorId: ids.floor,
      floorPlanId: ids.plan,
      number: '24',
      rooms: 2,
      area: '64',
      publicationStatus: 'PUBLISHED',
    },
  });
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(db)
    .compile();
  app = module.createNestApplication();
  await app.init();
});

afterAll(async () => {
  await app?.close();
  // Delete only this suite's random fixture IDs; never reset or truncate the database.
  await db.apartment.deleteMany({ where: { id: ids.apartment } });
  await db.floorPlan.deleteMany({
    where: { id: { in: [ids.plan, ids.otherPlan] } },
  });
  await db.floor.deleteMany({ where: { id: ids.floor } });
  await db.building.deleteMany({ where: { id: ids.building } });
  await db.project.deleteMany({ where: { id: ids.project } });
  await db.developer.deleteMany({
    where: { id: { in: [ids.developer, ids.otherDeveloper] } },
  });
  await db.$disconnect();
});

it('reads the migrated database through HTTP without leaking geometry', async () => {
  const { body } = await request(app.getHttpServer())
    .get(`/apartments/${ids.apartment}`)
    .expect(200);
  expect(body.area).toBe('64.00');
  expect(body.has3d).toBe(true);
  expect(body.price).toBeNull();
  expect(JSON.stringify(body)).not.toMatch(
    /must-not-leak|geometry|developerId/,
  );
});

it.each(['apartment', 'project', 'developer'] as const)(
  'hides a draft %s',
  async (model) => {
    const id = ids[model];
    if (model === 'apartment')
      await db.apartment.update({
        where: { id },
        data: { publicationStatus: 'DRAFT' },
      });
    if (model === 'project')
      await db.project.update({
        where: { id },
        data: { publicationStatus: 'DRAFT' },
      });
    if (model === 'developer')
      await db.developer.update({
        where: { id },
        data: { publicationStatus: 'DRAFT' },
      });
    await request(app.getHttpServer())
      .get(`/apartments/${ids.apartment}`)
      .expect(404);
    if (model === 'apartment')
      await db.apartment.update({
        where: { id },
        data: { publicationStatus: 'PUBLISHED' },
      });
    if (model === 'project')
      await db.project.update({
        where: { id },
        data: { publicationStatus: 'PUBLISHED' },
      });
    if (model === 'developer')
      await db.developer.update({
        where: { id },
        data: { publicationStatus: 'PUBLISHED' },
      });
  },
);

it('rejects a floor plan from another developer at database level', async () => {
  await expect(
    db.apartment.update({
      where: { id: ids.apartment },
      data: { floorPlanId: ids.otherPlan },
    }),
  ).rejects.toThrow();
});

it('rejects invalid area and incomplete price data at database level', async () => {
  await expect(
    db.apartment.update({ where: { id: ids.apartment }, data: { area: '-1' } }),
  ).rejects.toThrow();
  await expect(
    db.apartment.update({
      where: { id: ids.apartment },
      data: { price: '100', currency: null },
    }),
  ).rejects.toThrow();
});
