import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { MessagesService } from '../src/messages/messages.service.js';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AuthSettings } from '../src/auth/auth.settings.js';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import request from 'supertest';
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_test'))
  throw new Error('Isolated test DB required');
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url }),
});
const service = new MessagesService(db as unknown as PrismaService);
const ids = Object.fromEntries(
  [
    'company',
    'foreignCompany',
    'project',
    'building',
    'floor',
    'apartment',
    'draft',
    'buyer',
    'stranger',
    'admin',
    'second',
    'foreignAdmin',
    'owner',
  ].map((k) => [k, randomUUID()]),
);
const tokens = new Map<string, string>();
let app: INestApplication;
let conversation: string;
const message = (text = 'Здравствуйте, есть ли рассрочка?') => ({
  text,
  clientId: randomUUID(),
});
const cookie = (actor: string) => `binora_session=${tokens.get(actor)}`;
function post(path: string, body: object, actor: string = ids.buyer) {
  return request(app.getHttpServer())
    .post(`/messages/${path}`)
    .set('Cookie', cookie(actor))
    .set('Origin', 'http://localhost:3000')
    .set('X-Binora-Request', '1')
    .send(body);
}
function get(path: string, actor: string = ids.buyer) {
  return request(app.getHttpServer())
    .get(`/messages/${path}`)
    .set('Cookie', cookie(actor));
}
beforeAll(async () => {
  await db.developer.createMany({
    data: [
      {
        id: ids.company,
        name: 'Messages company',
        publicationStatus: 'PUBLISHED',
      },
      { id: ids.foreignCompany, name: 'Foreign' },
    ],
  });
  await db.project.create({
    data: {
      id: ids.project,
      developerId: ids.company,
      name: 'Messages project',
      city: 'City',
      address: 'Address',
      publicationStatus: 'PUBLISHED',
    },
  });
  await db.building.create({
    data: {
      id: ids.building,
      projectId: ids.project,
      developerId: ids.company,
      name: 'A',
      floorsCount: 1,
    },
  });
  await db.floor.create({
    data: {
      id: ids.floor,
      buildingId: ids.building,
      developerId: ids.company,
      number: 1,
    },
  });
  await db.apartment.createMany({
    data: [
      {
        id: ids.apartment,
        developerId: ids.company,
        floorId: ids.floor,
        number: '1',
        area: '50',
        rooms: 2,
        publicationStatus: 'PUBLISHED',
      },
      {
        id: ids.draft,
        developerId: ids.company,
        floorId: ids.floor,
        number: '2',
        area: '50',
        rooms: 2,
      },
    ],
  });
  for (const name of [
    'buyer',
    'stranger',
    'admin',
    'second',
    'foreignAdmin',
    'owner',
  ]) {
    const id = ids[name];
    tokens.set(id, (name[0] + id.replaceAll('-', '')).padEnd(43, 'x'));
    await db.user.create({
      data: {
        id,
        email: `${id}@messages.test`,
        passwordHash: 'unused',
        role:
          name === 'owner'
            ? 'OWNER'
            : ['admin', 'second', 'foreignAdmin'].includes(name)
              ? 'ADMIN'
              : 'MEMBER',
        developerId: ['admin', 'second'].includes(name)
          ? ids.company
          : name === 'foreignAdmin'
            ? ids.foreignCompany
            : null,
      },
    });
  }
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
        const entry = [...tokens].find(([, t]) => t === token);
        if (!entry) throw new UnauthorizedException();
        const u = await db.user.findUnique({ where: { id: entry[0] } });
        if (!u?.isActive) throw new UnauthorizedException();
        return { id: u.id, role: u.role, developerId: u.developerId };
      },
    })
    .compile();
  app = module.createNestApplication();
  await app.init();
});
afterAll(async () => {
  await app?.close();
  await db.user.deleteMany({
    where: {
      id: {
        in: [
          ids.buyer,
          ids.stranger,
          ids.admin,
          ids.second,
          ids.foreignAdmin,
          ids.owner,
        ],
      },
    },
  });
  await db.apartment.deleteMany({ where: { developerId: ids.company } });
  await db.floor.delete({ where: { id: ids.floor } });
  await db.building.delete({ where: { id: ids.building } });
  await db.project.delete({ where: { id: ids.project } });
  await db.developer.deleteMany({
    where: { id: { in: [ids.company, ids.foreignCompany] } },
  });
  await db.$disconnect();
});
it('requires an account and CSRF protection, validates text and hides draft apartments', async () => {
  await request(app.getHttpServer()).get('/messages/inbox').expect(401);
  await request(app.getHttpServer())
    .post(`/messages/apartments/${ids.apartment}`)
    .set('Origin', 'http://localhost:3000')
    .set('X-Binora-Request', '1')
    .send(message())
    .expect(401);
  await request(app.getHttpServer())
    .post(`/messages/apartments/${ids.apartment}`)
    .set('Cookie', cookie(ids.buyer))
    .send(message())
    .expect(403);
  for (const b of [
    message('   '),
    message('x'.repeat(2001)),
    { ...message(), buyerId: ids.stranger },
  ])
    await post(`apartments/${ids.apartment}`, b).expect(400);
  await post(`apartments/${ids.draft}`, message()).expect(404);
  await get(`apartments/${ids.apartment}`)
    .expect(200)
    .expect((r) => expect(r.body).toEqual({ conversation: null }));
  await post(`apartments/${ids.apartment}`, message(), ids.admin).expect(403);
});
it('creates one conversation and one message under concurrent retries; queue never exposes history', async () => {
  const body = message();
  const results = await Promise.all(
    Array.from({ length: 4 }, () =>
      post(`apartments/${ids.apartment}`, body).expect(201),
    ),
  );
  conversation = results[0].body.id;
  expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
  expect(
    await db.message.count({ where: { conversationId: conversation } }),
  ).toBe(1);
  await get(`apartments/${ids.apartment}`)
    .expect(200)
    .expect((r) => expect(r.body.conversation.id).toBe(conversation));
  await get('inbox', ids.admin)
    .expect(200)
    .expect((r) => {
      expect(r.body.items[0].view).toBe('queue');
      expect(JSON.stringify(r.body)).not.toContain(body.text);
    });
  for (const actor of [
    ids.admin,
    ids.second,
    ids.foreignAdmin,
    ids.stranger,
    ids.owner,
  ])
    await get(conversation, actor).expect(404);
  await get(conversation)
    .expect(200)
    .expect((r) => {
      expect(r.body.messages[0].text).toBe(body.text);
      expect(r.body.conversation.buyerLabel).toBe(ids.buyer.slice(0,9));
      expect(JSON.stringify(r.body)).not.toContain(`${ids.buyer}@messages.test`);
      expect(JSON.stringify(r.body)).not.toMatch(
        /passwordHash|buyerId|senderId/,
      );
    });
  await post(`apartments/${ids.apartment}`, {
    ...body,
    text: 'Changed',
  }).expect(409);
});
it('only the first admin can claim; transfer changes exclusive access and stays in the company', async () => {
  const results = await Promise.allSettled([
    service.claim(ids.admin, conversation),
    service.claim(ids.second, conversation),
  ]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  const c = await db.conversation.findUniqueOrThrow({
    where: { id: conversation },
  });
  const assigned = c.assignedAdminId!;
  const other = assigned === ids.admin ? ids.second : ids.admin;
  await get(conversation, other).expect(404);
  await post(
    `${conversation}/send`,
    message('Ответ администратора'),
    assigned,
  ).expect(201);
  await get(conversation)
    .expect(200)
    .expect((r) =>
      expect(
        r.body.messages.some((m: { side: string }) => m.side === 'ADMIN'),
      ).toBe(true),
    );
  await post(
    `${conversation}/transfer`,
    { adminId: ids.foreignAdmin },
    assigned,
  ).expect(400);
  await post(`${conversation}/transfer`, { adminId: other }).expect(403);
  await get(`${conversation}/recipients`, assigned)
    .expect(200)
    .expect((r) =>
      expect(r.body.map((u: { id: string }) => u.id)).toEqual([other]),
    );
  await post(`${conversation}/transfer`, { adminId: other }, assigned).expect(
    201,
  );
  await get(conversation, assigned).expect(404);
  await post(`${conversation}/send`, message(), assigned).expect(404);
  await get(conversation, other).expect(200);
  await post(`${conversation}/send`, message('Продолжим'), other).expect(201);
});
it('revoking or moving the handler releases the queue and immediately blocks access', async () => {
  const c = await db.conversation.findUniqueOrThrow({
    where: { id: conversation },
  });
  const assigned = c.assignedAdminId!;
  const other = assigned === ids.admin ? ids.second : ids.admin;
  await db.user.update({
    where: { id: assigned },
    data: { role: 'MEMBER', developerId: null },
  });
  await get(conversation, assigned).expect(404);
  await get('inbox', other)
    .expect(200)
    .expect((r) => expect(r.body.items[0].view).toBe('queue'));
  await post(`${conversation}/claim`, {}, other).expect(201);
  await db.user.update({
    where: { id: other },
    data: { developerId: ids.foreignCompany },
  });
  await get(conversation, other).expect(404);
  // The forbidden thread read rolls back its transaction. A successful buyer
  // read commits invalid-handler cleanup before both admins are restored.
  await get(conversation).expect(200);
  expect((await db.conversation.findUniqueOrThrow({where:{id:conversation}})).assignedAdminId).toBeNull();
  await db.user.updateMany({
    where: { id: { in: [ids.admin, ids.second] } },
    data: { role: 'ADMIN', developerId: ids.company },
  });
  await post(`${conversation}/claim`, {}, ids.admin).expect(201);
});
it('paginates history without duplicates and denies foreign cursors', async () => {
  const at = new Date('2026-01-01T00:00:00Z');
  await db.message.createMany({
    data: Array.from({ length: 60 }, (_, i) => ({
      id: randomUUID(),
      conversationId: conversation,
      clientId: randomUUID(),
      text: `История ${i}`,
      side: 'BUYER',
      createdAt: at,
    })),
  });
  const newest = await get(conversation).expect(200);
  expect(newest.body.messages).toHaveLength(50);
  expect(newest.body.hasMore).toBe(true);
  const older = await get(
    `${conversation}?before=${newest.body.messages[0].id}`,
  ).expect(200);
  const all = [...older.body.messages, ...newest.body.messages];
  expect(new Set(all.map((m) => m.id)).size).toBe(all.length);
  expect(older.body.hasMore).toBe(false);
  await get(`${conversation}?before=${randomUUID()}`).expect(404);
});
it('limits sends but accepts a retry of an already accepted message', async () => {
  const body = message('Проверка повторной отправки');
  await post(`${conversation}/send`, body).expect(201);
  const current = await db.message.count({
    where: {
      senderId: ids.buyer,
      createdAt: { gte: new Date(Date.now() - 60000) },
    },
  });
  for (let i = current; i < 20; i++)
    await post(`${conversation}/send`, message(`Вопрос ${i}`)).expect(201);
  await post(`${conversation}/send`, message()).expect(429);
  await post(`${conversation}/send`, body).expect(201);
});
it('rejects new inquiries when the company has no active admin', async () => {
  await db.user.updateMany({
    where: { id: { in: [ids.admin, ids.second] } },
    data: { isActive: false },
  });
  await post(`apartments/${ids.apartment}`, message(), ids.stranger)
    .expect(409)
    .expect((r) => expect(r.body.error.code).toBe('NO_MESSAGE_ADMIN'));
});

it('keeps history when an admin is deleted and removes the conversation with its buyer', async () => {
  await db.user.delete({ where: { id: ids.admin } });
  const c = await db.conversation.findUniqueOrThrow({
    where: { id: conversation },
  });
  expect(c.assignedAdminId).toBeNull();
  expect(
    await db.message.count({
      where: { conversationId: conversation, side: 'ADMIN' },
    }),
  ).toBeGreaterThan(0);
  await get(conversation).expect(200);
  await db.user.delete({ where: { id: ids.buyer } });
  expect(await db.conversation.count({ where: { id: conversation } })).toBe(0);
  expect(
    await db.message.count({ where: { conversationId: conversation } }),
  ).toBe(0);
});
