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
    if (
      status === 409 &&
      exception instanceof HttpException &&
      typeof exception.getResponse() === 'object' &&
      (exception.getResponse() as { code?: string }).code ===
        'BUILDING_NAME_EXISTS'
    ) {
      code = 'BUILDING_NAME_EXISTS';
      message = 'Корпус с таким названием уже существует в этом ЖК';
    }
    if (
      status === 409 &&
      exception instanceof HttpException &&
      typeof exception.getResponse() === 'object'
    ) {
      const photoMessages: Record<string, string> = {
        FLOOR_LAYOUT_CONFLICT: 'Схема этажа изменена. Загрузите актуальную версию; локальные изменения сохранены в редакторе.',
        ENVIRONMENT_CONFLICT:
          'Двор изменён в другой вкладке. Загрузите сохранённую версию; локальные настройки не применены.',
        VIEW_GEOMETRY_UNAVAILABLE: 'Для квартиры пока нет доступной геометрии.',
        EDITOR_REVISION_CONFLICT:
          'Планировка изменена в другом окне. Сохраните свою копию и заново загрузите проект.',
        NO_MESSAGE_ADMIN:
          'У компании пока нет администратора для переписки. Попробуйте позвонить или написать в WhatsApp.',
        CHAT_ASSIGNED: 'Переписку уже взял другой администратор.',
        MESSAGE_KEY_CONFLICT:
          'Сообщение с этим ключом уже отправлено. Обновите переписку.',
        APARTMENT_NUMBER_EXISTS:
          'Номер квартиры уже занят в корпусе. Измените номер или начало нумерации.',
        PUBLICATION_INCOMPLETE:
          'Для публикации добавьте фотографию и заполните обязательные поля. Для ЖК также требуются описание и состояние строительства.',
        LOGO_EXISTS: 'Логотип уже существует. Выберите замену логотипа.',
        PHOTO_LIMIT: 'Достигнут лимит фотографий: 10 для компании, 20 для ЖК.',
        LAST_PUBLISHED_PHOTO:
          'Сначала снимите объект с публикации, чтобы удалить последнюю фотографию.',
      };
      const photoCode = (exception.getResponse() as { code?: string }).code;
      if (photoCode && photoMessages[photoCode]) {
        code = photoCode;
        message = photoMessages[photoCode];
      }
    }
    if (
      status === 403 &&
      exception instanceof HttpException &&
      typeof exception.getResponse() === 'object'
    ) {
      const viewerCode = (exception.getResponse() as { code?: string }).code;
      if (viewerCode === 'VIEW_BALANCE_EMPTY') {
        code = viewerCode;
        message = 'Недостаточно 3D-просмотров';
      }
      if (viewerCode === 'VIEW_ACCESS_REQUIRED') {
        code = viewerCode;
        message = 'Сначала разблокируйте 3D-просмотр квартиры';
      }
    }
    if (
      status === 429 &&
      exception instanceof HttpException &&
      (exception.getResponse() as { code?: string }).code ===
        'MESSAGE_RATE_LIMIT'
    ) {
      code = 'MESSAGE_RATE_LIMIT';
      message =
        'Слишком много сообщений или новых обращений. Попробуйте позже.';
    }
    if (
      status === 400 &&
      exception instanceof HttpException &&
      typeof exception.getResponse() === 'object' &&
      ['INVALID_ENVIRONMENT', 'INVALID_FLOOR_LAYOUT'].includes((exception.getResponse() as {code?:string}).code ?? '')
    ) {
      code = (exception.getResponse() as {code:string}).code;
      message = (exception.getResponse() as { message: string }).message;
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
