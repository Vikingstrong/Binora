import { ApiProperty } from '@nestjs/swagger';
export class PhotoDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({
    description:
      'Относительный web URL. Доступ к черновику требует сессии своей компании или Owner.',
  })
  url!: string;
  @ApiProperty({ maxLength: 160 }) altText!: string;
  @ApiProperty() width!: number;
  @ApiProperty() height!: number;
  @ApiProperty({ description: 'Первая фотография — обложка.' })
  position!: number;
}
