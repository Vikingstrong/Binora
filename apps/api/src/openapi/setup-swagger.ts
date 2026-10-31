import type { Request, Response, NextFunction } from 'express';
import { AuthSettings } from '../auth/auth.settings.js';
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
      'Публичный API Binora. Сейчас доступны чтение опубликованной квартиры и стартовый ответ сервиса. Доступны регистрация, серверные сессии, назначение Admin и кабинет Owner: компании, ЖК и список пользователей. Admin редактирует свою компанию и управляет корпусами её ЖК. Управление этажами/квартирами и доступ к 3D ещё не реализованы.',
    )
    .setVersion('0.1.0')
    .addCookieAuth(
      'binora_session',
      {
        type: 'apiKey',
        in: 'cookie',
        description:
          'HttpOnly session cookie; production: __Host-binora_session. Для POST/PUT/DELETE обязательны разрешённый Origin и X-Binora-Request: 1.',
      },
      'session',
    )
    .addServer('/api', 'Через сайт: откройте /docs на web и войдите в аккаунт')
    .addServer('/', 'Прямой API: публичные GET')
    .build();
  const document = SwaggerModule.createDocument(app, options);
  // Browser navigation belongs on the web origin, where /api, cookies and
  // CSRF checks agree. Server-side asset/schema requests stay on the API.
  const webDocs = new URL('/docs', app.get(AuthSettings).origin).href;
  app.use(
    '/docs',
    (request: Request, response: Response, next: NextFunction) => {
      if (
        request.method === 'GET' &&
        request.path === '/' &&
        request.headers.accept?.toLowerCase().includes('text/html')
      ) {
        response.setHeader('Cache-Control', 'no-store');
        response.redirect(307, webDocs);
        return;
      }
      next();
    },
  );
  SwaggerModule.setup('docs', app, document, {
    jsonDocumentUrl: 'docs/openapi.json',
    raw: ['json'],
    customSiteTitle: 'Binora API — Swagger',
    swaggerOptions: {
      persistAuthorization: false,
      validatorUrl: null,
      supportedSubmitMethods: ['get', 'post', 'put', 'delete'],
      requestInterceptor: (request: {
        method: string;
        url: string;
        headers: Record<string, string>;
        body?: string;
      }) => {
        if (
          ['POST', 'PUT', 'DELETE', 'PATCH'].includes(
            request.method.toUpperCase(),
          )
        ) {
          request.headers['X-Binora-Request'] = '1';
          const upload =
            ['POST', 'PUT'].includes(request.method.toUpperCase()) &&
            /\/media\/(developers|projects)\//.test(request.url);
          if (!upload) {
            request.headers['Content-Type'] = 'application/json';
            if (request.body === undefined) request.body = '{}';
          }
        }
        return request;
      },
    },
  });
  return document;
}
