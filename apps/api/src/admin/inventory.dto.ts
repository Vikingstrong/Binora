import { BadRequestException } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
export class ApartmentInputDto {
  @ApiProperty({ maxLength: 5000 }) description!: string;
  @ApiProperty() number!: string;
  @ApiProperty({ minimum: 0, maximum: 100 }) rooms!: number;
  @ApiProperty({ example: '64.50' }) area!: string;
  @ApiProperty({ nullable: true, type: String }) price!: string | null;
  @ApiProperty({ nullable: true, type: String, example: 'TJS' }) currency!:
    string | null;
  @ApiProperty({ enum: ['AVAILABLE', 'RESERVED', 'SOLD'] }) status!:
    'AVAILABLE' | 'RESERVED' | 'SOLD';
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED'] }) publicationStatus!:
    'DRAFT' | 'PUBLISHED';
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) floorPlanId!:
    string | null;
}
class ApartmentPhotoIdDto {
  @ApiProperty() id!: string;
}
export class ManagedApartmentDto extends ApartmentInputDto {
  @ApiProperty({ type: [ApartmentPhotoIdDto] }) photos!: ApartmentPhotoIdDto[];
  @ApiProperty() id!: string;
}
export class FloorDto {
  @ApiProperty() id!: string;
  @ApiProperty() number!: number;
  @ApiProperty({ type: [ManagedApartmentDto] })
  apartments!: ManagedApartmentDto[];
}
export class GenerateInputDto {
  @ApiProperty() from!: number;
  @ApiProperty() to!: number;
  @ApiProperty() startNumber!: number;
  @ApiProperty({
    type: [ApartmentInputDto],
    description:
      'Порядок квартир на каждом этаже; номера генерируются последовательно.',
  })
  apartments!: ApartmentInputDto[];
}
export function apartmentInput(value: unknown): Omit<ApartmentInputDto, never> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException();
  const v = value as Record<string, unknown>;
  const money = (x: unknown, digits: number) =>
    typeof x === 'string' &&
    new RegExp(`^\\d{1,${digits}}(\\.\\d{1,2})?$`).test(x);
  if (
    typeof v.description !== 'string' ||
    v.description.length > 5000 ||
    typeof v.number !== 'string' ||
    !v.number.trim() ||
    v.number.trim().length > 30 ||
    !Number.isInteger(v.rooms) ||
    Number(v.rooms) < 0 ||
    Number(v.rooms) > 100 ||
    !money(v.area, 6) ||
    Number(v.area) <= 0 ||
    !(v.price === null || money(v.price, 12)) ||
    (v.price === null
      ? v.currency !== null
      : typeof v.currency !== 'string' || !/^[A-Z]{3}$/.test(v.currency)) ||
    !['AVAILABLE', 'RESERVED', 'SOLD'].includes(String(v.status)) ||
    !['DRAFT', 'PUBLISHED'].includes(String(v.publicationStatus)) ||
    !(
      v.floorPlanId === null ||
      (typeof v.floorPlanId === 'string' &&
        /^[0-9a-f-]{36}$/i.test(v.floorPlanId))
    )
  )
    throw new BadRequestException();
  return {
    description: v.description as string,
    number: v.number.trim(),
    rooms: v.rooms as number,
    area: v.area as string,
    price: v.price as string | null,
    currency: v.currency as string | null,
    status: v.status as ApartmentInputDto['status'],
    publicationStatus:
      v.publicationStatus as ApartmentInputDto['publicationStatus'],
    floorPlanId: v.floorPlanId as string | null,
  };
}
export class PlanDto {
  @ApiProperty() editorRevision!: number;
  @ApiProperty({
    type: 'object',
    properties: { apartments: { type: 'integer' } },
  })
  _count!: { apartments: number };
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) drawingUrl!: string | null;
}
