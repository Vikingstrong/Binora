import { BadRequestException } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
export class SendMessageDto {
  @ApiProperty({ maxLength: 2000 }) text!: string;
  @ApiProperty({
    format: 'uuid',
    description: 'Стабильный ключ повтора отправки',
  })
  clientId!: string;
}
export class MessageDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['BUYER', 'ADMIN'] }) side!: string;
  @ApiProperty() text!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}
export class ConversationDto {
  @ApiProperty({maxLength:9,description:"Часть email покупателя до @, максимум 9 символов"}) buyerLabel!:string;
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) apartmentId!: string;
  @ApiProperty() apartment!: string;
  @ApiProperty() project!: string;
  @ApiProperty() company!: string;
  @ApiProperty({ enum: ['buyer', 'assigned', 'queue'] }) view!: string;
  @ApiProperty() assigned!: boolean;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}
export class ConversationPageDto {
  @ApiProperty({ type: [ConversationDto] }) items!: ConversationDto[];
  @ApiProperty() hasMore!: boolean;
}
export class ThreadDto {
  @ApiProperty({ type: ConversationDto }) conversation!: ConversationDto;
  @ApiProperty({ type: [MessageDto] }) messages!: MessageDto[];
  @ApiProperty() hasMore!: boolean;
}
export class RecipientDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() email!: string;
}
export class TransferDto {
  @ApiProperty({ format: 'uuid' }) adminId!: string;
}
export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    v,
  );
export function messageInput(v: unknown) {
  if (!v || typeof v !== 'object' || Array.isArray(v))
    throw new BadRequestException();
  const b = v as Record<string, unknown>;
  if (
    Object.keys(b).some((k) => !['text', 'clientId'].includes(k)) ||
    typeof b.text !== 'string' ||
    !b.text.trim() ||
    b.text.length > 2000 ||
    !isUuid(b.clientId)
  )
    throw new BadRequestException();
  return { text: b.text.trim(), clientId: b.clientId };
}

export class LookupDto {
  @ApiProperty({ type: ConversationDto, nullable: true })
  conversation!: ConversationDto | null;
}
