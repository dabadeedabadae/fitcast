import { armholeRingElevation } from './rows';

export const TSHIRT_TEMPLATE_ID = 'tshirt-basic';
export const TSHIRT_TEMPLATE_VERSION = '1.2.0';
export const TSHIRT_TOPOLOGY_VERSION = 'tshirt-basic-topo-1';

export interface TShirtParams {
  length: number;
  chestHalfWidth: number;
  hemHalfWidth: number;
  shoulderHalfWidth: number;
  depthRatio: number;
  armholeDepth: number;
  sleeveLength: number;
  cuffRadius: number;
  sleeveAngle: number;
  neckHalfWidth: number;
  neckFrontDrop: number;
  neckBackDrop: number;
  collarWidth: number;
  shoulderSlope: number;
}

export interface ParamLimit {
  min: number;
  max: number;
  default: number;
  label: string;
  step: number;
}

export const TSHIRT_PARAM_LIMITS: Record<keyof TShirtParams, ParamLimit> = {
  length: { min: 0.4, max: 1.6, default: 0.72, label: 'Length (shoulder→hem)', step: 0.01 },
  chestHalfWidth: { min: 0.25, max: 0.7, default: 0.44, label: 'Chest half-width', step: 0.01 },
  hemHalfWidth: { min: 0.25, max: 0.75, default: 0.46, label: 'Hem half-width', step: 0.01 },
  shoulderHalfWidth: { min: 0.25, max: 0.75, default: 0.46, label: 'Shoulder half-width', step: 0.01 },
  depthRatio: { min: 0.55, max: 1.0, default: 0.8, label: 'Depth ratio (Z/X)', step: 0.01 },
  armholeDepth: { min: 0.12, max: 0.7, default: 0.26, label: 'Armhole depth', step: 0.01 },
  sleeveLength: { min: 0.06, max: 0.7, default: 0.22, label: 'Sleeve length', step: 0.01 },
  cuffRadius: { min: 0.05, max: 0.3, default: 0.15, label: 'Cuff radius', step: 0.005 },
  sleeveAngle: { min: 0.0, max: 0.8, default: 0.35, label: 'Sleeve tilt (rad)', step: 0.01 },
  neckHalfWidth: { min: 0.06, max: 0.32, default: 0.17, label: 'Neck half-width', step: 0.005 },
  neckFrontDrop: { min: 0.0, max: 0.4, default: 0.08, label: 'Neck front drop', step: 0.005 },
  neckBackDrop: { min: 0.0, max: 0.08, default: 0.02, label: 'Neck back drop', step: 0.005 },
  collarWidth: { min: 0.01, max: 0.05, default: 0.025, label: 'Collar width', step: 0.001 },
  shoulderSlope: { min: 0.0, max: 0.15, default: 0.06, label: 'Shoulder slope', step: 0.005 },
};

export const TSHIRT_PARAM_NAMES = Object.keys(TSHIRT_PARAM_LIMITS) as (keyof TShirtParams)[];

export function defaultTShirtParams(): TShirtParams {
  const out = {} as TShirtParams;
  for (const k of TSHIRT_PARAM_NAMES) out[k] = TSHIRT_PARAM_LIMITS[k].default;
  return out;
}

export interface ClampReport {
  params: TShirtParams;
  clamped: { name: keyof TShirtParams; requested: number; applied: number }[];
}

export function clampTShirtParams(partial: Partial<Record<keyof TShirtParams, number>>): ClampReport {
  const params = defaultTShirtParams();
  const clamped: ClampReport['clamped'] = [];
  for (const k of TSHIRT_PARAM_NAMES) {
    const v = partial[k];
    if (v === undefined || v === null || Number.isNaN(v)) continue;
    const lim = TSHIRT_PARAM_LIMITS[k];
    const applied = Math.min(lim.max, Math.max(lim.min, v));
    if (applied !== v) clamped.push({ name: k, requested: v, applied });
    params[k] = applied;
  }
  const rule = (name: keyof TShirtParams, max: number) => {
    if (params[name] > max) {
      clamped.push({ name, requested: params[name], applied: max });
      params[name] = max;
    }
  };
  rule('neckHalfWidth', params.shoulderHalfWidth - params.collarWidth - 0.08);
  rule('neckHalfWidth', (0.78 * params.depthRatio * params.chestHalfWidth - 0.04) / 0.85);
  rule('armholeDepth', params.length * 0.6);
  rule('neckFrontDrop', params.armholeDepth * 0.6);
  rule('shoulderSlope', params.armholeDepth * 0.4);
  rule('shoulderHalfWidth', params.chestHalfWidth + 0.1);
  const rises = (q: TShirtParams) => armholeRingElevation(q) > q.sleeveAngle + 1e-9;
  if (rises(params)) {
    const requested = params.shoulderHalfWidth;
    let lo = params.shoulderHalfWidth;
    let hi = Math.min(params.chestHalfWidth + 0.1, TSHIRT_PARAM_LIMITS.shoulderHalfWidth.max);
    if (rises({ ...params, shoulderHalfWidth: hi })) hi = params.chestHalfWidth + 0.1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (rises({ ...params, shoulderHalfWidth: mid })) lo = mid;
      else hi = mid;
    }
    params.shoulderHalfWidth = hi;
    clamped.push({ name: 'shoulderHalfWidth', requested, applied: hi });
  }
  return { params, clamped };
}
