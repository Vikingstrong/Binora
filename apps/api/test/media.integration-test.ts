import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AppModule } from '../src/app.module.js';
import { AuthSettings } from '../src/auth/auth.settings.js';
import { LocalPhotoStorage } from '../src/media/local-photo-storage.js';
import { digest, hashPassword } from '../src/auth/auth.crypto.js';
import request from 'supertest';
import sharp from 'sharp';
const url = process.env.TEST_DATABASE_URL;
if (
  !url ||
  !new URL(url).pathname.endsWith('_test') ||
  process.env.NODE_ENV === 'production'
)
  throw new Error('Isolated test database required');
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url }),
  log: [],
});
const ids = {
  company: randomUUID(),
  foreign: randomUUID(),
  project: randomUUID(),
  owner: randomUUID(),
  admin: randomUUID(),
  other: randomUUID(),
  member: randomUUID(),
};
const ownerToken = 'o'.repeat(43),
  adminToken = 'a'.repeat(43),
  otherToken = 'b'.repeat(43),
  memberToken = 'm'.repeat(43);
const cookie = (token = ownerToken) => `binora_session=${token}`;
let app: INestApplication;
let directory: string;
let image: Buffer;
let photoId: string;
async function createApp() {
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
    .useValue(
      new LocalPhotoStorage(
        new ConfigService({ MEDIA_STORAGE_DIR: directory }),
      ),
    )
    .compile();
  const result = module.createNestApplication();
  await result.init();
  return result;
}
const upload = (
  kind = 'developers',
  id = ids.company,
  token = ownerToken,
  buffer = image,
  mime = 'image/png',
) =>
  request(app.getHttpServer())
    .post(`/media/${kind}/${id}`)
    .set('Cookie', cookie(token))
    .set('Origin', 'http://localhost:3000')
    .set('X-Binora-Request', '1')
    .field('altText', 'Тестовый фасад')
    .attach('file', buffer, { filename: 'test.png', contentType: mime });
const write = (
  method: 'put' | 'delete',
  path: string,
  data: object = {},
  token = ownerToken,
) =>
  request(app.getHttpServer())
    [method](path)
    .set('Cookie', cookie(token))
    .set('Origin', 'http://localhost:3000')
    .set('X-Binora-Request', '1')
    .send(data);
