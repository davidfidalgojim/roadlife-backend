import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
function trim({value}: {value:unknown}) { return typeof value === 'string' ? value.trim() || null : value; }
export class UpdateProfileDto {
  @Transform(trim) @IsOptional() @IsString() @MaxLength(80) declare displayName?: string | null;
  @Transform(trim) @IsOptional() @IsString() @MaxLength(400) declare bio?: string | null;
}
