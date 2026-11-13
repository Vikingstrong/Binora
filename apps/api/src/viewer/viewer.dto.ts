import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
export class ViewerAccessDto {
  @ApiProperty({ format: 'uuid' }) apartmentId!: string;
  @ApiProperty() available!: boolean;
}
export class ViewerSettingDto {
  @ApiPropertyOptional({type:"object",additionalProperties:true,description:"Наружные сборки остальных корпусов ЖК"}) buildingAssemblies?:object;
  @ApiPropertyOptional({type:'object',additionalProperties:true,description:'Сборка корпуса: контуры этажей и наружные контуры/окна квартир, без подложки и внутренней геометрии'}) assembly?:object;
  @ApiProperty({ required: false, format: 'uuid' }) buildingId?: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  environment?: object;
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'integer' },
  })
  buildingFloors?: Record<string, number>;
  @ApiProperty({ format: 'uuid' }) projectId!: string;
  @ApiProperty({ minimum: 1 }) floorsCount!: number;
  @ApiProperty() floorNumber!: number;
  @ApiProperty({
    description: 'Условная отметка пола квартиры над землёй, метры',
  })
  elevation!: number;
  @ApiProperty({ example: 3 }) floorHeight!: number;
  @ApiProperty({ enum: [true] }) approximate!: boolean;
  @ApiProperty({ enum: ['simple-v1'] }) courtyardVersion!: string;
}
export class ViewerGeometryDto {
  @ApiProperty({ type: ViewerSettingDto }) setting!: ViewerSettingDto;
  @ApiProperty({ format: 'uuid' }) sourcePlanId!: string;
  @ApiProperty({ minimum: 0 }) sourceRevision!: number;
  @ApiProperty({ format: 'uuid' }) apartmentId!: string;
  @ApiProperty() number!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Только проверенная геометрия v1, без подложки и служебных полей FloorPlan',
  })
  geometry!: object;
}

export class FurnitureItemDto {
  @ApiProperty() id!: string;
  @ApiProperty({
    enum: [
      'bath',
      'toilet',
      'bed-single',
      'bed-double',
      'sofa-two',
      'sofa-three',
      'wardrobe-single',
      'wardrobe-double',
      'rug',
    ],
  })
  model!: string;
  @ApiProperty() x!: number;
  @ApiProperty() z!: number;
  @ApiProperty({ minimum: 0.1, maximum: 20 }) width!: number;
  @ApiProperty({ minimum: 0.1, maximum: 20 }) length!: number;
  @ApiProperty({ description: 'Радианы, вращение вокруг Y' }) yaw!: number;
  @ApiProperty({ required: false, enum: [true] }) review?: true;
}
export class FurnitureLayoutDto {
  @ApiProperty({ minimum: 0 }) revision!: number;
  @ApiProperty({ format: 'uuid' }) sourcePlanId!: string;
  @ApiProperty({ minimum: 0 }) sourceRevision!: number;
  @ApiProperty() personal!: boolean;
  @ApiProperty() sourceChanged!: boolean;
  @ApiProperty({ type: [FurnitureItemDto], maxItems: 128 })
  furniture!: FurnitureItemDto[];
}
export class SaveFurnitureDto {
  @ApiProperty({ minimum: 0, maximum: 2147483646 }) revision!: number;
  @ApiProperty({ format: 'uuid' }) sourcePlanId!: string;
  @ApiProperty({ minimum: 0 }) sourceRevision!: number;
  @ApiProperty({ type: [FurnitureItemDto], maxItems: 128 })
  furniture!: FurnitureItemDto[];
}
