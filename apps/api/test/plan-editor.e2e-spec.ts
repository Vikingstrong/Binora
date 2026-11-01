import { Test } from '@nestjs/testing';
import { UnauthorizedException, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AuthSettings } from '../src/auth/auth.settings.js';
import { InventoryService } from '../src/admin/inventory.service.js';
const id = '11111111-1111-4111-8111-111111111111';
const token = 't'.repeat(43);
const path = `/admin/buildings/${id}/plans/${id}/editor`;
const payload = { revision: 0, geometry: { version: 1, units: 'm', defaults: { height: 2.8, thickness: 0.2 }, points: [], walls: [] }, calibration: null };
describe('FloorPlan editor HTTP', () => {
  let app: INestApplication;
  let role: string;
  const editor = vi.fn();
  beforeEach(async () => {
    role = 'ADMIN'; editor.mockReset(); editor.mockResolvedValue({ id, revision: 1, geometry: payload.geometry, calibration: null, drawingUrl: null, name: 'Plan' });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue({})
      .overrideProvider(InventoryService).useValue({ editor })
      .overrideProvider(AuthSettings).useValue(new AuthSettings(new ConfigService({ WEB_ORIGIN: 'http://localhost:3000' })))
      .overrideProvider(AuthService).useValue({ authenticate: async (value: string) => { if (value !== token) throw new UnauthorizedException(); return { id, role }; } }).compile();
    app = module.createNestApplication(); await app.init();
  });
  afterEach(async () => { await app.close(); });
  it('denies guests and members', async () => {
    await request(app.getHttpServer()).get(path).expect(401);
    role = 'MEMBER'; await request(app.getHttpServer()).get(path).set('Cookie', `binora_session=${token}`).expect(403);
    expect(editor).not.toHaveBeenCalled();
  });
  it('permits Admin reads, no-store and Owner writes', async () => {
    await request(app.getHttpServer()).get(path).set('Cookie', `binora_session=${token}`).expect('Cache-Control', 'no-store').expect(200);
    role = 'OWNER';
    await request(app.getHttpServer()).put(path).set('Cookie', `binora_session=${token}`).set('Origin', 'http://localhost:3000').set('X-Binora-Request', '1').send(payload).expect(200);
    expect(editor).toHaveBeenLastCalledWith(id, id, id, payload);
  });
  it('validates payload and CSRF before reaching persistence', async () => {
    await request(app.getHttpServer()).put(path).set('Cookie', `binora_session=${token}`).send(payload).expect(403);
    await request(app.getHttpServer()).put(path).set('Cookie', `binora_session=${token}`).set('Origin', 'http://localhost:3000').set('X-Binora-Request', '1').send({ ...payload, revision: -1 }).expect(400);
    expect(editor).not.toHaveBeenCalled();
  });
});
