import { ApiProperty } from '@nestjs/swagger';

class PublicBuildingDto {
  @ApiProperty({ type: String, example: 'Корпус 1' })
  name!: string;
  @ApiProperty({ type: Number, example: 12, minimum: 1 })
  floorsCount!: number;
}

class PublicProjectDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
  })
  id!: string;
  @ApiProperty({ type: String, example: 'Демонстрационный ЖК' })
  name!: string;
  @ApiProperty({ type: String, example: 'Душанбе' })
  city!: string;
  @ApiProperty({
    type: String,
    example: 'Демонстрационные данные, не реальный адрес',
  })
  address!: string;
}

class PublicDeveloperDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    example: '11111111-1111-4111-8111-111111111111',
  })
  id!: string;
  @ApiProperty({ type: String, example: 'Демо-застройщик Binora' })
  name!: string;
}

export class PublicApartmentDto {
  @ApiProperty() description!: string;
  @ApiProperty({ type: [String] }) photos!: string[];
  @ApiProperty({
    type: String,
    format: 'uuid',
    example: '66666666-6666-4666-8666-666666666666',
  })
  id!: string;
  @ApiProperty({ type: String, example: '24' })
  number!: string;
  @ApiProperty({ type: Number, example: 2, minimum: 0 })
  rooms!: number;
  @ApiProperty({
    type: String,
    example: '64.00',
    pattern: '^\\d+\\.\\d{2}$',
    description: 'Площадь в м². Decimal передаётся строкой.',
  })
  area!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    pattern: '^\\d+\\.\\d{2}$',
    description: 'Цена строкой либо null. Задаётся вместе с валютой.',
  })
  price!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    pattern: '^[A-Z]{3}$',
    description: 'Трёхбуквенный код валюты либо null.',
  })
  currency!: string | null;
  @ApiProperty({
    type: String,
    enum: ['AVAILABLE', 'RESERVED', 'SOLD'],
    example: 'AVAILABLE',
    description: 'Статус продажи; не является разрешением на 3D.',
  })
  status!: 'AVAILABLE' | 'RESERVED' | 'SOLD';
  @ApiProperty({ type: Number, example: 5, minimum: 1 })
  floor!: number;
  @ApiProperty({ type: PublicBuildingDto })
  building!: PublicBuildingDto;
  @ApiProperty({ type: PublicProjectDto })
  project!: PublicProjectDto;
  @ApiProperty({ type: PublicDeveloperDto })
  developer!: PublicDeveloperDto;
  @ApiProperty({
    type: String,
    nullable: true,
    example: '/demo/floor-plan.svg',
    description: 'Публичный 2D-чертёж либо null.',
  })
  drawingUrl!: string | null;
  @ApiProperty({
    type: Boolean,
    example: false,
    description:
      'Есть подготовленные 3D-данные. Геометрия и разрешение здесь не выдаются.',
  })
  has3d!: boolean;
}
