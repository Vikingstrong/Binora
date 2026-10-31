import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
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
  await db.developerLogo.deleteMany({
    where: { developerId: { in: [ids.company, ids.foreign] } },
  });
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
it('controls construction data without overwriting it from legacy forms', async () => {
  const path = `/owner/developers/${ids.company}/projects/${ids.project}`;
  const form = {
    name: 'Media project',
    city: 'City',
    address: 'Address',
    description: '',
    publicationStatus: 'DRAFT',
  };
  const before = await get(
    `/owner/developers/${ids.company}/projects`,
    ownerToken,
  ).expect(200);
  expect(before.body[0]).toMatchObject({
    constructionStatus: null,
    completionYear: null,
  });
  const created = await request(app.getHttpServer())
    .post(`/owner/developers/${ids.company}/projects`)
    .set('Cookie', cookie())
    .set('Origin', 'http://localhost:3000')
    .set('X-Binora-Request', '1')
    .send({
      ...form,
      constructionStatus: 'UNDER_CONSTRUCTION',
      completionYear: 2029,
    })
    .expect(201);
  expect(created.body).toMatchObject({
    constructionStatus: 'UNDER_CONSTRUCTION',
    completionYear: 2029,
  });
  await db.project.delete({ where: { id: created.body.id } });
  await write('put', path, {
    ...form,
    constructionStatus: 'UNDER_CONSTRUCTION',
    completionYear: 2028,
  }).expect(200);
  const preserved = await write('put', path, form).expect(200);
  expect(preserved.body).toMatchObject({
    constructionStatus: 'UNDER_CONSTRUCTION',
    completionYear: 2028,
  });
  for (const fields of [
    { constructionStatus: 'READY', completionYear: 2028 },
    { constructionStatus: 'COMPLETED', completionYear: '2026' },
    { constructionStatus: 'COMPLETED', completionYear: 2026.5 },
    { constructionStatus: 'COMPLETED', completionYear: 1899 },
    { constructionStatus: 'COMPLETED', completionYear: 2201 },
    {
      constructionStatus: 'COMPLETED',
      completionYear: new Date().getUTCFullYear() + 1,
    },
    { constructionStatus: null, completionYear: 2026 },
    { completionYear: 2028 },
    { constructionStatus: 'COMPLETED' },
  ])
    await write('put', path, { ...form, ...fields }).expect(400);
  const adminPath = `/admin/projects/${ids.project}/construction`;
  const completed = { constructionStatus: 'COMPLETED', completionYear: 2026 };
  await write('put', adminPath, completed, otherToken).expect(404);
  await write('put', adminPath, completed, memberToken).expect(403);
  await request(app.getHttpServer()).put(adminPath).send(completed).expect(401);
  await request(app.getHttpServer())
    .put(adminPath)
    .set('Cookie', cookie(adminToken))
    .send(completed)
    .expect(403);
  const updated = await write('put', adminPath, completed, adminToken).expect(
    200,
  );
  expect(updated.body).toMatchObject(completed);
  await write(
    'put',
    adminPath,
    { ...completed, developerId: ids.foreign },
    adminToken,
  ).expect(400);
  expect(
    (await get('/admin/projects', adminToken).expect(200)).body[0],
  ).toMatchObject(completed);
  await expect(
    db.project.update({
      where: { id: ids.project },
      data: { completionYear: 2201 },
    }),
  ).rejects.toThrow();
  await write(
    'put',
    adminPath,
    { constructionStatus: null, completionYear: null },
    adminToken,
  ).expect(200);
  const cleared = await write('put', path, {
    ...form,
    constructionStatus: 'UNDER_CONSTRUCTION',
    completionYear: null,
  }).expect(200);
  expect(cleared.body.completionYear).toBeNull();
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
  await write(
    'put',
    `/owner/developers/${ids.company}/projects/${ids.project}`,
    {
      name: 'Media project',
      city: 'City',
      address: 'Address',
      description: 'Description',
      publicationStatus: 'DRAFT',
      constructionStatus: null,
      completionYear: null,
    },
  ).expect(200);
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
      constructionStatus: 'UNDER_CONSTRUCTION',
      completionYear: null,
    },
  ).expect(200);
  await get(`/projects/${ids.project}`).expect(404);
  await get(`/media/${projectPhoto}`).expect(404);
  await write('put', `/owner/developers/${ids.company}`, {
    name: 'Media company',
    publicationStatus: 'PUBLISHED',
  }).expect(200);
  const publishedForm = {
    name: 'Media project',
    city: 'City',
    address: 'Address',
    description: 'Description',
    publicationStatus: 'PUBLISHED',
  };
  await write(
    'put',
    `/owner/developers/${ids.company}/projects/${ids.project}`,
    { ...publishedForm, constructionStatus: null, completionYear: null },
  ).expect(409);
  await write(
    'put',
    `/admin/projects/${ids.project}/construction`,
    { constructionStatus: null, completionYear: null },
    adminToken,
  ).expect(409);
  await get(`/projects/${ids.project}`)
    .expect(200)
    .expect((r) => {
      expect(r.body.photos[0].id).toBe(projectPhoto);
      expect(r.body).toMatchObject({
        constructionStatus: 'UNDER_CONSTRUCTION',
        completionYear: null,
      });
      expect(JSON.stringify(r.body)).not.toMatch(
        /storageKey|developerId|publicationStatus/,
      );
    });
  const catalogue = await get('/projects').expect(200);
  expect(
    catalogue.body.find((p: { id: string }) => p.id === ids.project),
  ).toMatchObject({
    constructionStatus: 'UNDER_CONSTRUCTION',
    completionYear: null,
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

const logoUpload = (
  method: 'post' | 'put',
  developerId = ids.company,
  token = ownerToken,
  buffer = image,
  mime = 'image/png',
) =>
  request(app.getHttpServer())
    [method](`/media/developers/${developerId}/logo`)
    .set('Cookie', cookie(token))
    .set('Origin', 'http://localhost:3000')
    .set('X-Binora-Request', '1')
    .attach('file', buffer, { filename: 'logo.png', contentType: mime });
it('creates a separate transparent logo through POST, with private draft access', async () => {
  await get(`/media/developers/${ids.company}/logo`, ownerToken)
    .expect(200)
    .expect('null');
  const transparent = await sharp({
    create: {
      width: 64,
      height: 64,
      channels: 4,
      background: { r: 0, g: 128, b: 96, alpha: 0.5 },
    },
  })
    .png()
    .toBuffer();
  const res = await logoUpload(
    'post',
    ids.company,
    adminToken,
    transparent,
  ).expect(201);
  expect(Object.keys(res.body).sort()).toEqual([
    'altText',
    'height',
    'id',
    'url',
    'width',
  ]);
  expect(res.body.width).toBe(64);
  expect(
    await db.propertyPhoto.count({
      where: { developerId: ids.company, projectId: null },
    }),
  ).toBe(0);
  const file = await get(`/media/logos/${res.body.id}`, ownerToken).expect(200);
  expect((await sharp(file.body).metadata()).hasAlpha).toBe(true);
  await get(`/media/logos/${res.body.id}`).expect(404);
  await get(`/media/logos/${res.body.id}`, otherToken).expect(404);
  await get(`/media/developers/${ids.company}/logo`, otherToken).expect(404);
  await get(`/media/developers/${ids.company}/logo`, memberToken).expect(403);
  await logoUpload('post')
    .expect(409)
    .expect((r) => expect(r.body.error.code).toBe('LOGO_EXISTS'));
});
it('replaces a logo with PUT and removes the old private file and URL', async () => {
  const old = await db.developerLogo.findUniqueOrThrow({
    where: { developerId: ids.company },
  });
  await logoUpload('put', ids.company, otherToken).expect(404);
  await logoUpload('put', ids.company, memberToken).expect(403);
  const updated = await logoUpload('put').expect(200);
  expect(updated.body.id).not.toBe(old.id);
  expect(
    await db.developerLogo.count({ where: { developerId: ids.company } }),
  ).toBe(1);
  await get(`/media/logos/${old.id}`, ownerToken).expect(404);
  await expect(readFile(join(directory, old.storageKey))).rejects.toMatchObject(
    { code: 'ENOENT' },
  );
  await get(`/media/logos/${updated.body.id}`, adminToken).expect(200);
  await get(`/media/developers/${ids.company}/logo`, ownerToken)
    .expect(200)
    .expect((r) => expect(r.body.id).toBe(updated.body.id));
});
it('validates logo PUT and preserves the existing logo on failure', async () => {
  const old = await db.developerLogo.findUniqueOrThrow({
    where: { developerId: ids.company },
  });
  await logoUpload('put', ids.foreign, ownerToken).expect(404);
  await logoUpload('put', ids.company, ownerToken, Buffer.from('bad')).expect(
    400,
  );
  await logoUpload(
    'put',
    ids.company,
    ownerToken,
    Buffer.from('<svg/>'),
    'image/svg+xml',
  ).expect(400);
  await logoUpload(
    'put',
    ids.company,
    ownerToken,
    Buffer.alloc(2 * 1024 * 1024 + 1),
  ).expect(413);
  await request(app.getHttpServer())
    .put(`/media/developers/${ids.company}/logo`)
    .set('Cookie', cookie())
    .attach('file', image, 'logo.png')
    .expect(403);
  await write('put', `/media/developers/${ids.company}/logo`, {}).expect(403);
  expect(
    (
      await db.developerLogo.findUniqueOrThrow({
        where: { developerId: ids.company },
      })
    ).id,
  ).toBe(old.id);
});
it('exposes published company logos without storage metadata and protects draft publication', async () => {
  await write('put', `/owner/developers/${ids.company}`, {
    name: 'Media company',
    publicationStatus: 'PUBLISHED',
  }).expect(409);
  await upload().expect(201);
  await write('put', `/owner/developers/${ids.company}`, {
    name: 'Media company',
    publicationStatus: 'PUBLISHED',
  }).expect(200);
  const logo = await db.developerLogo.findUniqueOrThrow({
    where: { developerId: ids.company },
  });
  await get(`/media/logos/${logo.id}`).expect(200);
  await get(`/developers/${ids.company}`)
    .expect(200)
    .expect((r) => {
      expect(r.body.logo.id).toBe(logo.id);
      expect(JSON.stringify(r.body.logo)).not.toMatch(
        /storageKey|developerId|byteSize/,
      );
    });
  await write('put', `/owner/developers/${ids.company}`, {
    name: 'Media company',
    publicationStatus: 'DRAFT',
  }).expect(200);
  await get(`/media/logos/${logo.id}`).expect(404);
});
it('saves company text and logo atomically through one profile endpoint', async () => {
  const path = `/media/developers/${ids.company}/profile`;
  const profile = (token = adminToken, company = ids.company) =>
    request(app.getHttpServer())
      .put(`/media/developers/${company}/profile`)
      .set('Cookie', cookie(token))
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1');
  const old = await db.developerLogo.findUniqueOrThrow({
    where: { developerId: ids.company },
  });
  const before = await db.developer.findUniqueOrThrow({
    where: { id: ids.company },
  });
  await profile()
    .field('name', 'Changed')
    .field('description', 'About company')
    .attach('file', Buffer.from('corrupt'), 'bad.png')
    .expect(400);
  expect(
    (await db.developer.findUniqueOrThrow({ where: { id: ids.company } })).name,
  ).toBe(before.name);
  expect(
    (
      await db.developerLogo.findUniqueOrThrow({
        where: { developerId: ids.company },
      })
    ).id,
  ).toBe(old.id);
  await profile(otherToken)
    .field('name', 'Forbidden')
    .field('description', '')
    .expect(404);
  await profile(memberToken)
    .field('name', 'Forbidden')
    .field('description', '')
    .expect(403);
  await request(app.getHttpServer())
    .put(path)
    .set('Origin', 'http://localhost:3000')
    .set('X-Binora-Request', '1')
    .field('name', 'Guest')
    .field('description', '')
    .expect(401);
  await request(app.getHttpServer())
    .put(path)
    .set('Cookie', cookie())
    .field('name', 'No origin')
    .field('description', '')
    .expect(403);
  await profile()
    .field('name', 'Changed')
    .field('description', 'x'.repeat(5001))
    .expect(400);
  await profile()
    .field('name', 'Changed')
    .field('description', '')
    .field('publicationStatus', 'PUBLISHED')
    .expect(400);
  await profile().field('name', 'Changed').expect(400);
  const saved = await profile()
    .field('name', 'Unified company')
    .field('description', '  Company description\nSecond paragraph.  ')
    .attach('file', image, 'company.png')
    .expect(200);
  expect(saved.body).toMatchObject({
    id: ids.company,
    name: 'Unified company',
    description: 'Company description\nSecond paragraph.',
    publicationStatus: before.publicationStatus,
  });
  expect(saved.body.logo.id).not.toBe(old.id);
  expect(JSON.stringify(saved.body)).not.toMatch(
    /storageKey|byteSize|passwordHash/,
  );
  await get(`/media/logos/${old.id}`, ownerToken).expect(404);
  await expect(readFile(join(directory, old.storageKey))).rejects.toThrow();
  const textOnly = await profile(ownerToken)
    .field('name', 'Renamed company')
    .field('description', '')
    .expect(200);
  expect(textOnly.body.logo.id).toBe(saved.body.logo.id);
  expect(textOnly.body.description).toBe('');
  await write('put', `/owner/developers/${ids.company}`, {
    name: 'Renamed company',
    description: 'Published about',
    publicationStatus: 'PUBLISHED',
  }).expect(200);
  await get(`/developers/${ids.company}`)
    .expect(200)
    .expect((r) => {
      expect(r.body.description).toBe('Published about');
      expect(r.body.logo.id).toBe(saved.body.logo.id);
    });
  await get(`/projects/${ids.project}`)
    .expect(200)
    .expect((r) => {
      expect(r.body.developer.logo.id).toBe(saved.body.logo.id);
      expect(JSON.stringify(r.body.developer)).not.toMatch(
        /storageKey|byteSize|description/,
      );
    });
  const preserved = await write('put', `/owner/developers/${ids.company}`, {
    name: 'Renamed company',
    publicationStatus: 'DRAFT',
  }).expect(200);
  expect(preserved.body.description).toBe('Published about');
  const created = await profile(ownerToken, ids.foreign)
    .field('name', 'Foreign profile')
    .field('description', 'Owner can edit any company')
    .attach('file', image, 'company.png')
    .expect(200);
  expect(created.body.logo.id).toBeTruthy();
});

it('normalizes optional company contacts, preserves omitted fields and rejects invalid input atomically', async () => {
  const profile = (token = adminToken) =>
    request(app.getHttpServer())
      .put(`/media/developers/${ids.company}/profile`)
      .set('Cookie', cookie(token))
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1');
  const saved = await profile()
    .field('name', 'Contact company')
    .field('description', 'Contact description')
    .field('phone', '+992 (900) 123-456')
    .field('whatsapp', '+992 901 234 567')
    .expect(200);
  expect(saved.body).toMatchObject({
    phone: '+992900123456',
    whatsapp: '+992901234567',
  });
  await profile()
    .field('name', 'Must not change')
    .field('description', '')
    .field('phone', 'javascript:alert(1)')
    .expect(400);
  expect(
    (await db.developer.findUniqueOrThrow({ where: { id: ids.company } })).name,
  ).toBe('Contact company');
  await profile(otherToken)
    .field('name', 'Foreign')
    .field('description', '')
    .field('phone', '+992900123456')
    .expect(404);
  const preserved = await profile(ownerToken)
    .field('name', 'Contact company')
    .field('description', '')
    .expect(200);
  expect(preserved.body.phone).toBe('+992900123456');
  await db.developer.update({
    where: { id: ids.company },
    data: { publicationStatus: 'PUBLISHED' },
  });
  await db.project.update({
    where: { id: ids.project },
    data: { publicationStatus: 'PUBLISHED' },
  });
  await get(`/projects/${ids.project}`)
    .expect(200)
    .expect((r) =>
      expect(r.body.developer).toMatchObject({
        phone: '+992900123456',
        whatsapp: '+992901234567',
      }),
    );
  const cleared = await profile()
    .field('name', 'Contact company')
    .field('description', '')
    .field('phone', '')
    .field('whatsapp', '')
    .expect(200);
  expect(cleared.body).toMatchObject({ phone: null, whatsapp: null });
  await get(`/projects/${ids.project}`)
    .expect(200)
    .expect((r) =>
      expect(r.body.developer).toMatchObject({ phone: null, whatsapp: null }),
    );
});
