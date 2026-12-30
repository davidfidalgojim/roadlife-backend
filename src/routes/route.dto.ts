import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsISO8601, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class CreateRouteDto {
  @IsUUID('4') declare id: string;
  @IsOptional() @IsUUID() declare vehicleId?: string | null;
  @IsString() @Length(1,120) declare title: string;
  @IsISO8601({strict:true}) declare startedAt: string;
}

export class UpdateRouteDto {
  @IsOptional() @IsString() @Length(1,120) declare title?: string;
  @IsOptional() @IsString() @MaxLength(2000) declare description?: string | null;
}

export class GpsPointDto {
  @IsUUID('4') declare id: string;
  @IsInt() @Min(0) @Max(172799) declare sequenceNumber: number;
  @IsISO8601({strict:true}) declare timestamp: string;
  @IsNumber() @Min(-90) @Max(90) declare latitude: number;
  @IsNumber() @Min(-180) @Max(180) declare longitude: number;
  @IsOptional() @IsNumber() @Min(-12000) @Max(100000) declare altitude?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(100000) declare horizontalAccuracy?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(100000) declare verticalAccuracy?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(5000) declare speed?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(5000) declare speedAccuracy?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(360) declare bearing?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(360) declare bearingAccuracy?: number | null;
}

export class BatchPointsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({each:true}) @Type(() => GpsPointDto)
  declare points: GpsPointDto[];
}

export class RoutePauseDto {
  @IsISO8601({strict:true}) declare startedAt: string;
  @IsISO8601({strict:true}) declare finishedAt: string;
}

export class CompleteRouteDto {
  @IsISO8601({strict:true}) declare finishedAt: string;
  @IsInt() @Min(0) @Max(172800) declare pointCount: number;
  @IsArray() @ArrayMaxSize(500) @ValidateNested({each:true}) @Type(() => RoutePauseDto)
  declare pauses: RoutePauseDto[];
}
