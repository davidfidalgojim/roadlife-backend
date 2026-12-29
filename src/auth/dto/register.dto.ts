import { Transform } from 'class-transformer';
import { Equals, IsString, Matches, MinLength } from 'class-validator';
import { LoginDto } from './login.dto.js';

export class RegisterDto extends LoginDto {
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsString()
  @Matches(/^[a-z0-9._-]{3,32}$/)
  username!: string;

  @MinLength(8)
  declare password: string;

  @Equals(true)
  acceptedTerms!: boolean;
}
