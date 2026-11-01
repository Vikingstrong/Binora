import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AuthSettings } from '../src/auth/auth.settings.js';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import request from 'supertest';
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_test'))
  throw new Error('Test DB required');
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url }),
});
const companies: string[] = Array.from({ length: 5 }, () => randomUUID());
const owner = randomUUID(),
  admin = randomUUID(),
  member = randomUUID();
const suffix = randomUUID();
let app: INestApplication;
const cookies = new Map([
  [owner, 'o'.repeat(43)],
  [admin, 'a'.repeat(43)],
  [member, 'm'.repeat(43)],
]);
const save = (ids: string[], actor = owner) =>
  request(app.getHttpServer())
    .put('/owner/homepage')
    .set('Cookie', `binora_session=${cookies.get(actor)}`)
    .set('Origin', 'http://localhost:3000')
    .set('X-Binora-Request', '1')
    .send({ companyIds: ids });
beforeAll(async () => {
  for (const [i, id] of companies.entries())
    await db.developer.create({
      data: {
        id,
        name: `Catalog ${i} ${suffix}`,
        publicationStatus: i === 4 ? 'DRAFT' : 'PUBLISHED',
      },
    });
  for (let i = 0; i < 14; i++)
    await db.project.create({
      data: {
        developerId: companies[i % 2],
        name: `${suffix} Residence ${i.toString().padStart(2, '0')}`,
        city: i % 2 ? 'Душанбе' : 'Худжанд',
        address: 'Address',
        publicationStatus: 'PUBLISHED',
        constructionStatus: i % 2 ? 'COMPLETED' : 'UNDER_CONSTRUCTION',
        completionYear: i % 2 ? 2025 : 2027,
      },
    });
  await db.project.create({
    data: {
      developerId: companies[2],
      name: `${suffix} 50%_home`,
      city: 'Город',
      address: 'Address',
      publicationStatus: 'PUBLISHED',
    },
  });
  for (const developerId of [companies[0], companies[4]])
    await db.project.create({
      data: {
        developerId,
        name: `${suffix} hidden`,
        city: 'Скрытый город',
        address: 'Address',
        publicationStatus: developerId === companies[0] ? 'DRAFT' : 'PUBLISHED',
        completionYear: 2199,
        constructionStatus: 'UNDER_CONSTRUCTION',
      },
    });
  for (const [id, role] of [
    [owner, 'OWNER'],
    [admin, 'ADMIN'],
    [member, 'MEMBER'],
  ] as const)
    await db.user.create({
      data: {
        id,
        email: `${id}@catalog.test`,
        passwordHash: 'unused',
        role,
        developerId: role === 'ADMIN' ? companies[0] : null,
      },
    });
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(db)
    .overrideProvider(AuthSettings)
    .useValue(
      new AuthSettings(
        new ConfigService({ WEB_ORIGIN: 'http://localhost:3000' }),
      ),
    )
    .overrideProvider(AuthService)
    .useValue({
      authenticate: async (token: string) => {
        const pair = [...cookies].find(([, t]) => t === token);
        if (!pair) throw new UnauthorizedException();
        const u = await db.user.findUniqueOrThrow({ where: { id: pair[0] } });
        return { id: u.id, role: u.role, developerId: u.developerId };
      },
    })
    .compile();
  app = module.createNestApplication();
  await app.init();
});
afterAll(async () => {
  await app?.close();
  await db.user.deleteMany({ where: { id: { in: [owner, admin, member] } } });
  await db.project.deleteMany({ where: { developerId: { in: companies } } });
  await db.developer.deleteMany({ where: { id: { in: companies } } });
  await db.$disconnect();
});
it('combines filters, paginates deterministically and excludes drafts from results and facets', async () => {
  const first = await request(app.getHttpServer())
    .get('/catalog')
    .query({ q: suffix })
    .expect(200);
  expect(first.body.total).toBe(15);
  expect(first.body.items).toHaveLength(12);
  expect(first.body.cities).not.toContain('Скрытый город');
  expect(first.body.years).not.toContain(2199);
  expect(first.body.companies.map((c: { id: string }) => c.id)).not.toContain(
    companies[3],
  );
  const second = await request(app.getHttpServer())
    .get('/catalog')
    .query({ q: suffix, page: 2 })
    .expect(200);
  expect(second.body.items).toHaveLength(3);
  expect(
    new Set([...first.body.items, ...second.body.items].map((p) => p.id)).size,
  ).toBe(15);
  const filtered = await request(app.getHttpServer())
    .get('/catalog')
    .query({
      q: `${suffix} residence`,
      developerId: companies[1],
      city: 'Душанбе',
      constructionStatus: 'COMPLETED',
      completionYear: 2025,
    })
    .expect(200);
  expect(filtered.body.total).toBe(7);
  await request(app.getHttpServer())
    .get('/catalog')
    .query({ q: '50%_home' })
    .expect(200)
    .expect((r) => expect(r.body.total).toBe(1));
  await request(app.getHttpServer())
    .get('/catalog')
    .query({ q: suffix, city: 'Несуществующий' })
    .expect(200)
    .expect((r) => expect(r.body.total).toBe(0));
});
it('validates unsupported, repeated and malformed query values', async () => {
  for (const query of [
    'page=-1',
    'completionYear=abc',
    'developerId=oops',
    'constructionStatus=FAKE',
    'q=a&q=b',
    'unknown=1',
  ])
    await request(app.getHttpServer()).get(`/catalog?${query}`).expect(400);
});
it('only Owner can select up to three eligible companies and reorder atomically', async () => {
  await request(app.getHttpServer())
    .put('/owner/homepage')
    .set('Origin', 'http://localhost:3000')
    .set('X-Binora-Request', '1')
    .send({ companyIds: [] })
    .expect(401);
  await save([companies[0]], admin).expect(403);
  await save([companies[0]], member).expect(403);
  await save([companies[2], companies[0], companies[1]]).expect(200);
  await request(app.getHttpServer())
    .get('/homepage/companies')
    .expect(200)
    .expect((r) =>
      expect(r.body.map((c: { id: string }) => c.id)).toEqual([
        companies[2],
        companies[0],
        companies[1],
      ]),
    );
  for (const ids of [
    [companies[0], companies[0]],
    [companies[3]],
    [companies[4]],
    companies.slice(0, 4),
  ])
    await save(ids).expect(400);
  await request(app.getHttpServer())
    .get('/homepage/companies')
    .expect(200)
    .expect((r) => expect(r.body[0].id).toBe(companies[2]));
  await save([companies[1], companies[2]]).expect(200);
  await request(app.getHttpServer())
    .get('/homepage/companies')
    .expect(200)
    .expect((r) =>
      expect(r.body.map((c: { id: string }) => c.id)).toEqual([
        companies[1],
        companies[2],
      ]),
    );
});
it('hides unpublished selections and uses stable daily fallback only for an empty selection', async () => {
  await db.developer.update({
    where: { id: companies[1] },
    data: { publicationStatus: 'DRAFT' },
  });
  await request(app.getHttpServer())
    .get('/homepage/companies')
    .expect(200)
    .expect((r) =>
      expect(r.body.map((c: { id: string }) => c.id)).toEqual([companies[2]]),
    );
  await save([]).expect(200);
  const a = await request(app.getHttpServer())
    .get('/homepage/companies')
    .expect(200);
  const b = await request(app.getHttpServer())
    .get('/homepage/companies')
    .expect(200);
  expect(a.body.map((c: { id: string }) => c.id)).toEqual(
    b.body.map((c: { id: string }) => c.id),
  );
  expect(a.body.length).toBeLessThanOrEqual(3);
  expect(
    a.body.every((c: { id: string }) =>
      [companies[0], companies[2]].includes(c.id),
    ),
  ).toBe(true);
});
