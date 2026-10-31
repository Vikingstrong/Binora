import { ApiProperty } from '@nestjs/swagger';
export class LogoDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({
    description:
      'Относительный URL логотипа; доступ к черновику требует сессии Owner/Admin своей компании.',
  })
  url!: string;
  @ApiProperty({ maxLength: 160 }) altText!: string;
  @ApiProperty() width!: number;
  @ApiProperty() height!: number;
}
export const logoSelect = {
  id: true,
  altText: true,
  width: true,
  height: true,
} as const;
export const logoDto = (row: Omit<LogoDto, 'url'>): LogoDto => ({
  id: row.id,
  url: `/api/media/logos/${row.id}`,
  altText: row.altText,
  width: row.width,
  height: row.height,
});

export class CompanyProfileDto {
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true }) whatsapp!: string | null;
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED'] }) publicationStatus!: string;
  @ApiProperty({ type: LogoDto, nullable: true }) logo!: LogoDto | null;
}
