import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

@Catch()
export class PublicErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(PublicErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const status =
      exception instanceof HttpException ? exception.getStatus() : 500;
    const messages: Record<number, [string, string]> = {
      400: ['INVALID_REQUEST', 'Некорректный запрос'],
      404: ['NOT_FOUND', 'Объект не найден'],
      503: ['UNAVAILABLE', 'Сервис временно недоступен'],
    };
    if (status >= 500)
      this.logger.error('API request failed; internal details were withheld');
    const [code, message] = messages[status] ?? [
      'INTERNAL_ERROR',
      'Не удалось выполнить запрос',
    ];
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .setHeader('Cache-Control', 'no-store')
      .json({ error: { code, message } });
  }
}
