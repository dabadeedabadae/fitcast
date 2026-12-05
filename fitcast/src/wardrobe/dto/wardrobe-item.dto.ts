import { Transform } from 'class-transformer';
import { IsEnum, IsIn, IsOptional, Matches } from 'class-validator';
import { FitTag, GarmentType } from '@prisma/client';
import { COLOR_NAMES, ColorName } from '../wardrobe.constants';

const color = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const v = value.trim().toLowerCase();
  return v === 'grey' ? 'gray' : v;
};
const hex = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
const HEX = /^#[0-9a-f]{6}$/;
const HEX_MESSAGE = 'colorHex must be a color like #1a2b3c.';

export class CreateWardrobeItemDto {
  @IsEnum(GarmentType)
  type!: GarmentType;

  @Transform(color)
  @IsIn(COLOR_NAMES)
  dominantColor!: ColorName;

  @IsOptional()
  @Transform(hex)
  @Matches(HEX, { message: HEX_MESSAGE })
  colorHex?: string;

  @IsEnum(FitTag)
  fitTag!: FitTag;
}

export class UpdateWardrobeItemDto {
  @IsOptional()
  @IsEnum(GarmentType)
  type?: GarmentType;

  @IsOptional()
  @Transform(color)
  @IsIn(COLOR_NAMES)
  dominantColor?: ColorName;

  @IsOptional()
  @Transform(hex)
  @Matches(HEX, { message: HEX_MESSAGE })
  colorHex?: string | null;

  @IsOptional()
  @IsEnum(FitTag)
  fitTag?: FitTag;
}
