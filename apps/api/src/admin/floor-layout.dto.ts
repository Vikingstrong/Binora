import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
export class FloorLayoutSnapshotDto {
  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
  })
  buildings!: object[];
  @ApiProperty() enabled!: boolean;
  @ApiProperty({ format: 'uuid' }) floorId!: string;
  @ApiProperty() number!: number;
  @ApiProperty({ minimum: 0 }) revision!: number;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'FloorLayout v1: outline, spaces, apartments, underlay; метры, yaw в градусах',
  })
  layout!: object;
  @ApiPropertyOptional({
    type: 'object',
    nullable: true,
    additionalProperties: true,
    description: 'Приватный URL подложки и размеры изображения в пикселях',
  })
  drawing!: object | null;
  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description:
      'Квартиры текущего этажа и проверенные контуры/окна их планировок',
  })
  apartments!: object[];
}
export class SaveFloorLayoutDto {
  @ApiProperty({ minimum: 0 }) revision!: number;
  @ApiProperty({ type: 'object', additionalProperties: true }) layout!: object;
}
export class CopyFloorLayoutDto {
  @ApiProperty() targetFloor!: number;
  @ApiProperty() sourceRevision!: number;
  @ApiProperty() targetRevision!: number;
  @ApiProperty({
    type: 'array',
    items: {
      type: 'object',
      required: ['source', 'target'],
      properties: {
        source: { type: 'string', format: 'uuid' },
        target: { type: 'string', format: 'uuid' },
      },
    },
  })
  mapping!: { source: string; target: string }[];
}
export class RangeFloorLayoutDto {
  @ApiProperty() revision!: number;
  @ApiProperty({
    type: 'array',
    maxItems: 32,
    items: {
      type: 'object',
      required: ['buildingId', 'from', 'to'],
      properties: {
        buildingId: { type: 'string', format: 'uuid' },
        from: { type: 'integer', minimum: 1 },
        to: { type: 'integer', minimum: 1 },
      },
    },
  })
  targets!: { buildingId: string; from: number; to: number }[];
  @ApiPropertyOptional({
    description: 'Токен предпросмотра; обязателен для применения',
  })
  stamp?: string;
}
export class RangeFloorLayoutResultDto {
  @ApiProperty() stamp!: string;
  @ApiProperty() count!: number;
  @ApiProperty() applied!: boolean;
  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
  })
  floors!: object[];
}
