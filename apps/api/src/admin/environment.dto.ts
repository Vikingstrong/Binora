import { ApiProperty } from '@nestjs/swagger';
export class EnvironmentDto {
  @ApiProperty({ minimum: 1 }) revision!: number;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Версионированный JSON общего окружения ЖК: seed, корпуса и объекты. Без моделей БД и URL ресурсов.',
  })
  environment!: object;
  @ApiProperty({
    type: 'array',
    items: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        floorsCount: { type: 'integer' },
      },
    },
  })
  buildings!: object[];
}
export class EnvironmentPreviewInputDto {
  @ApiProperty({ minimum: 0, maximum: 4294967295 }) seed!: number;
  @ApiProperty({
    type: 'array',
    items: { type: 'object' },
    maxItems: 32,
    description:
      'Корпуса текущего ЖК: id, x/z (м), yaw (°), width/length (м), floorHeight, groundHeight',
  })
  buildings!: object[];
}
export class EnvironmentSaveInputDto {
  @ApiProperty({ minimum: 1 }) revision!: number;
  @ApiProperty({ type: 'object', additionalProperties: true })
  environment!: object;
}
