import { BadRequestException } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { parseGeometry } from '@binora/geometry';
export class PlanEditorInputDto {
  @ApiProperty({ minimum: 0, description: 'Ожидаемая ревизия; при конфликте 409' }) revision!: number;
  @ApiProperty({ type: 'object', additionalProperties: true, description: 'Строгий JSON геометрии v1, метры' }) geometry!: object;
  @ApiProperty({ nullable: true, type: 'object', additionalProperties: { type: 'number' }, description: 'width/height пикселей сохранённого чертежа и scale метров на пиксель' }) calibration!: object | null;
}
export class PlanEditorDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) drawingUrl!: string | null;
  @ApiProperty({ minimum: 0 }) revision!: number;
  @ApiProperty({ nullable: true, type: 'object', additionalProperties: true }) geometry!: object | null;
  @ApiProperty({ nullable: true, type: 'object', additionalProperties: { type: 'number' } }) calibration!: object | null;
}
export function editorInput(input: unknown) {
  try {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error();
    const v = input as Record<string, unknown>;
    if (Object.keys(v).some(k => !['revision', 'geometry', 'calibration'].includes(k)) ||
      !Number.isInteger(v.revision) || Number(v.revision) < 0 || Number(v.revision) >= 2147483647) throw Error();
    const geometry = parseGeometry(v.geometry);
    let calibration: { width: number; height: number; scale: number } | null = null;
    if (v.calibration !== null) {
      if (!v.calibration || typeof v.calibration !== 'object' || Array.isArray(v.calibration)) throw Error();
      const c = v.calibration as Record<string, unknown>;
      if (Object.keys(c).sort().join(',') !== 'height,scale,width' || !Number.isInteger(c.width) || !Number.isInteger(c.height) || Number(c.width) <= 0 || Number(c.height) <= 0 || Number(c.width) > 2400 || Number(c.height) > 2400 || typeof c.scale !== 'number' || !Number.isFinite(c.scale) || c.scale <= 0 || Math.max(Number(c.width), Number(c.height)) * c.scale > 10000) throw Error();
      calibration = { width: Number(c.width), height: Number(c.height), scale: c.scale };
    }
    return { revision: Number(v.revision), geometry, calibration };
  } catch { throw new BadRequestException({ code: 'INVALID_EDITOR_PROJECT' }); }
}
