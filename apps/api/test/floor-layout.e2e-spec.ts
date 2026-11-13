import { Test } from '@nestjs/testing';
import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AuthSettings } from '../src/auth/auth.settings.js';
import { ImageProcessor } from '../src/media/image-processor.js';
import { LocalPhotoStorage } from '../src/media/local-photo-storage.js';
import { FloorLayoutService } from '../src/admin/floor-layout.service.js';
import { PublicErrorFilter } from '../src/common/public-error.filter.js';
const id = '11111111-1111-4111-8111-111111111111',
  token = 't'.repeat(43),
  path = `/admin/buildings/${id}/floors/1/layout`;
describe('Floor layout HTTP boundaries', () => {
  let app: INestApplication,
    role = 'ADMIN';
  const service = {
    get: vi.fn(),
    save: vi.fn(),
    copy: vi.fn(),
    range: vi.fn(),
    image: vi.fn(),
  };
  beforeEach(async () => {
    vi.resetAllMocks();
    role = 'ADMIN';
    service.get.mockResolvedValue({
      revision: 1,
      environment: {},
      buildings: [],
    });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ImageProcessor)
      .useValue({
        process: vi.fn().mockResolvedValue({
          data: Buffer.from('webp'),
          width: 200,
          height: 200,
        }),
      })
      .overrideProvider(LocalPhotoStorage)
      .useValue({ put: vi.fn(), remove: vi.fn() })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(FloorLayoutService)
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
    expect(service.save).not.toHaveBeenCalled();
    for (const allowed of ['ADMIN', 'OWNER']) {
      role = allowed;
      await request(app.getHttpServer())
        .get(path)
        .set('Cookie', `binora_session=${token}`)
        .expect('Cache-Control', 'no-store')
        .expect(200);
    }
  });
  it('guards mutation origin, dispatches save/copy and validates route IDs', async () => {
    const api = request(app.getHttpServer());
    await api
      .put(path)
      .set('Cookie', `binora_session=${token}`)
      .send({ revision: 0, layout: {} })
      .expect(403);
    expect(service.save).not.toHaveBeenCalled();
    await api
      .put(path)
      .set('Cookie', `binora_session=${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send({ revision: 0, layout: {} })
      .expect(200);
    expect(service.save).toHaveBeenCalledWith(id, id, 1, {
      revision: 0,
      layout: {},
    });
    await api
      .post(`${path}/copy`)
      .set('Cookie', `binora_session=${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send({ targetFloor: 5 })
      .expect(201);
    expect(service.copy).toHaveBeenCalledWith(id, id, 1, { targetFloor: 5 });
    await api
      .get(path.replace(id, 'invalid'))
      .set('Cookie', `binora_session=${token}`)
      .expect(400);
  });
  it('permits only guarded multipart drawing uploads and rechecks the saved revision', async () => {
    const api = request(app.getHttpServer());
    await api
      .post(`${path}/drawing`)
      .set('Cookie', `binora_session=${token}`)
      .field('revision', '2')
      .attach('file', Buffer.from('image'), 'drawing.png')
      .expect(403);
    await api
      .post(`${path}/drawing`)
      .set('Cookie', `binora_session=${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send({ revision: 2 })
      .expect(403);
    await api
      .post(`${path}/drawing`)
      .set('Cookie', `binora_session=${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .field('revision', '2')
      .attach('file', Buffer.from('image'), 'drawing.png')
      .expect(201);
    expect(service.image).toHaveBeenCalledWith(
      id,
      id,
      1,
      2,
      expect.stringMatching(/\.webp$/),
      200,
      200,
    );
  });
  it('guards range preview/apply and dispatches the explicit apply flag', async () => {
    const api = request(app.getHttpServer());
    await api
      .post(`${path}/range-apply`)
      .set('Cookie', `binora_session=${token}`)
      .send({})
      .expect(403);
    for (const [suffix, apply] of [
      ['range-preview', false],
      ['range-apply', true],
    ] as const) {
      await api
        .post(`${path}/${suffix}`)
        .set('Cookie', `binora_session=${token}`)
        .set('Origin', 'http://localhost:3000')
        .set('X-Binora-Request', '1')
        .send({ revision: 1, targets: [] })
        .expect(201);
      expect(service.range).toHaveBeenLastCalledWith(
        ...(apply
          ? [id, id, 1, { revision: 1, targets: [] }, true]
          : [id, id, 1, { revision: 1, targets: [] }]),
      );
    }
  });
});
