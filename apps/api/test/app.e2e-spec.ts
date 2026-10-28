import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  apartmentId,
  publicApartmentFixture,
} from './public-apartment.fixture.js';

describe('Public apartment HTTP boundary', () => {
  let app: INestApplication;
  const findFirst = vi.fn();

  beforeEach(async () => {
    findFirst.mockReset().mockResolvedValue(publicApartmentFixture());
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({ apartment: { findFirst } })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterEach(async () => {
    await app.close();
  });

  it('returns only public fields with exact decimal strings', async () => {
    const { body, headers } = await request(app.getHttpServer())
      .get(`/apartments/${apartmentId}`)
      .expect(200);
    expect(body.area).toBe('64.00');
    expect(body.price).toBe('120000.50');
    expect(body.has3d).toBe(true);
    expect(body.developer).toEqual({
      id: 'developer-id',
      name: 'Демо-застройщик',
    });
    expect(JSON.stringify(body)).not.toMatch(
      /private-|developerId|geometryVersion|publicationStatus/,
    );
    expect(headers['cache-control']).toBe('no-store');
    const query = findFirst.mock.calls[0][0];
    expect(query.select.floorPlan.select).not.toHaveProperty('geometry');
    expect(query.where.publicationStatus).toBe('PUBLISHED');
    expect(query.where.floor.building.project.developer.publicationStatus).toBe(
      'PUBLISHED',
    );
  });

  it.each(['not-a-uuid', "' OR 1=1 --", '123'])(
    'rejects invalid ID %s before querying',
    async (id) => {
      const { body } = await request(app.getHttpServer())
        .get(`/apartments/${encodeURIComponent(id)}`)
        .expect(400);
      expect(body).toEqual({
        error: { code: 'INVALID_REQUEST', message: 'Некорректный запрос' },
      });
      expect(findFirst).not.toHaveBeenCalled();
    },
  );

  it('does not reveal whether an unpublished apartment exists', async () => {
    findFirst.mockResolvedValue(null);
    await request(app.getHttpServer())
      .get(`/apartments/${apartmentId}`)
      .expect(404)
      .expect({ error: { code: 'NOT_FOUND', message: 'Объект не найден' } });
  });

  it('withholds database error details', async () => {
    findFirst.mockRejectedValue(
      new Error(
        'postgresql://private:password@database/secret SQL query failed',
      ),
    );
    const { body } = await request(app.getHttpServer())
      .get(`/apartments/${apartmentId}`)
      .expect(500);
    expect(body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Не удалось выполнить запрос' },
    });
  });

  it('does not expose unauthenticated write routes', async () => {
    await request(app.getHttpServer())
      .post(`/apartments/${apartmentId}`)
      .send({ price: '1' })
      .expect(404);
    expect(findFirst).not.toHaveBeenCalled();
  });
});
