import { Test } from '@nestjs/testing';
import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AuthSettings } from '../src/auth/auth.settings.js';
const id = '11111111-1111-4111-8111-111111111111';
const company = '22222222-2222-4222-8222-222222222222';
const token = 't'.repeat(43);
describe('Admin company boundary', () => {
  let app: INestApplication;
  let role = 'ADMIN';
  const tx = {
    $executeRaw: vi.fn(),
    user: { findUnique: vi.fn() },
    developer: { findUniqueOrThrow: vi.fn(), update: vi.fn() },
    project: { findMany: vi.fn(), findFirst: vi.fn() },
    building: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    floor: { findFirst: vi.fn() },
  };
  beforeEach(async () => {
    vi.resetAllMocks();
    role = 'ADMIN';
    tx.user.findUnique.mockResolvedValue({
      role: 'ADMIN',
      isActive: true,
      developerId: company,
    });
    tx.project.findMany.mockResolvedValue([]);
    tx.project.findFirst.mockResolvedValue({ id });
    tx.building.findFirst.mockResolvedValue({ id });
    tx.building.findMany.mockResolvedValue([]);
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({
        $transaction: (fn: (client: typeof tx) => unknown) => fn(tx),
      })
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
          return { id, role, developerId: company };
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterEach(async () => {
    await app.close();
  });
  const mutation = (method: 'post' | 'put', path: string, data: object) =>
    request(app.getHttpServer())
      [method](`/admin/${path}`)
      .set('Cookie', `binora_session=${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send(data);
  it('requires Admin and provides no create-project/delete routes', async () => {
    await request(app.getHttpServer()).get('/admin/company').expect(401);
    for (role of ['MEMBER', 'OWNER'])
      await request(app.getHttpServer())
        .get('/admin/projects')
        .set('Cookie', `binora_session=${token}`)
        .expect(403);
    role = 'ADMIN';
    await mutation('post', 'projects', {}).expect(404);
    await request(app.getHttpServer())
      .delete(`/admin/projects/${id}/buildings/${id}`)
      .expect(404);
  });
  it('filters projects using the current database assignment and rechecks revocation', async () => {
    await request(app.getHttpServer())
      .get('/admin/projects')
      .set('Cookie', `binora_session=${token}`)
      .expect(200);
    expect(tx.project.findMany.mock.calls[0][0].where).toEqual({
      developerId: company,
    });
    tx.user.findUnique.mockResolvedValue({
      role: 'MEMBER',
      isActive: true,
      developerId: null,
    });
    await request(app.getHttpServer())
      .get('/admin/projects')
      .set('Cookie', `binora_session=${token}`)
      .expect(403);
    expect(tx.project.findMany).toHaveBeenCalledTimes(1);
  });
  it('rejects foreign projects and injected company IDs', async () => {
    tx.project.findFirst.mockResolvedValue(null);
    await mutation('post', `projects/${id}/buildings`, {
      name: 'A',
      floorsCount: 10,
    }).expect(404);
    expect(tx.project.findFirst.mock.calls[0][0].where).toEqual({
      id,
      developerId: company,
    });
    expect(tx.building.create).not.toHaveBeenCalled();
    await mutation('put', 'company', {
      name: 'Other',
      publicationStatus: 'DRAFT',
      developerId: id,
    }).expect(400);
    expect(tx.developer.update).not.toHaveBeenCalled();
  });
  it('validates floors, CSRF, duplicate names and reductions', async () => {
    const path = `projects/${id}/buildings`;
    await request(app.getHttpServer())
      .post(`/admin/${path}`)
      .set('Cookie', `binora_session=${token}`)
      .send({ name: 'A', floorsCount: 1 })
      .expect(403);
    for (const floorsCount of [0, -1, 1.5, '10'])
      await mutation('post', path, { name: 'A', floorsCount }).expect(400);
    tx.building.create.mockRejectedValue({ code: 'P2002' });
    const duplicate = await mutation('post', path, {
      name: 'A',
      floorsCount: 10,
    }).expect(409);
    expect(duplicate.body.error.code).toBe('BUILDING_NAME_EXISTS');
    tx.floor.findFirst.mockResolvedValue({ id });
    await mutation('put', `${path}/${id}`, {
      name: 'A',
      floorsCount: 2,
    }).expect(400);
    expect(tx.building.update).not.toHaveBeenCalled();
  });
  it('creates a building with server-owned project and company links', async () => {
    tx.building.create.mockResolvedValue({
      id,
      projectId: id,
      name: 'A',
      floorsCount: 10,
    });
    const res = await mutation('post', `projects/${id}/buildings`, {
      name: ' A ',
      floorsCount: 10,
    }).expect(201);
    expect(tx.building.create.mock.calls[0][0].data).toEqual({
      projectId: id,
      developerId: company,
      name: 'A',
      floorsCount: 10,
    });
    expect(res.headers['cache-control']).toBe('no-store');
  });
});
