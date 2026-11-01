import sharp from 'sharp';
import { LocalPhotoStorage } from '../src/media/local-photo-storage.js';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { InventoryService } from '../src/admin/inventory.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AuthSettings } from '../src/auth/auth.settings.js';
import { AppModule } from '../src/app.module.js';

const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_test') || process.env.NODE_ENV === 'production')
  throw new Error('An isolated TEST_DATABASE_URL ending in _test is required');
const client = () => new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const db = client();
const ids = Object.fromEntries(['company', 'other', 'project', 'building', 'floor', 'plan', 'foreignPlan', 'admin', 'outsider', 'member'].map(k => [k, randomUUID()]));
const token = 'p'.repeat(43);
const drawingKey = randomUUID() + '.webp';
let drawing: Buffer;
const path = `/admin/buildings/${ids.building}/plans/${ids.plan}/editor`;
const calibration = { width: 800, height: 600, scale: 0.01, x: -1.25, z: 2.75 };
const geometry = (x = 4.125) => ({ version: 1, units: 'm', defaults: { height: 2.8, thickness: 0.2 },
  points: [{ id: 'a', x: 0, z: 0 }, { id: 'b', x, z: 0 }],
  walls: [{ id: 'wall', startPointId: 'a', endPointId: 'b' }] });
const body = (revision = 0, x = 4.125) => ({ revision, geometry: geometry(x), calibration });
let app: INestApplication;
let actor = ids.admin;
async function application(database: PrismaClient) {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService).useValue(database)
    .overrideProvider(LocalPhotoStorage).useValue({ get: async (key: string) => { if (key !== drawingKey) throw new Error('Unknown fixture'); return drawing; } })
    .overrideProvider(AuthSettings).useValue(new AuthSettings(new ConfigService({ WEB_ORIGIN: 'http://localhost:3000' })))
    .overrideProvider(AuthService).useValue({ authenticate: async (value: string) => {
      if (value !== token) throw new UnauthorizedException();
      const user = await database.user.findUniqueOrThrow({ where: { id: actor } });
      return { id: user.id, role: user.role, developerId: user.developerId };
    } }).compile();
  const instance = module.createNestApplication();
  await instance.init();
  return instance;
}
const get = (route = path, instance = app) => request(instance.getHttpServer()).get(route).set('Cookie', `binora_session=${token}`);
const put = (payload: object, route = path) => request(app.getHttpServer()).put(route)
  .set('Cookie', `binora_session=${token}`).set('Origin', 'http://localhost:3000').set('X-Binora-Request', '1').send(payload);
const stored = () => db.floorPlan.findUniqueOrThrow({ where: { id: ids.plan } });

beforeAll(async () => {
  drawing = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#ffffff' } }).webp().toBuffer();
  await db.developer.createMany({ data: [{ id: ids.company, name: 'Editor persistence fixture' }, { id: ids.other, name: 'Foreign editor fixture' }] });
  await db.project.create({ data: { id: ids.project, developerId: ids.company, name: 'Editor', city: 'Fixture', address: 'Fixture' } });
  await db.building.create({ data: { id: ids.building, projectId: ids.project, developerId: ids.company, name: 'A', floorsCount: 2 } });
  await db.floor.create({ data: { id: ids.floor, developerId: ids.company, buildingId: ids.building, number: 1 } });
  await db.floorPlan.createMany({ data: [
    { id: ids.plan, developerId: ids.company, name: 'Shared plan', drawingUrl: '/api/media/drawings/' + drawingKey },
    { id: ids.foreignPlan, developerId: ids.other, name: 'Foreign plan' },
  ] });
  await db.apartment.createMany({ data: ['1', '2'].map(number => ({ developerId: ids.company, floorId: ids.floor, floorPlanId: ids.plan, number, rooms: 2, area: '60' })) });
  await db.user.createMany({ data: [
    { id: ids.admin, email: `${ids.admin}@test.local`, passwordHash: 'unused', role: 'ADMIN', developerId: ids.company },
    { id: ids.outsider, email: `${ids.outsider}@test.local`, passwordHash: 'unused', role: 'ADMIN', developerId: ids.other },
    { id: ids.member, email: `${ids.member}@test.local`, passwordHash: 'unused', role: 'MEMBER' },
  ] });
  app = await application(db);
});
beforeEach(async () => {
  actor = ids.admin;
  await db.user.update({ where: { id: ids.admin }, data: { role: 'ADMIN', isActive: true, developerId: ids.company } });
  await db.floorPlan.update({ where: { id: ids.plan }, data: { geometry: Prisma.DbNull, geometryVersion: null, editorCalibration: Prisma.DbNull, editorRevision: 0 } });
});
afterAll(async () => {
  if (app) await app.close();
  await db.apartment.deleteMany({ where: { developerId: ids.company } });
  await db.floor.deleteMany({ where: { id: ids.floor } });
  await db.floorPlan.deleteMany({ where: { id: { in: [ids.plan, ids.foreignPlan] } } });
  await db.building.deleteMany({ where: { id: ids.building } });
  await db.project.deleteMany({ where: { id: ids.project } });
  await db.user.deleteMany({ where: { id: { in: [ids.admin, ids.outsider, ids.member] } } });
  await db.developer.deleteMany({ where: { id: { in: [ids.company, ids.other] } } });
  await db.$disconnect();
});

