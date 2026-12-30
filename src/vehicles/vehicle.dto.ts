import { Transform } from 'class-transformer';
import { IsIn, IsString, MinLength, MaxLength, IsInt, Min, Max, IsOptional, ValidateIf, IsNumber } from 'class-validator';

export class CreateVehicleDto {
  @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(80) @MinLength(1)
  declare brand: string;
  @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(80) @MinLength(1)
  declare model: string;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(100)
  declare version?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(80)
  declare generation?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(80)
  declare nickname?: string | null;
  @IsOptional() @IsInt() @Min(1886) @Max(2100)
  declare year?: number | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(100)
  declare engine?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000000)
  declare displacementCc?: number | null;
  @IsOptional() @IsNumber({maxDecimalPlaces: 2}) @Min(0) @Max(10000000)
  declare powerKw?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000000)
  declare torqueNm?: number | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsIn(["petrol","diesel","hybrid","plug_in_hybrid","electric","lpg","other"])
  declare fuelType?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsIn(["manual","automatic","automated","cvt","other"])
  declare transmission?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsIn(["fwd","rwd","awd","other"])
  declare drivetrain?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsIn(["hatchback","sedan","coupe","convertible","wagon","suv","roadster","other"])
  declare bodyType?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(60)
  declare color?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000000)
  declare mileageKm?: number | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(2000)
  declare description?: string | null;
}

export class UpdateVehicleDto {
  @ValidateIf((_, value: unknown) => value !== undefined) @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(80) @MinLength(1)
  declare brand?: string;
  @ValidateIf((_, value: unknown) => value !== undefined) @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(80) @MinLength(1)
  declare model?: string;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(100)
  declare version?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(80)
  declare generation?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(80)
  declare nickname?: string | null;
  @IsOptional() @IsInt() @Min(1886) @Max(2100)
  declare year?: number | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(100)
  declare engine?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000000)
  declare displacementCc?: number | null;
  @IsOptional() @IsNumber({maxDecimalPlaces: 2}) @Min(0) @Max(10000000)
  declare powerKw?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000000)
  declare torqueNm?: number | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsIn(["petrol","diesel","hybrid","plug_in_hybrid","electric","lpg","other"])
  declare fuelType?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsIn(["manual","automatic","automated","cvt","other"])
  declare transmission?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsIn(["fwd","rwd","awd","other"])
  declare drivetrain?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsIn(["hatchback","sedan","coupe","convertible","wagon","suv","roadster","other"])
  declare bodyType?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(60)
  declare color?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000000)
  declare mileageKm?: number | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(2000)
  declare description?: string | null;
}
