import { ApiProperty } from '@nestjs/swagger';
export class ViewerAccessDto {
  @ApiProperty({ format: 'uuid' }) apartmentId!: string;
  @ApiProperty() available!: boolean;
  @ApiProperty() active!: boolean;
  @ApiProperty({ minimum: 0 }) balance!: number;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) expiresAt!: string | null;
  @ApiProperty({ enum: [0, 1] }) cost!: number;
}
export class ViewerGeometryDto {
  @ApiProperty({ format: 'uuid' }) apartmentId!: string;
  @ApiProperty() number!: string;
  @ApiProperty({ format: 'date-time' }) expiresAt!: string;
  @ApiProperty({ type: 'object', additionalProperties: true, description: 'Только проверенная геометрия v1, без подложки и служебных полей FloorPlan' }) geometry!: object;
}
