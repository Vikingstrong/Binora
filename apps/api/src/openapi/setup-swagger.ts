import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export type SwaggerSettings = { nodeEnv?: string; enabled?: string };

export function isSwaggerEnabled({ nodeEnv, enabled }: SwaggerSettings) {
  if (enabled !== undefined && enabled !== 'true' && enabled !== 'false') {
    throw new Error('SWAGGER_ENABLED must be true or false');
  }
  return enabled === undefined ? nodeEnv !== 'production' : enabled === 'true';
}

export function setupSwagger(
  app: INestApplication,
  settings?: SwaggerSettings,
) {
  const config = app.get(ConfigService);
  const resolved = settings ?? {
    nodeEnv: config.get<string>('NODE_ENV'),
    enabled: config.get<string>('SWAGGER_ENABLED'),
  };
  if (!isSwaggerEnabled(resolved)) return;

  const options = new DocumentBuilder()
    .setTitle('Binora API')
    .setDescription(
      'Публичный API Binora. Сейчас доступны чтение опубликованной квартиры и стартовый ответ сервиса. Авторизация, запись и доступ к 3D ещё не реализованы.',
    )
    .setVersion('0.1.0')
    .addServer('/')
    .build();
  const document = SwaggerModule.createDocument(app, options);
  SwaggerModule.setup('docs', app, document, {
    jsonDocumentUrl: 'docs/openapi.json',
    raw: ['json'],
    customSiteTitle: 'Binora API — Swagger',
    swaggerOptions: {
      persistAuthorization: false,
      validatorUrl: null,
      supportedSubmitMethods: ['get'],
    },
  });
  return document;
}
