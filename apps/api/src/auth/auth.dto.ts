import { ApiProperty } from '@nestjs/swagger';
import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';

export class CredentialsDto {
  @ApiProperty({ type: String, format: 'email', maxLength: 254 })
  email!: string;
  @ApiProperty({
    type: String,
    format: 'password',
    minLength: 9,
    maxLength: 128,
    writeOnly: true,
    description: '9–128 символов, без автоматического обрезания или изменения.',
  })
  password!: string;
}

export class CurrentUserDto {
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ type: String, format: 'email' }) email!: string;
  @ApiProperty({ type: String, enum: ['MEMBER', 'ADMIN', 'OWNER'] }) role!:
    'MEMBER' | 'ADMIN' | 'OWNER';
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) developerId!:
    string | null;
  @ApiProperty({ type: Number, minimum: 0 }) viewBalance!: number;
}
export class AssignAdminDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Компания для ADMIN; null отзывает назначение и возвращает MEMBER.',
  })
  developerId!: string | null;
}
export class AuthCompanyDto {
  @ApiProperty({ type: String, format: 'uuid' }) id!: string;
  @ApiProperty({ type: String }) name!: string;
}
export const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class CredentialsPipe implements PipeTransform {
  transform(value: unknown): CredentialsDto {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new BadRequestException();
    const data = value as Record<string, unknown>;
    if (
      Object.keys(data).length !== 2 ||
      typeof data.email !== 'string' ||
      typeof data.password !== 'string'
    )
      throw new BadRequestException();
    const email = data.email.trim().toLowerCase();
    if (
      email.length > 254 ||
      !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(
        email,
      ) ||
      email.split('@')[0].length > 64 ||
      data.password.length < 9 ||
      data.password.length > 128
    )
      throw new BadRequestException();
    return { email, password: data.password };
  }
}

export class ConfirmPasswordDto {
  @ApiProperty({
    type: String,
    format: 'password',
    minLength: 9,
    maxLength: 128,
    writeOnly: true,
  })
  password!: string;
}
export class TransferOwnerDto extends ConfirmPasswordDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    description:
      'UUID существующего активного пользователя, которому передаётся роль единственного Owner.',
  })
  userId!: string;
}
@Injectable()
export class ConfirmPasswordPipe implements PipeTransform {
  transform(value: unknown): ConfirmPasswordDto {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new BadRequestException();
    const data = value as Record<string, unknown>;
    if (
      Object.keys(data).length !== 1 ||
      typeof data.password !== 'string' ||
      data.password.length < 9 ||
      data.password.length > 128
    )
      throw new BadRequestException();
    return { password: data.password };
  }
}
@Injectable()
export class TransferOwnerPipe implements PipeTransform {
  transform(value: unknown): TransferOwnerDto {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new BadRequestException();
    const data = value as Record<string, unknown>;
    if (
      Object.keys(data).length !== 2 ||
      typeof data.userId !== 'string' ||
      !uuidPattern.test(data.userId)
    )
      throw new BadRequestException();
    const { password } = new ConfirmPasswordPipe().transform({
      password: data.password,
    });
    return { userId: data.userId, password };
  }
}
