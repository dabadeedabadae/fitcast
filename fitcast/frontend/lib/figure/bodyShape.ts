import { GAIN, WEIGHT_NAMES, ZERO, type Weights } from './deform';
import { BASE_HEIGHT_CM, GIRTHS, solveShape, type Girth } from './proportions';

export type FigureSex = 'male' | 'female';
export type ApiSex = 'MALE' | 'FEMALE';

export interface BodyShape {
  linked: boolean;
  heightCm: number;
  weightZ: number;
  pins: Partial<Record<Girth, number>>;
  weights: Weights;
}

export const HEIGHT_MIN = 150;
export const HEIGHT_MAX = 200;
export const WEIGHT_Z_MIN = -2;
export const WEIGHT_Z_MAX = 2.5;
const PIN_LIMIT = 20;
export const FREE_WEIGHT_LIMIT = 2;

export const defaultHeight = (sex: FigureSex) => (sex === 'female' ? 165 : 175);
export const defaultShape = (sex: FigureSex): BodyShape => ({ linked: true, heightCm: defaultHeight(sex), weightZ: 0, pins: {}, weights: { ...ZERO } });

export const shapeForSex = (shape: BodyShape, from: FigureSex, to: FigureSex): BodyShape =>
  shape.heightCm === defaultHeight(from) ? { ...shape, heightCm: defaultHeight(to) } : shape;

export const sexFromApi = (s: ApiSex | null | undefined): FigureSex => (s === 'FEMALE' ? 'female' : 'male');
export const sexToApi = (s: FigureSex): ApiSex => (s === 'female' ? 'FEMALE' : 'MALE');

const clamp = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback);

export function normalizeShape(raw: unknown, sex: FigureSex): BodyShape {
  const base = defaultShape(sex);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const pinsIn = (r.pins && typeof r.pins === 'object' ? r.pins : {}) as Record<string, unknown>;
  const weightsIn = (r.weights && typeof r.weights === 'object' ? r.weights : {}) as Record<string, unknown>;
  const pins: BodyShape['pins'] = {};
  for (const g of GIRTHS) if (typeof pinsIn[g] === 'number' && Number.isFinite(pinsIn[g])) pins[g] = clamp(pinsIn[g], -PIN_LIMIT, PIN_LIMIT, 0);
  return {
    linked: typeof r.linked === 'boolean' ? r.linked : base.linked,
    heightCm: Math.round(clamp(r.heightCm, HEIGHT_MIN, HEIGHT_MAX, base.heightCm)),
    weightZ: clamp(r.weightZ, WEIGHT_Z_MIN, WEIGHT_Z_MAX, 0),
    pins,
    weights: Object.fromEntries(WEIGHT_NAMES.map((k) => [k, clamp(weightsIn[k], -FREE_WEIGHT_LIMIT, FREE_WEIGHT_LIMIT, 0)])) as unknown as Weights,
  };
}

export const isLinked = (shape: BodyShape, sex: FigureSex) => shape.linked && sex === 'male';

export const weightAtSameHeight = (weightZ: number) => solveShape({ heightCm: BASE_HEIGHT_CM, weightZ, pins: {} });

export const withWeight = (k: keyof Weights, v: number, weightZ: number) =>
  ((1 + GAIN[k] * v) * (1 + GAIN[k] * weightAtSameHeight(weightZ).weights[k]) - 1) / GAIN[k];
export const withoutWeight = (k: keyof Weights, shown: number, weightZ: number) =>
  ((1 + GAIN[k] * shown) / (1 + GAIN[k] * weightAtSameHeight(weightZ).weights[k]) - 1) / GAIN[k];

export function shownWeights(shape: BodyShape, sex: FigureSex, range?: Record<keyof Weights, number>, opts: { freeWeight?: boolean } = {}): Weights {
  const src = isLinked(shape, sex) ? solveShape(shape).weights
    : opts.freeWeight && shape.weightZ ? Object.fromEntries(WEIGHT_NAMES.map((k) => [k, withWeight(k, shape.weights[k], shape.weightZ)])) as unknown as Weights
      : shape.weights;
  return Object.fromEntries(WEIGHT_NAMES.map((k) => {
    const r = range?.[k] ?? 1;
    return [k, Math.max(-r, Math.min(r, src[k]))];
  })) as unknown as Weights;
}
