import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsIn, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { BadRequestException } from '@nestjs/common';
import { ProblemKind, ProblemStatus } from '@prisma/client';

export class CreateProblemReportDto {
  @IsEnum(ProblemKind)
  kind!: ProblemKind;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  message!: string;

  @IsString()
  @MaxLength(200)
  @Matches(/^\/[A-Za-z0-9/_-]*$/)
  page!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  itemIds?: string[];

  @IsOptional()
  @IsObject()
  context?: Record<string, unknown>;
}

export const STATUSES = Object.values(ProblemStatus);

export class UpdateProblemStatusDto {
  @IsIn(STATUSES)
  status!: ProblemStatus;
}

export function cleanContext(context: Record<string, unknown> | undefined): Record<string, string | number | boolean> | null {
  if (!context) return null;
  const entries = Object.entries(context);
  if (entries.length > 12) throw new BadRequestException('context: at most 12 fields');
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of entries) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(key)) throw new BadRequestException('context: bad field name');
    const ok = (typeof value === 'string' && value.length <= 200) || (typeof value === 'number' && Number.isFinite(value))
      || typeof value === 'boolean';
    if (!ok) throw new BadRequestException('context: ' + key + ' must be a short string, a number or a boolean');
    out[key] = value as string | number | boolean;
  }
  return entries.length ? out : null;
}
