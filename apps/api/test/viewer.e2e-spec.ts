import { Test } from '@nestjs/testing';
import { UnauthorizedException, ForbiddenException, ConflictException, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AuthSettings } from '../src/auth/auth.settings.js';
import { ViewerService } from '../src/viewer/viewer.service.js';
const id = '11111111-1111-4111-8111-111111111111', token = 't'.repeat(43);
const path = `/viewer/apartments/${id}`;
describe('Client viewer HTTP boundaries', () => {
  let app: INestApplication;
  const viewer = { status: vi.fn(), unlock: vi.fn(), geometry: vi.fn(), furniture:vi.fn() };
  beforeEach(async () => {
    vi.resetAllMocks(); viewer.status.mockResolvedValue({ apartmentId: id, balance: 3, active: false, available: true, cost: 1, expiresAt: null });
    viewer.unlock.mockResolvedValue({ apartmentId: id, balance: 2, active: true, available: true, cost: 1, expiresAt: '2026-11-09T00:00:00Z' });
    viewer.geometry.mockResolvedValue({ apartmentId: id, expiresAt: '2026-11-09T00:00:00Z', geometry: {} });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue({})
      .overrideProvider(ViewerService).useValue(viewer)
      .overrideProvider(AuthSettings).useValue(new AuthSettings(new ConfigService({ WEB_ORIGIN: 'http://localhost:3000' })))
      .overrideProvider(AuthService).useValue({ authenticate: async (value: string) => { if (value !== token) throw new UnauthorizedException(); return { id, role: 'MEMBER' }; } }).compile();
    app = module.createNestApplication(); await app.init();
  });
  afterEach(async () => { await app.close(); });
  it('requires a session for every endpoint, including geometry', async () => {
    for (const suffix of ['access', 'geometry', 'furniture']) await request(app.getHttpServer()).get(`${path}/${suffix}`).expect(401);
    await request(app.getHttpServer()).post(`${path}/unlock`).send({}).expect(401);
    expect(viewer.unlock).not.toHaveBeenCalled();
  });
  it('GETs have no-store and never invoke unlock', async () => {
    await request(app.getHttpServer()).get(`${path}/access`).set('Cookie', `binora_session=${token}`).expect('Cache-Control','no-store').expect(200);
    await request(app.getHttpServer()).get(`${path}/geometry`).set('Cookie', `binora_session=${token}`).expect('Cache-Control','no-store').expect(200);
    expect(viewer.unlock).not.toHaveBeenCalled(); expect(viewer.geometry).toHaveBeenCalledWith(id,id);
  });
  it('rejects unsafe POSTs and malformed IDs before charging', async () => {
    await request(app.getHttpServer()).post(`${path}/unlock`).set('Cookie', `binora_session=${token}`).send({}).expect(403);
    await request(app.getHttpServer()).post('/viewer/apartments/invalid/unlock').set('Cookie', `binora_session=${token}`).set('Origin','http://localhost:3000').set('X-Binora-Request','1').send({}).expect(400);
    expect(viewer.unlock).not.toHaveBeenCalled();
  });
  it('allows a Member explicit POST and uses its session identity', async () => {
    await request(app.getHttpServer()).post(`${path}/unlock`).set('Cookie', `binora_session=${token}`).set('Origin','http://localhost:3000').set('X-Binora-Request','1').send({}).expect('Cache-Control','no-store').expect(200);
    expect(viewer.unlock).toHaveBeenCalledWith(id,id,{});
  });
  it('provides stable access/balance/geometry error codes', async () => {
    viewer.geometry.mockRejectedValue(new ForbiddenException({ code:'VIEW_ACCESS_REQUIRED' }));
    const result = await request(app.getHttpServer()).get(`${path}/geometry`).set('Cookie', `binora_session=${token}`).expect(403);
    expect(result.body.error.code).toBe('VIEW_ACCESS_REQUIRED');
    viewer.unlock.mockRejectedValue(new ConflictException({ code:'VIEW_GEOMETRY_UNAVAILABLE' }));
    const missing = await request(app.getHttpServer()).post(`${path}/unlock`).set('Cookie', `binora_session=${token}`).set('Origin','http://localhost:3000').set('X-Binora-Request','1').send({}).expect(409);
    expect(missing.body.error.code).toBe('VIEW_GEOMETRY_UNAVAILABLE');
  });
  it('personal furniture uses the session identity, CSRF and no-store, without spending views',async()=>{
    viewer.furniture.mockResolvedValue({revision:0,furniture:[],personal:false});
    await request(app.getHttpServer()).get(`${path}/furniture`).set('Cookie',`binora_session=${token}`).expect('Cache-Control','no-store').expect(200);
    expect(viewer.furniture).toHaveBeenCalledWith(id,id);
    await request(app.getHttpServer()).put(`${path}/furniture`).set('Cookie',`binora_session=${token}`).send({}).expect(403);
    const body={revision:0,sourcePlanId:id,sourceRevision:1,furniture:[]};
    await request(app.getHttpServer()).put(`${path}/furniture`).set('Cookie',`binora_session=${token}`).set('Origin','http://localhost:3000').set('X-Binora-Request','1').send(body).expect(200);
    expect(viewer.furniture).toHaveBeenLastCalledWith(id,id,body);expect(viewer.unlock).not.toHaveBeenCalled();
  });

});
