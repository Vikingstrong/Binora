import { BadRequestException } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PublicProjectDto } from './publications.controller.js';
export class CatalogQueryDto {
  @ApiPropertyOptional({ maxLength: 160 }) q?: string;
  @ApiPropertyOptional({ format: 'uuid' }) developerId?: string;
  @ApiPropertyOptional({ maxLength: 120 }) city?: string;
  @ApiPropertyOptional({ enum: ['UNDER_CONSTRUCTION', 'COMPLETED'] })
  constructionStatus?: string;
  @ApiPropertyOptional({ minimum: 1900, maximum: 2200 })
  completionYear?: number;
  @ApiPropertyOptional({ minimum: 1 }) page?: number;
}
export class CatalogCompanyDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}
export class CatalogPageDto {
  @ApiProperty({ type: [PublicProjectDto] }) items!: PublicProjectDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty({ type: [CatalogCompanyDto] }) companies!: CatalogCompanyDto[];
  @ApiProperty({ type: [String] }) cities!: string[];
  @ApiProperty({ type: [Number] }) years!: number[];
}
export class HomepageInputDto {
  @ApiProperty({
    type: [String],
    maxItems: 3,
    description:
      'UUID компаний в порядке показа; [] включает запасную подборку',
  })
  companyIds!: string[];
}
export class HomepageSettingsDto extends HomepageInputDto {
  @ApiProperty({ type: [CatalogCompanyDto] }) companies!: CatalogCompanyDto[];
}
export function catalogQuery(value: Record<string, unknown>) {
  if (
    Object.keys(value).some(
      (k) =>
        ![
          'q',
          'developerId',
          'city',
          'constructionStatus',
          'completionYear',
          'page',
        ].includes(k),
    )
  )
    throw new BadRequestException();
  for (const v of Object.values(value))
    if (typeof v !== 'string') throw new BadRequestException();
  const values = value as Record<string, string | undefined>;
  const q = (values.q ?? '').trim(),
    city = (values.city ?? '').trim(),
    developerId = values.developerId ?? '',
    status = values.constructionStatus ?? '';
  const year = value.completionYear ? Number(value.completionYear) : undefined,
    page = value.page ? Number(value.page) : 1;
  if (
    q.length > 160 ||
    city.length > 120 ||
    (developerId &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        developerId,
      )) ||
    (status && !['UNDER_CONSTRUCTION', 'COMPLETED'].includes(status)) ||
    (year !== undefined &&
      (!Number.isInteger(year) || year < 1900 || year > 2200)) ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 100000
  )
    throw new BadRequestException();
  return { q, city, developerId, status, year, page };
}
