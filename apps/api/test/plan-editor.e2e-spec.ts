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
const payload = {
  revision: 0,
  geometry: {
    version: 1,
    units: 'm',
    defaults: { height: 2.8, thickness: 0.2 },
    points: [],
    walls: [],
  },
  calibration: null,
};
describe('FloorPlan editor HTTP', () => {
  let app: INestApplication;
  let role: string;
  const editor = vi.fn();
  const managePlan = vi.fn().mockResolvedValue({ id });
  beforeEach(async () => {
    role = 'ADMIN';
    editor.mockReset();
    editor.mockResolvedValue({
      id,
      revision: 1,
      geometry: payload.geometry,
      calibration: null,
      drawingUrl: null,
      name: 'Plan',
    });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(InventoryService)
      .useValue({ editor, managePlan, plans: async () => [] })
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
  it('denies guests and members', async () => {
    await request(app.getHttpServer()).get(path).expect(401);
    role = 'MEMBER';
    await request(app.getHttpServer())
      .get(path)
      .set('Cookie', `binora_session=${token}`)
      .expect(403);
    expect(editor).not.toHaveBeenCalled();
  });
  it('permits Admin reads, no-store and Owner writes', async () => {
    await request(app.getHttpServer())
      .get(path)
      .set('Cookie', `binora_session=${token}`)
      .expect('Cache-Control', 'no-store')
      .expect(200);
    role = 'OWNER';
    await request(app.getHttpServer())
      .put(path)
      .set('Cookie', `binora_session=${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send(payload)
      .expect(200);
    expect(editor).toHaveBeenLastCalledWith(id, id, id, payload);
  });
  it('accepts catalogue materials and rejects invalid ids and scales before persistence', async () => {
    const send = (materials: object) => request(app.getHttpServer()).put(path)
      .set('Cookie', `binora_session=${token}`).set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1').send({ ...payload, geometry: { ...payload.geometry, materials } });
    const materials = { floor: { id: 'oak', width: 0.2, height: 1.2, rotation: 90 } };
    await send(materials).expect(200);
    expect(editor).toHaveBeenLastCalledWith(id, id, id, expect.objectContaining({ geometry: { ...payload.geometry, materials } }));
    editor.mockClear();
    await send({ floor: { id: 'unknown' } }).expect(400);
    await send({ floor: { id: 'oak', width: 0 } }).expect(400);
    await send({ floor: { id: 'oak', url: 'https://example.com/texture' } }).expect(400);
    expect(editor).not.toHaveBeenCalled();
  });
  it('accepts rooms and rejects overlaps or unknown fields before persistence', async () => {
    const floor = { outline: [{x:0,z:0},{x:6,z:0},{x:6,z:5},{x:0,z:5}] };
    const room = { id: 'r', name: 'Спальня', type: 'bedroom', referenceArea: 15, outline: [{x:.1,z:.1},{x:2.9,z:.1},{x:2.9,z:4.9},{x:.1,z:4.9}], material: { id: 'oak' } };
    const send = (rooms: object[]) => request(app.getHttpServer()).put(path)
      .set('Cookie', `binora_session=${token}`).set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1').send({ ...payload, geometry: { ...payload.geometry, floor, rooms } });
    await send([room]).expect(200);
    expect(editor).toHaveBeenLastCalledWith(id,id,id,expect.objectContaining({ geometry: { ...payload.geometry, floor, rooms: [room] } }));
    editor.mockClear();
    await send([room,{...room,id:'overlap'}]).expect(400);
    await send([{...room,area:100}]).expect(400);
    for (const referenceArea of [0, -1, '12', null]) await send([{...room,referenceArea}]).expect(400);
    await send([{...room,material:{id:'external'}}]).expect(400);
    expect(editor).not.toHaveBeenCalled();
  });
  it('validates payload and CSRF before reaching persistence', async () => {
    await request(app.getHttpServer())
      .put(path)
      .set('Cookie', `binora_session=${token}`)
      .send(payload)
      .expect(403);
    await request(app.getHttpServer())
      .put(path)
      .set('Cookie', `binora_session=${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send({ ...payload, revision: -1 })
      .expect(400);
    expect(editor).not.toHaveBeenCalled();
  });
  it('guards library replacement and deletion; accepts multipart metadata', async () => {
    const library = path.replace('/editor', '');
    await request(app.getHttpServer())
      .delete(library)
      .send({ revision: 0 })
      .expect(401);
    await request(app.getHttpServer())
      .delete(library)
      .set('Cookie', `binora_session=${token}`)
      .send({ revision: 0 })
      .expect(403);
    await request(app.getHttpServer())
      .put(library)
      .set('Cookie', `binora_session=${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .field('name', 'Copy')
      .field('revision', '0')
      .field('mode', 'copy')
      .field('geometryAction', 'keep')
      .expect(200);
    expect(managePlan).toHaveBeenLastCalledWith(
      id,
      id,
      id,
      expect.objectContaining({ name: 'Copy', mode: 'copy', revision: '0' }),
      undefined,
    );
    await request(app.getHttpServer())
      .delete(library)
      .set('Cookie', `binora_session=${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('X-Binora-Request', '1')
      .send({ revision: 0 })
      .expect(200);
    expect(managePlan).toHaveBeenLastCalledWith(id, id, id, {
      revision: 0,
      mode: 'delete',
    });
  });
});
