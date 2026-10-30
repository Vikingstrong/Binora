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
      401: ['UNAUTHENTICATED', 'Неверные данные входа или сессия истекла'],
      403: ['FORBIDDEN', 'Доступ запрещён'],
      409: [
        'ACCOUNT_UNAVAILABLE',
        'Не удалось зарегистрироваться с этими данными. Попробуйте войти.',
      ],
      413: ['INVALID_REQUEST', 'Некорректный запрос'],
      429: [
        'TOO_MANY_ATTEMPTS',
        'Слишком много попыток. Повторите через 15 минут',
      ],
      404: ['NOT_FOUND', 'Объект не найден'],
      503: ['UNAVAILABLE', 'Сервис временно недоступен'],
    };
    if (status >= 500)
      this.logger.error('API request failed; internal details were withheld');
    let [code, message] = messages[status] ?? [
      'INTERNAL_ERROR',
      'Не удалось выполнить запрос',
    ];
    if (
      status === 409 &&
      exception instanceof HttpException &&
      typeof exception.getResponse() === 'object' &&
      (exception.getResponse() as { code?: string }).code ===
        'OWNER_TRANSFER_REQUIRED'
    ) {
      code = 'OWNER_TRANSFER_REQUIRED';
      message = 'Сначала передайте роль владельца другому пользователю';
    }
    if (status === 429)
      host
        .switchToHttp()
        .getResponse<Response>()
        .setHeader('Retry-After', '900');
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .setHeader('Cache-Control', 'no-store')
      .json({ error: { code, message } });
  }
}
