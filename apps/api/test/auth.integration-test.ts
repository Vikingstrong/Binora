import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { ConfigService } from '@nestjs/config';
import { AuthSettings } from '../src/auth/auth.settings.js';
import { AppModule } from '../src/app.module.js';
import { digest } from '../src/auth/auth.crypto.js';
import { AuthRateLimitService } from '../src/auth/auth-rate-limit.service.js';

const url = process.env.TEST_DATABASE_URL;
if (
  !url ||
  !new URL(url).pathname.endsWith('_test') ||
  process.env.NODE_ENV === 'production'
)
  throw new Error('Isolated TEST_DATABASE_URL ending in _test required');
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url }),
  log: [],
});
const suffix = randomUUID();
const credentials = {
  email: `auth-${suffix}@example.test`,
  password: 'Synthetic integration password 123',
};
const ids = {
  company: randomUUID(),
  otherCompany: randomUUID(),
  owner: randomUUID(),
};
let app: INestApplication;
let cookie: string;
let userId: string;
let token: string;
async function createApp() {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AuthSettings)
    .useValue(
      new AuthSettings(
        new ConfigService({
          NODE_ENV: 'test',
          WEB_ORIGIN: 'http://localhost:3000',
        }),
      ),
    )
    .overrideProvider(PrismaService)
    .useValue(db)
    .compile();
  const app = module.createNestApplication();
  await app.init();
  return app;
}
const mutation = (path: string) =>
  request(app.getHttpServer())
    .post(`/auth/${path}`)
    .set('Origin', 'http://localhost:3000')
    .set('X-Binora-Request', '1');
const me = (value = cookie) =>
  request(app.getHttpServer()).get('/auth/me').set('Cookie', value);
const getCookie = (response: { headers: Record<string, unknown> }) =>
  (response.headers['set-cookie'] as string[])[0].split(';')[0];

beforeAll(async () => {
  await db.$connect();
  app = await createApp();
  await db.developer.createMany({
    data: [
      { id: ids.company, name: 'Auth synthetic company' },
      { id: ids.otherCompany, name: 'Other auth synthetic company' },
    ],
  });
});
afterAll(async () => {
  await app.close();
  await db.user.deleteMany({
    where: { id: { in: [userId, ids.owner].filter(Boolean) } },
  });
  await db.authRateLimit.deleteMany({
    where: {
      key: {
        in: [
          digest('email:' + credentials.email),
          digest('email:rate-' + suffix),
          digest('ip:rate-' + suffix),
          digest('ip:127.0.0.1'),
          digest('ip:::ffff:127.0.0.1'),
        ],
      },
    },
  });
  await db.developer.deleteMany({
    where: { id: { in: [ids.company, ids.otherCompany] } },
  });
  await db.$disconnect();
});

