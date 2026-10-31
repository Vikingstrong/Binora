import {
  Controller,
  Get,
  Header,
  Inject,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { PublicErrorDto } from '../common/public-error.dto.js';
import { PublicApartmentDto } from './public-apartment.dto.js';
import { ApartmentsService } from './apartments.service.js';

@ApiTags('Apartments')
@ApiExtraModels(PublicErrorDto)
@Controller('apartments')
export class ApartmentsController {
  constructor(
    @Inject(ApartmentsService) private readonly apartments: ApartmentsService,
  ) {}

  @Get('project/:projectId')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: [PublicApartmentDto] })
  list(@Param('projectId', ParseUUIDPipe) id: string) {
    return this.apartments.list(id);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Получить опубликованную квартиру',
    description:
      'Квартира, ЖК и компания должны быть опубликованы. Черновики возвращают тот же 404, что и отсутствующий объект. Геометрия и внутренние поля не выдаются.',
  })
  @ApiParam({
    name: 'id',
    type: String,
    format: 'uuid',
    example: '66666666-6666-4666-8666-666666666666',
    description: 'UUID v4 квартиры',
  })
  @ApiOkResponse({
    type: PublicApartmentDto,
    description: 'Публичные сведения о квартире',
    headers: {
      'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Некорректный запрос',
    content: {
      'application/json': {
        schema: { $ref: getSchemaPath(PublicErrorDto) },
        example: {
          error: { code: 'INVALID_REQUEST', message: 'Некорректный запрос' },
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Объект не найден',
    content: {
      'application/json': {
        schema: { $ref: getSchemaPath(PublicErrorDto) },
        example: { error: { code: 'NOT_FOUND', message: 'Объект не найден' } },
      },
    },
  })
  @ApiResponse({
    status: 500,
    description: 'Не удалось выполнить запрос',
    content: {
      'application/json': {
        schema: { $ref: getSchemaPath(PublicErrorDto) },
        example: {
          error: {
            code: 'INTERNAL_ERROR',
            message: 'Не удалось выполнить запрос',
          },
        },
      },
    },
  })
  @Header('Cache-Control', 'no-store')
  findOne(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.apartments.findPublic(id);
  }
}
