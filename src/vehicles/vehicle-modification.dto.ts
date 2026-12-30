import { Transform } from 'class-transformer';
import { IsIn, IsString, MinLength, MaxLength, IsInt, Min, Max, IsOptional, ValidateIf, IsNumber, Matches, IsDateString } from 'class-validator';

export class CreateVehicleModificationDto {
  @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(100) @MinLength(1)
  declare name: string;
  @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsIn(["engine","exhaust","intake","suspension","brakes","wheels","tires","transmission","electronics","exterior","interior","aerodynamics","lighting","other"])
  declare category: string;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(100)
  declare manufacturer?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(100)
  declare productModel?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(2000)
  declare description?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsDateString({strict:true}) @Matches(/^\d{4}-\d{2}-\d{2}$/)
  declare installedAt?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000000)
  declare mileageAtInstallationKm?: number | null;
  @IsOptional() @IsNumber({maxDecimalPlaces: 2}) @Min(0) @Max(10000000)
  declare cost?: number | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @Matches(/^[A-Z]{3}$/)
  declare currency?: string | null;
}

export class UpdateVehicleModificationDto {
  @ValidateIf((_, value: unknown) => value !== undefined) @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(100) @MinLength(1)
  declare name?: string;
  @ValidateIf((_, value: unknown) => value !== undefined) @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsIn(["engine","exhaust","intake","suspension","brakes","wheels","tires","transmission","electronics","exterior","interior","aerodynamics","lighting","other"])
  declare category?: string;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(100)
  declare manufacturer?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(100)
  declare productModel?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(2000)
  declare description?: string | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @IsDateString({strict:true}) @Matches(/^\d{4}-\d{2}-\d{2}$/)
  declare installedAt?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(100000000)
  declare mileageAtInstallationKm?: number | null;
  @IsOptional() @IsNumber({maxDecimalPlaces: 2}) @Min(0) @Max(10000000)
  declare cost?: number | null;
  @IsOptional() @Transform(({value}: {value: unknown}) => typeof value === 'string' ? value.trim() : value) @Matches(/^[A-Z]{3}$/)
  declare currency?: string | null;
}
