import type { GarmentType } from '../api';
import type { ShapeFacts } from './shape';

export const IMAGENET_TO_TYPE: Record<number, GarmentType> = {
  610: 'TSHIRT',
  465: 'TSHIRT',
  639: 'TSHIRT',
  841: 'SWEATER',
  911: 'SWEATER',
  735: 'SWEATER',
  474: 'CARDIGAN',
  834: 'BLAZER',
  906: 'SHIRT',
  457: 'SHIRT',
  652: 'JACKET',
  869: 'COAT',
  568: 'COAT',
  617: 'COAT',
  501: 'COAT',
  608: 'JEANS',
  697: 'PANTS',
  842: 'SHORTS',
  655: 'SKIRT',
  689: 'SKIRT',
  601: 'SKIRT',
  775: 'SKIRT',
  578: 'DRESS',
  399: 'DRESS',
  614: 'DRESS',
  774: 'SHOES',
  630: 'SHOES',
  502: 'SHOES',
  770: 'SHOES',
  514: 'SHOES',
};

const NEAR: Partial<Record<GarmentType, GarmentType[]>> = {
  TSHIRT: ['SHIRT', 'SWEATER'],
  SWEATER: ['HOODIE', 'CARDIGAN'],
  CARDIGAN: ['SWEATER', 'BLAZER'],
  BLAZER: ['JACKET', 'COAT'],
  SHIRT: ['TSHIRT', 'BLAZER'],
  JACKET: ['COAT', 'HOODIE'],
  COAT: ['JACKET', 'BLAZER'],
  JEANS: ['PANTS', 'SHORTS'],
  PANTS: ['JEANS', 'SHORTS'],
  SHORTS: ['PANTS', 'SKIRT'],
  SKIRT: ['DRESS', 'SHORTS'],
  DRESS: ['SKIRT', 'COAT'],
};

export interface TypeSuggestion {
  type: GarmentType | null;
  score: number;
  confident: boolean;
  alternatives: GarmentType[];
  rawTop: { index: number; label: string; score: number }[];
}

const LEGS: GarmentType[] = ['JEANS', 'PANTS', 'SHORTS'];
const TOPS: GarmentType[] = ['TSHIRT', 'SHIRT', 'SWEATER', 'HOODIE', 'CARDIGAN', 'BLAZER', 'JACKET', 'COAT'];

export function applyShape(mass: Map<GarmentType, number>, shape: ShapeFacts): void {
  const scale = (types: GarmentType[], k: number) => { for (const t of types) if (mass.has(t)) mass.set(t, mass.get(t)! * k); };
  const add = (t: GarmentType, v: number) => mass.set(t, (mass.get(t) ?? 0) + v);
  if (shape.split >= 0.8) {
    scale(LEGS, 3); scale([...TOPS, 'SKIRT', 'DRESS'], 0.2);
    scale(['SHORTS'], shape.aspect < 1.45 ? 2 : 0.5);
    return;
  }
  if (shape.split < 0.15) {
    scale(LEGS, 0.2);
    if (shape.shoulder >= 1.15) { scale(['SKIRT'], 0.3); scale(LEGS, 0.5); add(shape.shoulder < 2 ? 'TSHIRT' : 'SWEATER', 0.1); }
    else if (shape.shoulder < 1.05 && shape.taper < 0.95 && shape.aspect < 1.05) add('SKIRT', 0.3);
  }
}

export function suggestGarmentType(probs: ArrayLike<number>, labels: string[], shape?: ShapeFacts | null): TypeSuggestion {
  const mass = new Map<GarmentType, number>();
  for (const [i, t] of Object.entries(IMAGENET_TO_TYPE)) mass.set(t, (mass.get(t) ?? 0) + probs[Number(i)]!);
  if (shape) applyShape(mass, shape);
  const ranked = [...mass.entries()].sort((a, b) => b[1] - a[1]);
  const clothing = ranked.reduce((s, [, m]) => s + m, 0);
  const [best, second] = ranked;
  const order = Array.from({ length: probs.length }, (_, i) => i).sort((a, b) => probs[b]! - probs[a]!);
  const rawTop = order.slice(0, 5).map((i) => ({ index: i, label: labels[i] ?? String(i), score: probs[i]! }));
  if (!best || clothing < 0.15) return { type: null, score: 0, confident: false, alternatives: [], rawTop };
  const alternatives: GarmentType[] = [];
  for (const [t, m] of ranked.slice(1)) if (m >= 0.05 && alternatives.length < 3) alternatives.push(t);
  for (const t of NEAR[best[0]] ?? []) if (alternatives.length < 3 && !alternatives.includes(t)) alternatives.push(t);
  return { type: best[0], score: best[1], confident: best[1] >= 0.35 && best[1] >= 2 * (second?.[1] ?? 0), alternatives, rawTop };
}
