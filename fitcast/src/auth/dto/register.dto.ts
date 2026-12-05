import { Transform, Type } from 'class-transformer';
import { IsEmail, IsIn, IsObject, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { BodyShapeDto, SEXES, clean } from '../../users/dto/update-profile.dto';

export class RegisterDto {
  @IsEmail()
  email!: string;

  @MinLength(8)
  password!: string;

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

  @IsIn(SEXES)
  sex!: (typeof SEXES)[number];

  @IsObject()
  @ValidateNested()
  @Type(() => BodyShapeDto)
  bodyShape!: BodyShapeDto;
}