it('persists geometry and underlay offsets, reopening through a new app and database connection', async () => {
  const empty = await get().expect('Cache-Control', 'no-store').expect(200);
  expect(empty.body).toMatchObject({ revision: 0, geometry: null, calibration: null });
  await put(body()).expect(200);
  const otherDb = client();
  const reopened = await application(otherDb);
  try {
    const response = await get(path, reopened).expect(200);
    expect(response.body).toMatchObject({ id: ids.plan, revision: 1, geometry: geometry(), calibration });
    expect(Object.keys(response.body).sort()).toEqual(['id', 'name', 'drawingUrl', 'revision', 'geometry', 'calibration'].sort());
  } finally { await reopened.close(); await otherDb.$disconnect(); }
  expect(await db.apartment.count({ where: { floorPlanId: ids.plan } })).toBe(2);
});
it('reopens a private drawing before publication without exposing it publicly or to another company', async () => {
  const response = await get().expect(200);
  const drawingPath = response.body.drawingUrl.replace('/api', '');
  await request(app.getHttpServer()).get(drawingPath).expect(401);
  const image = await get(drawingPath).expect('Content-Type', /image\/webp/).expect('Cache-Control', 'no-store').expect(200);
  expect(image.body).toEqual(drawing);
  await request(app.getHttpServer()).get(`/media/drawings/${drawingKey}`).expect(404);
  actor = ids.outsider;
  await get(drawingPath).expect(404);
  actor = ids.member;
  await get(drawingPath).expect(403);
  actor = ids.admin;
  await get(drawingPath.replace(ids.plan, ids.foreignPlan)).expect(404);
});
it('100 identical saves perform no SQL update and create no extra plans', async () => {
  await put(body()).expect(200);
  const tuple = () => db.$queryRaw<Array<{ version: string }>>`SELECT xmin::text AS version FROM "FloorPlan" WHERE id = ${ids.plan}::uuid`;
  const before = await tuple();
  for (let i = 0; i < 100; i++) {
    const response = await put(body(1)).expect(200);
    expect(response.body.revision).toBe(1);
  }
  expect(await tuple()).toEqual(before);
  expect(await db.floorPlan.count({ where: { developerId: ids.company } })).toBe(1);
  expect((await stored()).geometry).toEqual(geometry());
}, 15000);
it('100 changed saves replace the same shared plan and keep apartment links', async () => {
  for (let revision = 0; revision < 100; revision++) {
    const response = await put(body(revision, 4 + revision / 100)).expect(200);
    expect(response.body.revision).toBe(revision + 1);
  }
  expect(await db.floorPlan.count({ where: { developerId: ids.company } })).toBe(1);
  expect(await db.apartment.count({ where: { floorPlanId: ids.plan } })).toBe(2);
  expect((await stored()).geometry).toEqual(geometry(4.99));
}, 15000);
it('only one concurrent edit wins; stale, invalid and foreign writes preserve the winner', async () => {
  const responses = await Promise.all([put(body(0, 5)), put(body(0, 6))]);
  expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
  const winner = responses.find(r => r.status === 200)!.body;
  const before = await stored();
  await put({ ...body(), geometry: winner.geometry }).expect(409);
  await put({ ...body(1), geometry: { ...geometry(), units: 'cm' } }).expect(400);
  actor = ids.outsider;
  await put(body(1)).expect(404);
  actor = ids.admin;
  await put(body(1), path.replace(ids.plan, ids.foreignPlan)).expect(404);
  expect(await stored()).toEqual(before);
});
it('null calibration round-trips; calibration-only edits increment once', async () => {
  await put(body()).expect(200);
  const moved = { ...calibration, x: 10, z: -5 };
  await put({ ...body(1), calibration: moved }).expect(200);
  expect((await get().expect(200)).body).toMatchObject({ revision: 2, calibration: moved });
  await put({ ...body(2), calibration: null }).expect(200);
  expect((await get().expect(200)).body).toMatchObject({ revision: 3, calibration: null });
  expect((await stored()).editorCalibration).toBeNull();
});
it('rechecks revoked role and inactivity in the real transaction and enforces the revision CHECK', async () => {
  const service = new InventoryService(db as unknown as PrismaService);
  await db.user.update({ where: { id: ids.admin }, data: { role: 'MEMBER', developerId: null } });
  await expect(service.editor(ids.admin, ids.building, ids.plan, body())).rejects.toMatchObject({ status: 403 });
  await db.user.update({ where: { id: ids.admin }, data: { role: 'ADMIN', developerId: ids.company, isActive: false } });
  await expect(service.editor(ids.admin, ids.building, ids.plan, body())).rejects.toMatchObject({ status: 403 });
  await expect(db.$executeRaw`UPDATE "FloorPlan" SET "editorRevision" = -1 WHERE id = ${ids.plan}::uuid`).rejects.toThrow();
  expect((await stored()).editorRevision).toBe(0);
});
