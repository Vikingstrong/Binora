import { ApiProperty } from '@nestjs/swagger';

class PublicErrorDetailsDto {
  @ApiProperty({
    type: String,
    enum: [
      'INVALID_REQUEST',
      'NOT_FOUND',
      'UNAVAILABLE',
      'INTERNAL_ERROR',
      'UNAUTHENTICATED',
      'FORBIDDEN',
      'ACCOUNT_UNAVAILABLE',
      'TOO_MANY_ATTEMPTS',
      'OWNER_TRANSFER_REQUIRED',
    ],
  })
  code!: string;
  @ApiProperty({
    type: String,
    description: 'Общее сообщение без технических деталей.',
  })
  message!: string;
}

export class PublicErrorDto {
  @ApiProperty({ type: PublicErrorDetailsDto })
  error!: PublicErrorDetailsDto;
}
