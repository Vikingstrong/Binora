import { ApiProperty } from '@nestjs/swagger';
import { BadRequestException } from '@nestjs/common';
export class BuildingInputDto {
  @ApiProperty({ maxLength: 120 }) name!: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  floorsCount!: number;
}
export class BuildingDto extends BuildingInputDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) projectId!: string;
}
export function buildingInput(value: unknown): BuildingInputDto {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException();
  const data = value as Record<string, unknown>;
  if (
    Object.keys(data).length !== 2 ||
    typeof data.name !== 'string' ||
    !data.name.trim() ||
    data.name.trim().length > 120 ||
    typeof data.floorsCount !== 'number' ||
    !Number.isInteger(data.floorsCount) ||
    data.floorsCount < 1 ||
    data.floorsCount > 2147483647
  )
    throw new BadRequestException();
  return { name: data.name.trim(), floorsCount: data.floorsCount };
}
