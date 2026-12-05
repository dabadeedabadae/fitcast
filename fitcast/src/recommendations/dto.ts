import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max,
  MaxLength, Min, ValidateIf,
} from 'class-validator';
import { EventType, FeedbackVerdict, GarmentType } from '@prisma/client';
import { COLOR_NAMES } from '../wardrobe/wardrobe.constants';

export const PRECIPITATION = ['NONE', 'RAIN', 'SNOW', 'MIXED'] as const;

const clean = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);

export class RecommendDto {
  @IsOptional()
  @IsUUID()
  eventId?: string;

  @ValidateIf((o: RecommendDto) => !o.eventId)
  @IsEnum(EventType, { message: 'Choose an event or an occasion.' })
  eventType?: EventType;

  @IsOptional()
  @Transform(clean)
  @IsString()
  @MaxLength(100)
  city?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  limit?: number;

  @IsOptional()
  @IsBoolean()
  feed?: boolean;

  @IsOptional()
  @IsIn(['men', 'women', 'all'])
  wear?: 'men' | 'women' | 'all';
}

export class FeedbackDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  itemIds!: string[];

  @IsOptional()
  @IsUUID()
  eventId?: string;

  @IsEnum(EventType)
  eventType!: EventType;

  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-90)
  @Max(60)
  temperatureC!: number;

  @IsIn(PRECIPITATION)
  precipitation!: (typeof PRECIPITATION)[number];

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(100)
  score?: number;

  @ValidateIf((o: FeedbackDto) => o.verdict !== null)
  @IsEnum(FeedbackVerdict)
  verdict!: FeedbackVerdict | null;
}

export class SaveOutfitDto {
  @IsOptional()
  @Transform(clean)
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsEnum(EventType)
  eventType!: EventType;

  @IsOptional()
  @IsUUID()
  eventId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  itemIds!: string[];

  @IsOptional()
  @Transform(clean)
  @IsString()
  @MaxLength(400)
  explanation?: string;
}

export class WornDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  itemIds!: string[];
}

export class ProductsQueryDto {
  @IsEnum(GarmentType)
  type!: GarmentType;

  @IsIn(COLOR_NAMES)
  color!: string;

  @IsOptional()
  @IsIn(['men', 'women', 'all'])
  wear?: 'men' | 'women' | 'all';
}
