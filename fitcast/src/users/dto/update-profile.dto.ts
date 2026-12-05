import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';

export const clean = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() || null : value;
const sent = (_: object, value: unknown) => value !== undefined;
export const SEXES = ['MALE', 'FEMALE'] as const;

export class BodyWeightsDto {
  @IsNumber() @Min(-2) @Max(2) chest!: number;
  @IsNumber() @Min(-2) @Max(2) waist!: number;
  @IsNumber() @Min(-2) @Max(2) hip!: number;
  @IsNumber() @Min(-2) @Max(2) shoulders!: number;
  @IsNumber() @Min(-2) @Max(2) arms!: number;
  @IsNumber() @Min(-2) @Max(2) thighs!: number;
}

export class BodyPinsDto {
  @IsOptional() @IsNumber() @Min(-20) @Max(20) chest?: number;
  @IsOptional() @IsNumber() @Min(-20) @Max(20) waist?: number;
  @IsOptional() @IsNumber() @Min(-20) @Max(20) hip?: number;
  @IsOptional() @IsNumber() @Min(-20) @Max(20) shoulders?: number;
  @IsOptional() @IsNumber() @Min(-20) @Max(20) arms?: number;
  @IsOptional() @IsNumber() @Min(-20) @Max(20) thighs?: number;
}

export class BodyShapeDto {
  @IsBoolean() linked!: boolean;
  @IsInt() @Min(150) @Max(200) heightCm!: number;
  @IsNumber() @Min(-2) @Max(2.5) weightZ!: number;
  @IsObject() @ValidateNested() @Type(() => BodyPinsDto) pins!: BodyPinsDto;
  @IsObject() @ValidateNested() @Type(() => BodyWeightsDto) weights!: BodyWeightsDto;
}

export class UpdateProfileDto {
  @IsOptional()
  @Transform(clean)
  @IsString()
  @MaxLength(80)
  name?: string | null;

  @IsOptional()
  @Transform(clean)
  @IsString()
  @MaxLength(100)
  city?: string | null;

  @IsOptional()
  @Transform(clean)
  @IsString()
  @MaxLength(300)
  bio?: string | null;

  @ValidateIf(sent)
  @IsIn(SEXES)
  sex?: (typeof SEXES)[number];

  @ValidateIf(sent)
  @IsObject()
  @ValidateNested()
  @Type(() => BodyShapeDto)
  bodyShape?: BodyShapeDto;
}
