import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BadRequestException } from '@nestjs/common';
export class DeveloperInputDto {
  @ApiPropertyOptional({
    maxLength: 5000,
    description: 'О компании; отсутствие сохраняет текущее описание',
  })
  description?: string;
  @ApiProperty({ maxLength: 160 }) name!: string;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED'] }) publicationStatus!:
    'DRAFT' | 'PUBLISHED';
}
export class DeveloperDto extends DeveloperInputDto {
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true }) whatsapp!: string | null;
  @ApiProperty({ maxLength: 5000, required: true }) declare description: string;
  @ApiProperty({ format: 'uuid' }) id!: string;
}
export const constructionStatuses = [
  'UNDER_CONSTRUCTION',
  'COMPLETED',
] as const;
export type ConstructionStatus = (typeof constructionStatuses)[number];
export class ProjectInputDto extends DeveloperInputDto {
  @ApiPropertyOptional({
    enum: constructionStatuses,
    nullable: true,
    description:
      'Строится / готов. Оба поля строительства передаются вместе; отсутствие сохраняет текущие данные.',
  })
  constructionStatus?: ConstructionStatus | null;
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 1900,
    maximum: 2200,
    description:
      'Плановый год для строящегося ЖК, фактический для готового; null — неизвестен.',
  })
  completionYear?: number | null;
  @ApiProperty({ maxLength: 120 }) city!: string;
  @ApiProperty({ maxLength: 300 }) address!: string;
  @ApiProperty({ maxLength: 5000, required: true }) declare description: string;
}
export class ProjectDto extends ProjectInputDto {
  @ApiProperty({ enum: constructionStatuses, nullable: true })
  declare constructionStatus: ConstructionStatus | null;
  @ApiProperty({ type: Number, nullable: true, minimum: 1900, maximum: 2200 })
  declare completionYear: number | null;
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
  const extraKeys = project
    ? ['constructionStatus', 'completionYear']
    : ['description'];
  if (
    keys.some((k) => !Object.hasOwn(data, k)) ||
    Object.keys(data).some(
      (k) => !keys.includes(k) && !extraKeys.includes(k),
    ) ||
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
  if (!project && Object.hasOwn(data, 'description')) {
    if (
      typeof data.description !== 'string' ||
      data.description.trim().length > 5000
    )
      throw new BadRequestException();
    result.description = data.description.trim();
  }
  const construction = project ? constructionInput(data, true) : {};
  return {
    ...result,
    ...construction,
    name: result.name,
    publicationStatus: data.publicationStatus as 'DRAFT' | 'PUBLISHED',
  };
}

// A pair is replaced atomically, so legacy forms omitting both fields preserve it.
export function constructionInput(
  value: unknown,
  allowOtherKeys = false,
): {
  constructionStatus?: ConstructionStatus | null;
  completionYear?: number | null;
} {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException();
  const data = value as Record<string, unknown>;
  const hasStatus = Object.hasOwn(data, 'constructionStatus');
  const hasYear = Object.hasOwn(data, 'completionYear');
  if (allowOtherKeys && !hasStatus && !hasYear) return {};
  if (
    !hasStatus ||
    !hasYear ||
    (!allowOtherKeys &&
      Object.keys(data).some(
        (k) => !['constructionStatus', 'completionYear'].includes(k),
      ))
  )
    throw new BadRequestException();
  const status = data.constructionStatus;
  const year = data.completionYear;
  if (
    status !== null &&
    !constructionStatuses.includes(status as ConstructionStatus)
  )
    throw new BadRequestException();
  if (
    year !== null &&
    (typeof year !== 'number' ||
      !Number.isInteger(year) ||
      year < 1900 ||
      year > 2200)
  )
    throw new BadRequestException();
  if (status === null && year !== null) throw new BadRequestException();
  if (
    status === 'COMPLETED' &&
    typeof year === 'number' &&
    year > new Date().getUTCFullYear()
  )
    throw new BadRequestException();
  return {
    constructionStatus: status as ConstructionStatus | null,
    completionYear: year as number | null,
  };
}
export class ConstructionInputDto {
  @ApiProperty({ enum: constructionStatuses, nullable: true })
  constructionStatus!: ConstructionStatus | null;
  @ApiProperty({ type: Number, nullable: true, minimum: 1900, maximum: 2200 })
  completionYear!: number | null;
}