it('atomically creates a Member, three views and hashed session; never returns password or token', async () => {
  const response = await mutation('register').send(credentials).expect(201);
  userId = response.body.id;
  cookie = getCookie(response);
  token = cookie.split('=')[1];
  expect(response.body).toEqual({
    id: userId,
    email: credentials.email,
    role: 'MEMBER',
    developerId: null,
    viewBalance: 3,
  });
  const stored = await db.user.findUniqueOrThrow({ where: { id: userId } });
  expect(stored.passwordHash).toMatch(/^scrypt\$/);
  expect(stored.passwordHash).not.toContain(credentials.password);
  const sessions = await db.session.findMany({ where: { userId } });
  expect(sessions).toHaveLength(1);
  expect(sessions[0].tokenHash).toBe(digest(token));
  expect(JSON.stringify(sessions)).not.toContain(token);
  await me().expect(200);
});
it('rejects duplicate normalization without granting extra views', async () => {
  await mutation('register')
    .send({ ...credentials, email: ` ${credentials.email.toUpperCase()} ` })
    .expect(409);
  expect(await db.user.count({ where: { email: credentials.email } })).toBe(1);
  expect(
    (await db.user.findUniqueOrThrow({ where: { id: userId } })).viewBalance,
  ).toBe(3);
});
it('uses the same failure for unknown account and incorrect password', async () => {
  const invalid = await mutation('login')
    .send({ ...credentials, password: 'Wrong synthetic password' })
    .expect(401);
  const unknown = await mutation('login')
    .send({ ...credentials, email: `missing-${suffix}@example.test` })
    .expect(401);
  expect(invalid.body).toEqual(unknown.body);
});
it('rotates old session and survives application restart', async () => {
  const oldCookie = cookie;
  const response = await mutation('login')
    .set('Cookie', cookie)
    .send(credentials)
    .expect(200);
  cookie = getCookie(response);
  token = cookie.split('=')[1];
  expect(cookie).not.toBe(oldCookie);
  await me(oldCookie).expect(401);
  await app.close();
  app = await createApp();
  await me().expect(200);
});
it('rejects expiration, idle timeout and disabled account', async () => {
  const tokenHash = digest(token);
  await db.session.update({
    where: { tokenHash },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await me().expect(401);
  await db.session.update({
    where: { tokenHash },
    data: {
      expiresAt: new Date(Date.now() + 86400000),
      lastSeenAt: new Date(Date.now() - 86400001),
    },
  });
  await me().expect(401);
  await db.session.update({
    where: { tokenHash },
    data: { lastSeenAt: new Date() },
  });
  await db.user.update({ where: { id: userId }, data: { isActive: false } });
  await me().expect(401);
  await mutation('login').send(credentials).expect(401);
  await db.user.update({ where: { id: userId }, data: { isActive: true } });
});
it('revokes on logout at database level and refuses replay', async () => {
  await mutation('logout').set('Cookie', cookie).send({}).expect(204);
  await me().expect(401);
  expect(
    await db.session.findUnique({ where: { tokenHash: digest(token) } }),
  ).toBeNull();
});
it('enforces role/company, balance and unique Owner constraints even on direct writes', async () => {
  await expect(
    db.user.update({ where: { id: userId }, data: { role: 'ADMIN' } }),
  ).rejects.toThrow();
  await expect(
    db.user.update({
      where: { id: userId },
      data: { developerId: ids.company },
    }),
  ).rejects.toThrow();
  await expect(
    db.user.update({ where: { id: userId }, data: { viewBalance: -1 } }),
  ).rejects.toThrow();
  const target = await db.user.findUniqueOrThrow({ where: { id: userId } });
  await db.user.create({
    data: {
      id: ids.owner,
      email: `owner-${suffix}@example.test`,
      passwordHash: target.passwordHash,
      role: 'OWNER',
    },
  });
  await expect(
    db.user.update({ where: { id: userId }, data: { role: 'OWNER' } }),
  ).rejects.toThrow();
});
it('Owner assigns/revokes Admin; same session reflects current company and revocation', async () => {
  cookie = getCookie(await mutation('login').send(credentials).expect(200));
  const ownerLogin = await mutation('login')
    .send({ ...credentials, email: `owner-${suffix}@example.test` })
    .expect(200);
  const ownerCookie = getCookie(ownerLogin);
  const assign = (developerId: string | null) =>
    request(app.getHttpServer())
      .put(`/auth/admins/${userId}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .set('Cookie', ownerCookie)
      .send({ developerId });
  await assign(ids.company).expect(200);
  await me()
    .expect(200)
    .expect((res) => expect(res.body.role).toBe('ADMIN'));
  await request(app.getHttpServer())
    .get(`/auth/company/${ids.company}`)
    .set('Cookie', cookie)
    .expect(200);
  await request(app.getHttpServer())
    .get(`/auth/company/${ids.otherCompany}`)
    .set('Cookie', cookie)
    .expect(403);
  await assign(ids.otherCompany).expect(200);
  await request(app.getHttpServer())
    .get(`/auth/company/${ids.company}`)
    .set('Cookie', cookie)
    .expect(403);
  await request(app.getHttpServer())
    .get(`/auth/company/${ids.otherCompany}`)
    .set('Cookie', cookie)
    .expect(200);
  await assign(null).expect(200);
  await me()
    .expect(200)
    .expect((res) => expect(res.body.role).toBe('MEMBER'));
  await request(app.getHttpServer())
    .get(`/auth/company/${ids.otherCompany}`)
    .set('Cookie', cookie)
    .expect(403);
  const updated = await db.user.findUniqueOrThrow({ where: { id: userId } });
  expect(updated.role).toBe('MEMBER');
  expect(updated.developerId).toBeNull();
});
it('Admin edits own company and buildings without crossing companies', async () => {
  const projectId = randomUUID();
  const foreignId = randomUUID();
  let buildingId: string | undefined;
  await db.project.createMany({
    data: [
      {
        id: projectId,
        developerId: ids.company,
        name: 'Own project',
        city: 'City',
        address: 'Address',
      },
      {
        id: foreignId,
        developerId: ids.otherCompany,
        name: 'Foreign project',
        city: 'City',
        address: 'Address',
      },
    ],
  });
  await db.user.update({
    where: { id: userId },
    data: { role: 'ADMIN', developerId: ids.company },
  });
  const adminGet = (path: string) =>
    request(app.getHttpServer()).get(`/admin/${path}`).set('Cookie', cookie);
  const adminWrite = (method: 'post' | 'put', path: string, data: object) =>
    request(app.getHttpServer())
      [method](`/admin/${path}`)
      .set('Cookie', cookie)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send(data);
  try {
    await adminGet('projects')
      .expect(200)
      .expect((res) =>
        expect(res.body.map((p: { id: string }) => p.id)).toEqual([projectId]),
      );
    await adminWrite('put', 'company', {
      name: 'Updated company',
      publicationStatus: 'DRAFT',
    }).expect(200);
    expect(
      (await db.developer.findUniqueOrThrow({ where: { id: ids.company } }))
        .name,
    ).toBe('Updated company');
    const created = await adminWrite(
      'post',
      `projects/${projectId}/buildings`,
      { name: 'A', floorsCount: 10 },
    ).expect(201);
    buildingId = created.body.id;
    expect(
      (await db.building.findUniqueOrThrow({ where: { id: buildingId } }))
        .developerId,
    ).toBe(ids.company);
    await adminWrite('post', `projects/${projectId}/buildings`, {
      name: 'A',
      floorsCount: 10,
    }).expect(409);
    await adminWrite('put', `projects/${projectId}/buildings/${buildingId}`, {
      name: 'B',
      floorsCount: 12,
    }).expect(200);
    await adminGet(`projects/${foreignId}/buildings`).expect(404);
    await adminWrite('post', `projects/${foreignId}/buildings`, {
      name: 'Foreign',
      floorsCount: 5,
    }).expect(404);
    await db.floor.create({
      data: { developerId: ids.company, buildingId: buildingId!, number: 10 },
    });
    await adminWrite('put', `projects/${projectId}/buildings/${buildingId}`, {
      name: 'B',
      floorsCount: 9,
    }).expect(400);
    await db.user.update({
      where: { id: userId },
      data: { role: 'MEMBER', developerId: null },
    });
    await adminGet('company').expect(403);
    await me().expect(200);
  } finally {
    await db.user.update({
      where: { id: userId },
      data: { role: 'MEMBER', developerId: null },
    });
    if (buildingId) {
      await db.floor.deleteMany({ where: { buildingId } });
      await db.building.delete({ where: { id: buildingId } });
    }
    await db.project.deleteMany({
      where: { id: { in: [projectId, foreignId] } },
    });
  }
});
it('atomically limits concurrent attempts and resets expired windows', async () => {
  const limiter = new AuthRateLimitService(db as PrismaService);
  const results = await Promise.allSettled(
    Array.from({ length: 15 }, () =>
      limiter.consume(`rate-${suffix}`, `rate-${suffix}`),
    ),
  );
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(10);
  expect(results.filter((r) => r.status === 'rejected')).toHaveLength(5);
  await db.authRateLimit.update({
    where: { key: digest('email:rate-' + suffix) },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await expect(
    limiter.consume(`rate-${suffix}`, `rate-${suffix}`),
  ).resolves.toBeUndefined();
});

it('accepts a nine-character password; deleting an Admin removes every session and preserves companies', async () => {
  const account = {
    email: `delete-${suffix}@example.test`,
    password: '123456789',
  };
  const registered = await mutation('register').send(account).expect(201);
  const accountId = registered.body.id;
  const firstCookie = getCookie(registered);
  try {
    await db.user.update({
      where: { id: accountId },
      data: { role: 'ADMIN', developerId: ids.company },
    });
    const second = await mutation('login').send(account).expect(200);
    const secondCookie = getCookie(second);
    const remove = (password: string) =>
      request(app.getHttpServer())
        .delete('/auth/account')
        .set('Origin', 'http://localhost:3000')
        .set('X-Binora-Request', '1')
        .set('Cookie', firstCookie)
        .send({ password });
    await remove('incorrect-password').expect(401);
    expect(
      await db.user.findUnique({ where: { id: accountId } }),
    ).not.toBeNull();
    expect(await db.session.count({ where: { userId: accountId } })).toBe(2);
    await remove(account.password).expect(204);
    expect(await db.user.findUnique({ where: { id: accountId } })).toBeNull();
    expect(await db.session.count({ where: { userId: accountId } })).toBe(0);
    await me(firstCookie).expect(401);
    await me(secondCookie).expect(401);
    expect(
      await db.developer.findUnique({ where: { id: ids.company } }),
    ).not.toBeNull();
    await mutation('login').send(account).expect(401);
  } finally {
    await db.user.deleteMany({ where: { id: accountId } });
    await db.authRateLimit.deleteMany({
      where: { key: digest('email:' + account.email) },
    });
  }
});
it('blocks deleting the sole Owner; transfers atomically to Admin and revokes both accounts’ sessions', async () => {
  const ownerCredentials = {
    ...credentials,
    email: `owner-${suffix}@example.test`,
  };
  const login = await mutation('login').send(ownerCredentials).expect(200);
  const ownerCookie = getCookie(login);
  const blocked = await request(app.getHttpServer())
    .delete('/auth/account')
    .set('Origin', 'http://localhost:3000')
    .set('X-Binora-Request', '1')
    .set('Cookie', ownerCookie)
    .send({ password: credentials.password })
    .expect(409);
  expect(blocked.body.error.code).toBe('OWNER_TRANSFER_REQUIRED');
  await me(ownerCookie).expect(200);
  const transfer = (target: string, password = credentials.password) =>
    mutation('owner/transfer')
      .set('Cookie', ownerCookie)
      .send({ userId: target, password });
  await transfer(userId, 'incorrect-password').expect(401);
  await transfer(randomUUID()).expect(404);
  await transfer(ids.owner).expect(403);
  expect(await db.user.count({ where: { role: 'OWNER' } })).toBe(1);
  // Assignment preserves both sessions; transfer below still invalidates both.
  await request(app.getHttpServer())
    .put(`/auth/admins/${userId}`)
    .set('Origin', 'http://localhost:3000')
    .set('X-Binora-Request', '1')
    .set('Cookie', ownerCookie)
    .send({ developerId: ids.company })
    .expect(200);
  const admin = await mutation('login').send(credentials).expect(200);
  const adminCookie = getCookie(admin);
  await mutation('owner/transfer')
    .set('Cookie', adminCookie)
    .send({ userId: ids.owner, password: credentials.password })
    .expect(403);
  await transfer(userId).expect(204);
  expect(await db.user.count({ where: { role: 'OWNER' } })).toBe(1);
  expect(
    await db.user.findUniqueOrThrow({ where: { id: userId } }),
  ).toMatchObject({ role: 'OWNER', developerId: null });
  expect(
    await db.user.findUniqueOrThrow({ where: { id: ids.owner } }),
  ).toMatchObject({ role: 'MEMBER', developerId: null });
  await me(ownerCookie).expect(401);
  await me(adminCookie).expect(401);
  expect(
    await db.session.count({ where: { userId: { in: [userId, ids.owner] } } }),
  ).toBe(0);
  const previousOwner = await mutation('login')
    .send(ownerCredentials)
    .expect(200);
  await request(app.getHttpServer())
    .delete('/auth/account')
    .set('Origin', 'http://localhost:3000')
    .set('X-Binora-Request', '1')
    .set('Cookie', getCookie(previousOwner))
    .send({ password: credentials.password })
    .expect(204);
  expect(await db.user.findUnique({ where: { id: ids.owner } })).toBeNull();
});
