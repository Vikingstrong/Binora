import { Test } from '@nestjs/testing';
import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AuthSettings } from '../src/auth/auth.settings.js';
import { AdminService } from '../src/admin/admin.service.js';
import { PublicErrorFilter } from '../src/common/public-error.filter.js';
const id = '11111111-1111-4111-8111-111111111111',
  token = 't'.repeat(43),
  path = `/admin/projects/${id}/environment`;
describe('Project environment HTTP boundaries', () => {
  let app: INestApplication,
    role = 'ADMIN';
  const service = { environment: vi.fn() };
  beforeEach(async () => {
    vi.resetAllMocks();
    role = 'ADMIN';
    service.environment.mockResolvedValue({
      revision: 1,
      environment: {},
      buildings: [],
    });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(AdminService)
      .useValue(service)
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
          return { id, role, developerId: id };
        },
      })
      .compile();
    app = module.createNestApplication();
    app.useGlobalFilters(new PublicErrorFilter());
    await app.init();
  });
  afterEach(async () => {
    await app.close();
  });
  it('requires a session and Admin/Owner; reads are no-store', async () => {
    await request(app.getHttpServer()).get(path).expect(401);
    role = 'MEMBER';
    await request(app.getHttpServer())
      .get(path)
      .set('Cookie', `binora_session=${token}`)
      .expect(403);
    expect(service.environment).not.toHaveBeenCalled();
    for (const allowed of ['ADMIN', 'OWNER']) {
      role = allowed;
      await request(app.getHttpServer())
        .get(path)
        .set('Cookie', `binora_session=${token}`)
        .expect('Cache-Control', 'no-store')
        .expect(200);
    }
  });
  it('guards mutation origin and IDs before preview/apply', async () => {
    await request(app.getHttpServer())
      .post(`${path}/preview`)
      .set('Cookie', `binora_session=${token}`)
      .send({ seed: 1, buildings: [] })
      .expect(403);
    expect(service.environment).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .post(`${path}/preview`)
      .set('Cookie', `binora_session=${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send({ seed: 1, buildings: [] })
      .expect(201);
    expect(service.environment).toHaveBeenLastCalledWith(
      id,
      id,
      { seed: 1, buildings: [] },
      true,
    );
    await request(app.getHttpServer())
      .put(path)
      .set('Cookie', `binora_session=${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send({ revision: 1, environment: {} })
      .expect(200);
  });
});
