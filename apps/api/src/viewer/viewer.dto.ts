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
  @ApiProperty({format:"uuid"}) sourcePlanId!: string;
  @ApiProperty({minimum:0}) sourceRevision!: number;
  @ApiProperty({ format: 'uuid' }) apartmentId!: string;
  @ApiProperty() number!: string;
  @ApiProperty({ format: 'date-time' }) expiresAt!: string;
  @ApiProperty({ type: 'object', additionalProperties: true, description: 'Только проверенная геометрия v1, без подложки и служебных полей FloorPlan' }) geometry!: object;
}

export class FurnitureItemDto {
  @ApiProperty() id!: string;
  @ApiProperty({enum:['bath','toilet','bed-single','bed-double','sofa-two','sofa-three','wardrobe-single','wardrobe-double','rug']}) model!: string;
  @ApiProperty() x!: number;
  @ApiProperty() z!: number;
  @ApiProperty({minimum:0.1,maximum:20}) width!: number;
  @ApiProperty({minimum:0.1,maximum:20}) length!: number;
  @ApiProperty({description:'Радианы, вращение вокруг Y'}) yaw!: number;
  @ApiProperty({required:false,enum:[true]}) review?: true;
}
export class FurnitureLayoutDto {
  @ApiProperty({minimum:0}) revision!: number;
  @ApiProperty({format:'uuid'}) sourcePlanId!: string;
  @ApiProperty({minimum:0}) sourceRevision!: number;
  @ApiProperty() personal!: boolean;
  @ApiProperty() sourceChanged!: boolean;
  @ApiProperty({type:[FurnitureItemDto],maxItems:128}) furniture!: FurnitureItemDto[];
}
export class SaveFurnitureDto {
  @ApiProperty({minimum:0,maximum:2147483646}) revision!: number;
  @ApiProperty({format:'uuid'}) sourcePlanId!: string;
  @ApiProperty({minimum:0}) sourceRevision!: number;
  @ApiProperty({type:[FurnitureItemDto],maxItems:128}) furniture!: FurnitureItemDto[];
}
