import { Prisma } from '@prisma/client';
import { BodyShapeDto } from './dto/update-profile.dto';

const GIRTHS = ['chest', 'waist', 'hip', 'shoulders', 'arms', 'thighs'] as const;

export function bodyShapeJson(shape: BodyShapeDto): Prisma.InputJsonObject {
  const pins: Record<string, number> = {};
  for (const g of GIRTHS) if (typeof shape.pins[g] === 'number') pins[g] = shape.pins[g]!;
  return {
    version: 1, linked: shape.linked, heightCm: shape.heightCm, weightZ: shape.weightZ, pins,
    weights: Object.fromEntries(GIRTHS.map((g) => [g, shape.weights[g]])),
  };
}
