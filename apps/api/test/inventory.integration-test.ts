import sharp from 'sharp';
import { LocalPhotoStorage } from '../src/media/local-photo-storage.js';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AuthSettings } from '../src/auth/auth.settings.js';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { InventoryService } from '../src/admin/inventory.service.js';
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_test'))
  throw new Error('Isolated test DB required');
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url }),
});
const service = new InventoryService(db as unknown as PrismaService);
const ids = Object.fromEntries(
  [
    'company',
    'other',
    'project',
    'building',
    'admin',
    'outsider',
    'member',
  ].map((k) => [k, randomUUID()]),
);
const apartment = {
  number: '1',
  rooms: 0,
  area: '40.50',
  price: '500000',
  currency: 'TJS',
  status: 'AVAILABLE',
  publicationStatus: 'DRAFT',
  floorPlanId: null,
  description: 'Студия',
};
beforeAll(async () => {
  await db.developer.createMany({
    data: [
      { id: ids.company, name: 'Inventory' },
      { id: ids.other, name: 'Other' },
    ],
  });
  await db.project.create({
    data: {
      id: ids.project,
      developerId: ids.company,
      name: 'Inventory',
      city: 'Test',
      address: 'Test',
    },
  });
  await db.building.create({
    data: {
      id: ids.building,
      projectId: ids.project,
      developerId: ids.company,
      name: 'A',
      floorsCount: 5,
    },
  });
  await db.user.createMany({
    data: [
      {
        id: ids.admin,
        email: `${ids.admin}@test.local`,
        passwordHash: 'unused',
        role: 'ADMIN',
        developerId: ids.company,
      },
      {
        id: ids.outsider,
        email: `${ids.outsider}@test.local`,
        passwordHash: 'unused',
        role: 'ADMIN',
        developerId: ids.other,
      },
      {
        id: ids.member,
        email: `${ids.member}@test.local`,
        passwordHash: 'unused',
      },
    ],
  });
});
afterAll(async () => {
  await db.apartment.deleteMany({ where: { developerId: ids.company } });
  await db.floor.deleteMany({ where: { buildingId: ids.building } });
  await db.floorPlan.deleteMany({ where: { developerId: ids.company } });
  await db.building.delete({ where: { id: ids.building } });
  await db.project.delete({ where: { id: ids.project } });
  await db.user.deleteMany({
    where: { id: { in: [ids.admin, ids.outsider, ids.member] } },
  });
  await db.developer.deleteMany({
    where: { id: { in: [ids.company, ids.other] } },
  });
  await db.$disconnect();
});
it('previews without writing, creates repeated floors, rejects duplicate numbers atomically', async () => {
  const data = {
    from: 1,
    to: 3,
    startNumber: 1,
    apartments: [apartment, { ...apartment, rooms: 2, area: '65' }],
  };
  const preview = await service.generate(ids.admin, ids.building, data, true);
  expect(preview).toHaveLength(6);
  expect(
    await db.apartment.count({ where: { developerId: ids.company } }),
  ).toBe(0);
  await service.generate(ids.admin, ids.building, data, false);
  const floors = await service.floors(ids.admin, ids.building);
  expect(floors).toHaveLength(3);
  expect(floors[2].apartments.map((a) => a.number)).toEqual(['5', '6']);
  await expect(
    service.generate(
      ids.admin,
      ids.building,
      { ...data, from: 3, to: 4, startNumber: 5 },
      false,
    ),
  ).rejects.toThrow();
  expect(await db.floor.count({ where: { buildingId: ids.building } })).toBe(3);
});
it('rejects another company, member, out-of-range floor and duplicate building numbers', async () => {
  await expect(service.floors(ids.outsider, ids.building)).rejects.toThrow();
  await expect(service.floors(ids.member, ids.building)).rejects.toThrow();
  await expect(
    service.save(ids.admin, ids.building, 6, apartment),
  ).rejects.toThrow();
  await expect(
    service.save(ids.admin, ids.building, 4, apartment),
  ).rejects.toThrow();
});
it('serializes competing generation so only one request creates apartments', async () => {
  const data = { from: 4, to: 5, startNumber: 7, apartments: [apartment] };
  const results = await Promise.allSettled([
    service.generate(ids.admin, ids.building, data, false),
    service.generate(ids.admin, ids.building, data, false),
  ]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect(
    await db.apartment.count({ where: { developerId: ids.company } }),
  ).toBe(8);
});

it('adds another room type to occupied floors and rejects a batch containing any occupied number', async () => {
 const data={from:1,to:3,startNumber:20,apartments:[{...apartment,rooms:4}]};
 const before=await db.apartment.count({where:{developerId:ids.company}});
 await service.generate(ids.admin,ids.building,data,true);
 expect(await db.apartment.count({where:{developerId:ids.company}})).toBe(before);
 await service.generate(ids.admin,ids.building,data,false);
 expect(await db.apartment.count({where:{developerId:ids.company}})).toBe(before+3);
 for(const preview of [true,false]) await expect(service.generate(ids.admin,ids.building,{...data,startNumber:19},preview)).rejects.toMatchObject({response:{code:'APARTMENT_NUMBER_EXISTS'}});
 expect(await db.apartment.count({where:{developerId:ids.company}})).toBe(before+3);
 await expect(service.save(ids.admin,ids.building,5,{...apartment,number:'20'})).rejects.toMatchObject({response:{code:'APARTMENT_NUMBER_EXISTS'}});
});

it('HTTP contract protects writes and serves studio data without geometry', async () => {
  const files = new Map<string, Buffer>();
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(db)
    .overrideProvider(AuthSettings)
    .useValue(
      new AuthSettings(
        new ConfigService({ WEB_ORIGIN: 'http://localhost:3000' }),
      ),
    )
    .overrideProvider(LocalPhotoStorage)
    .useValue({
      put: async (k: string, v: Buffer) => {
        files.set(k, v);
      },
      get: async (k: string) => files.get(k),
      remove: async (k: string) => {
        files.delete(k);
      },
    })
    .overrideProvider(AuthService)
    .useValue({
      authenticate: async () => ({
        id: ids.admin,
        role: 'ADMIN',
        developerId: ids.company,
      }),
    })
    .compile();
  const app = module.createNestApplication();
  await app.init();
  try {
    const server = app.getHttpServer();
    await request(server)
      .post(`/admin/buildings/${ids.building}/preview`)
      .send({})
      .expect(403);
    const png = await sharp({
      create: { width: 120, height: 120, channels: 3, background: '#ffffff' },
    })
      .png()
      .toBuffer();
    const plan = await request(server)
      .post(`/admin/buildings/${ids.building}/plans`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .field('name', 'Общая планировка')
      .attach('file', png, 'plan.png')
      .expect(201);
    expect(plan.body.drawingUrl).toMatch(/^\/api\/media\/drawings\//);
    const created = await request(server)
      .post(`/admin/buildings/${ids.building}/floors/5/apartments`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send({ ...apartment, number: '99', floorPlanId: plan.body.id })
      .expect(201);
    const photo = await request(server)
      .post(
        `/admin/buildings/${ids.building}/apartments/${created.body.id}/photos`,
      )
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .attach('file', png, 'photo.png')
      .expect(201);
    await request(server)
      .get(`/admin/buildings/${ids.building}/photos/${photo.body.id}`)
      .expect('Content-Type', /image\/webp/)
      .expect(200);
    await request(server)
      .get(`/media/apartment-photos/${photo.body.id}`)
      .expect(404);
    await request(server)
      .delete(`/admin/buildings/${ids.building}/photos/${photo.body.id}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send({})
      .expect(200);
    const response = await request(server)
      .get(`/admin/buildings/${ids.building}/floors`)
      .expect(200);
    expect(response.body).toHaveLength(5);
    expect(response.body[0].apartments[0].rooms).toBe(0);
    expect(JSON.stringify(response.body)).not.toContain('developerId');
    await request(server)
      .post(`/admin/buildings/${ids.building}/floors/1/apartments`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send({ ...apartment, number: 'unique', area: '-1' })
      .expect(400);
  } finally {
    await app.close();
  }
});
