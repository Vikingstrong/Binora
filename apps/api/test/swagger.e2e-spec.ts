import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  setupSwagger,
  isSwaggerEnabled,
  type SwaggerSettings,
} from '../src/openapi/setup-swagger.js';

async function createApp(settings: SwaggerSettings) {
  const findFirst = vi.fn();
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({ apartment: { findFirst } })
    .compile();
  const app = module.createNestApplication();
  setupSwagger(app, settings);
  await app.init();
  return { app, findFirst };
}

describe('Swagger public contract', () => {
  let app: INestApplication;
  let findFirst: ReturnType<typeof vi.fn>;
  beforeAll(async () => {
    ({ app, findFirst } = await createApp({ nodeEnv: 'development' }));
  });
  afterAll(async () => {
    await app.close();
  });

  it('serves the UI locally', async () => {
    await request(app.getHttpServer())
      .get('/docs/')
      .expect(200)
      .expect(/swagger-ui/);
  });

  it('redirects browser navigation on the API port to the web Swagger origin', async () => {
    for (const path of ['/docs', '/docs/']) {
      const response = await request(app.getHttpServer())
        .get(path)
        .set('Accept', 'text/html')
        .expect(307);
      expect(response.headers.location).toBe('http://localhost:3000/docs');
      expect(response.headers['cache-control']).toBe('no-store');
    }
    await request(app.getHttpServer())
      .get('/docs/openapi.json')
      .set('Accept', 'text/html')
      .expect(200);
  });

  it('documents the UUID, decimal strings, nullable fields and safe errors', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/docs/openapi.json')
      .expect(200);
    const operation = body.paths['/apartments/{id}'].get;
    expect(operation.parameters[0].schema.format).toBe('uuid');
    expect(Object.keys(operation.responses)).toEqual([
      '200',
      '400',
      '404',
      '500',
    ]);
    const profile = body.paths['/media/developers/{id}/profile'].put;
    expect(profile.requestBody.content['multipart/form-data']).toBeDefined();
    expect(
      body.components.schemas.PublicDeveloperDto.properties.description.type,
    ).toBe('string');
    expect(
      body.components.schemas.DeveloperSummaryDto.properties.logo.nullable,
    ).toBe(true);
    expect(body.components.schemas.ProjectInputDto.required).toContain(
      'description',
    );
    expect(body.components.schemas.DeveloperInputDto.required).not.toContain(
      'description',
    );
    const project = body.components.schemas.PublicProjectDto;
    expect(project.properties.constructionStatus.enum).toEqual([
      'UNDER_CONSTRUCTION',
      'COMPLETED',
    ]);
    expect(project.properties.completionYear).toMatchObject({
      nullable: true,
      minimum: 1900,
      maximum: 2200,
    });
    expect(
      body.paths['/admin/projects/{projectId}/construction'].put,
    ).toBeDefined();
    const schema = body.components.schemas.PublicApartmentDto;
    expect(schema.properties.area.type).toBe('string');
    expect(schema.properties.price).toMatchObject({
      type: 'string',
      nullable: true,
    });
    expect(schema.properties.currency.nullable).toBe(true);
    expect(schema.properties.has3d.type).toBe('boolean');
    expect(schema.required).toContain('price');
    expect(
      operation.responses['404'].content['application/json'].example.error.code,
    ).toBe('NOT_FOUND');
    expect(body.paths['/'].get.responses['200'].content).toHaveProperty(
      'text/plain',
    );
    expect(body.servers.map((server: { url: string }) => server.url)).toEqual([
      '/api',
      '/',
    ]);
    expect(JSON.stringify(body)).not.toMatch(
      /geometryVersion|DATABASE_URL|passwordHash/,
    );
    expect(JSON.stringify(schema)).not.toMatch(/"geometry"|editorCalibration|editorRevision/);
    expect(body.paths['/admin/buildings/{buildingId}/plans/{planId}/editor'].get.security).toBeDefined();
    expect(body.paths['/admin/buildings/{buildingId}/plans/{planId}/editor'].put.security).toBeDefined();
    expect(JSON.stringify(schema)).not.toContain('publicationStatus');
    expect(
      body.components.schemas.DeveloperDto.properties.publicationStatus.enum,
    ).toEqual(['DRAFT', 'PUBLISHED']);
    expect(body.paths['/owner/users'].get.security).toBeDefined();
    expect(body.paths['/admin/company'].put.security).toBeDefined();
    expect(
      body.components.schemas.BuildingInputDto.properties.floorsCount.minimum,
    ).toBe(1);
    expect(body.paths['/admin/projects'].post).toBeUndefined();
    expect(
      body.paths['/media/developers/{id}/logo'].post.requestBody.content,
    ).toHaveProperty('multipart/form-data');
    expect(
      body.paths['/media/developers/{id}/logo'].put.requestBody.content,
    ).toHaveProperty('multipart/form-data');
    expect(
      body.components.schemas.PublicDeveloperDto.properties.logo.nullable,
    ).toBe(true);
    expect(JSON.stringify(body.components.schemas.LogoDto)).not.toMatch(
      /storageKey|developerId|byteSize/,
    );
    expect(body.paths['/auth/account'].delete.requestBody).toBeDefined();
    expect(body.paths['/auth/owner/transfer'].post.security).toBeDefined();
    expect(
      body.components.schemas.CredentialsDto.properties.password.minLength,
    ).toBe(9);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('disables external validation and authorization persistence', async () => {
    const response = await request(app.getHttpServer())
      .get('/docs/swagger-ui-init.js')
      .expect(200);
    expect(response.text).toMatch(/"validatorUrl":\s*null/);
    expect(response.text).toMatch(/"persistAuthorization":\s*false/);
    expect(response.text).toContain('X-Binora-Request');
  });
});

describe('Swagger exposure controls', () => {
  it.each([
    { nodeEnv: 'production' },
    { nodeEnv: 'development', enabled: 'false' },
  ])('does not register UI or JSON when disabled: %o', async (settings) => {
    const { app } = await createApp(settings);
    try {
      for (const path of [
        '/docs',
        '/docs/',
        '/docs/openapi.json',
        '/docs-json',
        '/docs-yaml',
      ]) {
        await request(app.getHttpServer()).get(path).expect(404);
      }
    } finally {
      await app.close();
    }
  });

  it('requires a valid explicit override', () => {
    expect(isSwaggerEnabled({ nodeEnv: 'production', enabled: 'true' })).toBe(
      true,
    );
    expect(() => isSwaggerEnabled({ enabled: 'yes' })).toThrow(
      'SWAGGER_ENABLED must be true or false',
    );
  });
});

