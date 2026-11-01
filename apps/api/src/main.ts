import type { NestExpressApplication } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { setupSwagger } from './openapi/setup-swagger.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { abortOnError: false });
  app.useBodyParser('json', { limit: '2mb' });
  setupSwagger(app);
  app.enableShutdownHooks();
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  await app.listen(process.env.PORT ?? 4000, process.env.HOST ?? '127.0.0.1');
}
bootstrap().catch(() => {
  console.error(
    'API startup failed. Check server configuration and database availability.',
  );
  process.exitCode = 1;
});

