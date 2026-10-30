import { Test } from '@nestjs/testing';
import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AuthSettings } from '../src/auth/auth.settings.js';
const id = '11111111-1111-4111-8111-111111111111';
const token = 't'.repeat(43);
describe('Owner dashboard HTTP', () => {
  let app: INestApplication;
  let role = 'OWNER';
  const db = {
    developer: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    project: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    user: { findMany: vi.fn() },
  };
  beforeEach(async () => {
    vi.resetAllMocks();
    role = 'OWNER';
    db.developer.findMany.mockResolvedValue([]);
    db.user.findMany.mockResolvedValue([]);
    db.developer.findUnique.mockResolvedValue({ id });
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
        authenticate: async (value: string) => {
          if (value !== token) throw new UnauthorizedException();
          return { id, role };
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterEach(async () => {
    await app.close();
  });
  it('denies guests, Members and Admins including company writes', async () => {
    await request(app.getHttpServer()).get('/owner/users').expect(401);
    for (role of ['MEMBER', 'ADMIN']) {
      await request(app.getHttpServer())
        .get('/owner/users')
        .set('Cookie', `binora_session=${token}`)
        .expect(403);
      await request(app.getHttpServer())
        .post('/owner/developers')
        .set('Cookie', `binora_session=${token}`)
        .set('Origin', 'http://localhost:3000')
        .set('X-Binora-Request', '1')
        .send({ name: 'Company', publicationStatus: 'DRAFT' })
        .expect(403);
    }
    expect(db.user.findMany).not.toHaveBeenCalled();
    expect(db.developer.create).not.toHaveBeenCalled();
  });
  it('selects public user fields explicitly and disables caching', async () => {
    const res = await request(app.getHttpServer())
      .get('/owner/users')
      .set('Cookie', `binora_session=${token}`)
      .expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(db.user.findMany.mock.calls[0][0].select).toEqual({
      id: true,
      email: true,
      role: true,
      developerId: true,
      isActive: true,
      viewBalance: true,
    });
  });
  it('validates company data and requires CSRF headers', async () => {
    const post = () =>
      request(app.getHttpServer())
        .post('/owner/developers')
        .set('Cookie', `binora_session=${token}`)
        .set('Origin', 'http://localhost:3000')
        .set('X-Binora-Request', '1');
    await request(app.getHttpServer())
      .post('/owner/developers')
      .set('Cookie', `binora_session=${token}`)
      .send({})
      .expect(403);
    for (const data of [
      { name: ' ', publicationStatus: 'DRAFT' },
      { name: 'Company', publicationStatus: 'INVALID' },
      { name: 'Company', publicationStatus: 'DRAFT', id },
    ])
      await post().send(data).expect(400);
    expect(db.developer.create).not.toHaveBeenCalled();
    db.developer.create.mockResolvedValue({
      id,
      name: 'Company',
      publicationStatus: 'DRAFT',
    });
    await post()
      .send({ name: ' Company ', publicationStatus: 'DRAFT' })
      .expect(201);
    expect(db.developer.create.mock.calls[0][0].data.name).toBe('Company');
  });
  it('creates and edits a project in the selected company', async () => {
    const data = {
      name: 'ЖК',
      city: 'Душанбе',
      address: 'Адрес 1',
      description: 'Описание',
      publicationStatus: 'DRAFT',
    };
    const record = { ...data, id, developerId: id };
    db.project.create.mockResolvedValue(record);
    db.project.findFirst.mockResolvedValue({ id });
    db.project.update.mockResolvedValue({ ...record, name: 'Новое название' });
    const send = (method: 'post' | 'put', path: string, body: Record<string, unknown>) =>
      request(app.getHttpServer())
        [method](path)
        .set('Cookie', `binora_session=${token}`)
        .set('Origin', 'http://localhost:3000')
        .set('X-Binora-Request', '1')
        .send(body);
    await send('post', `/owner/developers/${id}/projects`, data)
      .expect(201)
      .expect(record);
    expect(db.project.create.mock.calls[0][0].data).toEqual({
      ...data,
      developerId: id,
    });
    await send('put', `/owner/developers/${id}/projects/${id}`, {
      ...data,
      name: 'Новое название',
    }).expect(200);
    expect(db.project.update.mock.calls[0][0].data.name).toBe('Новое название');
    await send('post', `/owner/developers/${id}/projects`, {
      ...data,
      developerId: id,
    }).expect(400);
    await send('post', `/owner/developers/${id}/projects`, {
      ...data,
      publicationStatus: ['DRAFT'],
    }).expect(400);
  });
  it('cannot update a project under another developer', async () => {
    db.project.findFirst.mockResolvedValue(null);
    await request(app.getHttpServer())
      .put(`/owner/developers/${id}/projects/${id}`)
      .set('Cookie', `binora_session=${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send({
        name: 'Project',
        city: 'City',
        address: 'Address',
        description: '',
        publicationStatus: 'DRAFT',
      })
      .expect(404);
    expect(db.project.update).not.toHaveBeenCalled();
  });
});
