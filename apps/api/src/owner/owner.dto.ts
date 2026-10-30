import { ApiProperty } from '@nestjs/swagger';
import { BadRequestException } from '@nestjs/common';
export class DeveloperInputDto {
  @ApiProperty({ maxLength: 160 }) name!: string;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED'] }) publicationStatus!:
    'DRAFT' | 'PUBLISHED';
}
export class DeveloperDto extends DeveloperInputDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
}
export class ProjectInputDto extends DeveloperInputDto {
  @ApiProperty({ maxLength: 120 }) city!: string;
  @ApiProperty({ maxLength: 300 }) address!: string;
  @ApiProperty({ maxLength: 5000 }) description!: string;
}
export class ProjectDto extends ProjectInputDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) developerId!: string;
}
export class OwnerUserDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: ['MEMBER', 'ADMIN', 'OWNER'] }) role!: string;
  @ApiProperty({ type: String, nullable: true }) developerId!: string | null;
  @ApiProperty() isActive!: boolean;
  @ApiProperty() viewBalance!: number;
}
export function propertyInput(value: unknown, project: true): ProjectInputDto;
export function propertyInput(
  value: unknown,
  project: false,
): DeveloperInputDto;
export function propertyInput(
  value: unknown,
  project: boolean,
): DeveloperInputDto | ProjectInputDto {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException();
  const data = value as Record<string, unknown>;
  const limits = project
    ? { name: 160, city: 120, address: 300, description: 5000 }
    : { name: 160 };
  const keys = [...Object.keys(limits), 'publicationStatus'];
  if (
    Object.keys(data).length !== keys.length ||
    Object.keys(data).some((k) => !keys.includes(k)) ||
    typeof data.publicationStatus !== 'string' ||
    !['DRAFT', 'PUBLISHED'].includes(data.publicationStatus)
  )
    throw new BadRequestException();
  const result: Record<string, string> = {};
  for (const [key, max] of Object.entries(limits)) {
    if (typeof data[key] !== 'string') throw new BadRequestException();
    const text = data[key].trim();
    if ((key !== 'description' && !text) || text.length > max)
      throw new BadRequestException();
    result[key] = text;
  }
  return {
    ...result,
    name: result.name,
    publicationStatus: data.publicationStatus as 'DRAFT' | 'PUBLISHED',
  };
}