const get = (path: string, token?: string) => {
  const req = request(app.getHttpServer()).get(path);
  return token ? req.set('Cookie', cookie(token)) : req;
};
beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'binora-media-test-'));
  await db.$connect();
  await db.developer.createMany({
    data: [
      { id: ids.company, name: 'Media company' },
      { id: ids.foreign, name: 'Foreign media company' },
    ],
  });
  await db.project.create({
    data: {
      id: ids.project,
      developerId: ids.company,
      name: 'Media project',
      city: 'City',
      address: 'Address',
    },
  });
  const passwordHash = await hashPassword('Synthetic test password');
  for (const [id, role, developerId, token] of [
    [ids.owner, 'OWNER', null, ownerToken],
    [ids.admin, 'ADMIN', ids.company, adminToken],
    [ids.other, 'ADMIN', ids.foreign, otherToken],
    [ids.member, 'MEMBER', null, memberToken],
  ] as const) {
    await db.user.create({
      data: {
        id,
        email: `${id}@example.test`,
        role,
        developerId,
        passwordHash,
      },
    });
    await db.session.create({
      data: {
        tokenHash: digest(token),
        userId: id,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
  }
  image = await sharp({
    create: { width: 200, height: 150, channels: 3, background: '#789abc' },
  })
    .png()
    .toBuffer();
  app = await createApp();
});
afterAll(async () => {
  await app?.close();
  await db.propertyPhoto.deleteMany({
    where: { developerId: { in: [ids.company, ids.foreign] } },
  });
  await db.project.deleteMany({ where: { id: ids.project } });
  await db.user.deleteMany({
    where: { id: { in: [ids.owner, ids.admin, ids.other, ids.member] } },
  });
  await db.developer.deleteMany({
    where: { id: { in: [ids.company, ids.foreign] } },
  });
  await db.$disconnect();
  if (directory) await rm(directory, { recursive: true, force: true });
});
it('requires a photo to publish and stores WebP with an explicit DTO', async () => {
  await write('put', `/owner/developers/${ids.company}`, {
    name: 'Media company',
    publicationStatus: 'PUBLISHED',
  }).expect(409);
  const res = await upload().expect(201);
  photoId = res.body.id;
  expect(res.body).toEqual({
    id: photoId,
    url: `/api/media/${photoId}`,
    altText: 'Тестовый фасад',
    width: 200,
    height: 150,
    position: 0,
  });
  const raw = await db.propertyPhoto.findUniqueOrThrow({
    where: { id: photoId },
  });
  expect(raw.storageKey).toMatch(/\.webp$/);
  const file = await get(`/media/${photoId}`, ownerToken).expect(200);
  expect(file.headers['content-type']).toBe('image/webp');
  expect(file.headers['x-content-type-options']).toBe('nosniff');
  expect((await sharp(file.body).metadata()).format).toBe('webp');
});
it('protects draft images and mutations by current company', async () => {
  await get(`/media/${photoId}`).expect(404);
  await get(`/media/${photoId}`, memberToken).expect(404);
  await get(`/media/${photoId}`, otherToken).expect(404);
  await get(`/media/${photoId}`, adminToken).expect(200);
  await upload('developers', ids.company, otherToken).expect(404);
  await upload('developers', ids.company, memberToken).expect(403);
  await get(`/media/developers/${ids.company}`, otherToken).expect(404);
  await write('delete', `/media/${photoId}`, {}, otherToken).expect(404);
});
it('rejects corrupt, oversized, unsupported input and absent Origin', async () => {
  await upload(
    'developers',
    ids.company,
    ownerToken,
    Buffer.from('not an image'),
  ).expect(400);
  await upload(
    'developers',
    ids.company,
    ownerToken,
    Buffer.from('<svg/>'),
    'image/svg+xml',
  ).expect(400);
  await upload(
    'developers',
    ids.company,
    ownerToken,
    Buffer.alloc(5 * 1024 * 1024 + 1),
  ).expect(413);
  await request(app.getHttpServer())
    .post(`/media/developers/${ids.company}`)
    .set('Cookie', cookie())
    .field('altText', 'Test')
    .attach('file', image, 'test.png')
    .expect(403);
  expect(
    await db.propertyPhoto.count({ where: { developerId: ids.company } }),
  ).toBe(1);
});
it('persists across restart and exposes only published chains', async () => {
  await app.close();
  app = await createApp();
  await get(`/media/${photoId}`, adminToken).expect(200);
  const res = await upload('projects', ids.project, adminToken).expect(201);
  const projectPhoto = res.body.id;
  await write(
    'put',
    `/owner/developers/${ids.company}/projects/${ids.project}`,
    {
      name: 'Media project',
      city: 'City',
      address: 'Address',
      description: '',
      publicationStatus: 'PUBLISHED',
    },
  ).expect(409);
  await write(
    'put',
    `/owner/developers/${ids.company}/projects/${ids.project}`,
    {
      name: 'Media project',
      city: 'City',
      address: 'Address',
      description: 'Description',
      publicationStatus: 'PUBLISHED',
    },
  ).expect(200);
  await get(`/projects/${ids.project}`).expect(404);
  await get(`/media/${projectPhoto}`).expect(404);
  await write('put', `/owner/developers/${ids.company}`, {
    name: 'Media company',
    publicationStatus: 'PUBLISHED',
  }).expect(200);
  await get(`/projects/${ids.project}`)
    .expect(200)
    .expect((r) => {
      expect(r.body.photos[0].id).toBe(projectPhoto);
      expect(JSON.stringify(r.body)).not.toMatch(
        /storageKey|developerId|publicationStatus/,
      );
    });
  await get(`/media/${photoId}`).expect(200);
  await get(`/media/${projectPhoto}`).expect(200);
  await write('delete', `/media/${photoId}`).expect(409);
});
it('changes cover and protects the last photo under concurrent deletion', async () => {
  const second = await upload().expect(201);
  await write('put', `/media/${second.body.id}/cover`)
    .expect(200)
    .expect((r) => {
      expect(r.body[0].id).toBe(second.body.id);
      expect(JSON.stringify(r.body)).not.toMatch(
        /storageKey|developerId|byteSize/,
      );
    });
  const results = await Promise.all([
    write('delete', `/media/${photoId}`),
    write('delete', `/media/${second.body.id}`),
  ]);
  expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
    204, 409,
  ]);
  expect(
    await db.propertyPhoto.count({
      where: { developerId: ids.company, projectId: null },
    }),
  ).toBe(1);
});
it('unpublishes immediately and allows removal after unpublishing', async () => {
  await write('put', `/owner/developers/${ids.company}`, {
    name: 'Media company',
    publicationStatus: 'DRAFT',
  }).expect(200);
  await get(`/projects/${ids.project}`).expect(404);
  const left = await db.propertyPhoto.findFirstOrThrow({
    where: { developerId: ids.company, projectId: null },
  });
  await get(`/media/${left.id}`).expect(404);
  await get(`/media/${left.id}`, adminToken).expect(200);
  await write('delete', `/media/${left.id}`).expect(204);
  await get(`/media/${left.id}`, ownerToken).expect(404);
});
