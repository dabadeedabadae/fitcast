import { sliceContours } from './geom/measure';
import type { BodyAsset } from './asset';
import { statureLevel, type HeightMode } from './deform';

export interface ImportedMeasurements {
  height_cm: number;
  chest_cm: number;
  waist_cm: number;
  hip_cm: number;
  torso_width_cm: number;
  bicep_cm: number;
  thigh_cm: number;
  levels_m: Record<string, number>;
}

function girthAt(p: Float32Array, idx: Uint32Array, y: number): number {
  const cs = sliceContours(p, idx, y);
  if (!cs.length) return NaN;
  return Math.max(...cs.map((c) => c.perimeter));
}
function sideGirthAt(p: Float32Array, idx: Uint32Array, y: number, side: 1 | -1): number {
  const cs = sliceContours(p, idx, y).filter((c) => {
    let sx = 0;
    for (const q of c.points) sx += q[0];
    return Math.sign(sx / c.points.length) === side;
  });
  if (!cs.length) return NaN;
  return Math.max(...cs.map((c) => c.perimeter));
}
function rotatedZ(p: Float32Array): Float32Array {
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length / 3; i++) {
    out[i * 3] = -p[i * 3 + 1]!;
    out[i * 3 + 1] = p[i * 3]!;
    out[i * 3 + 2] = p[i * 3 + 2]!;
  }
  return out;
}

export function armholeHalfWidth(asset: BodyAsset, positions: Float32Array, mode: HeightMode['mode'] = 'keep_girths'): { half: number; level: number; tipX: number } {
  const n = positions.length / 3;
  let maxY = -Infinity, tipX = 0;
  for (let i = 0; i < n; i++) { maxY = Math.max(maxY, positions[i * 3 + 1]!); tipX = Math.max(tipX, Math.abs(positions[i * 3]!)); }
  let half = 0,
    level = statureLevel(asset, asset.landmarks.armpit, maxY, mode) - 0.006;
  for (let step = 0; step < 12; step++) {
    half = 0;
    for (const c of sliceContours(positions, asset.index, level)) for (const q of c.points) half = Math.max(half, Math.abs(q[0]));
    if (half < tipX * 0.45) break;
    level -= 0.01;
  }
  return { half, level, tipX };
}

export function measureImported(asset: BodyAsset, positions: Float32Array, mode: HeightMode['mode'] = 'keep_girths'): ImportedMeasurements {
  const idx = asset.index;
  const L = asset.landmarks;
  let maxY = -Infinity;
  for (let i = 0; i < positions.length / 3; i++) maxY = Math.max(maxY, positions[i * 3 + 1]!);
  const lv = (y: number) => statureLevel(asset, y, maxY, mode);
  const rot = rotatedZ(positions);
  const { half: torsoHalf, tipX } = armholeHalfWidth(asset, positions, mode);
  const bicepX = torsoHalf + (tipX - torsoHalf) * 0.16;
  const cm = (m: number) => Number((m * 100).toFixed(1));
  const armMidY = statureLevel(asset, (asset.armBand.low + asset.armBand.high) / 2, maxY, mode);
  return {
    height_cm: cm(maxY),
    chest_cm: cm(girthAt(positions, idx, lv(L.chest) - 0.004)),
    waist_cm: cm(girthAt(positions, idx, lv(L.waist))),
    hip_cm: cm(girthAt(positions, idx, lv(L.hip))),
    torso_width_cm: cm(2 * torsoHalf),
    bicep_cm: cm(girthAt(rot, idx, bicepX)),
    thigh_cm: cm(sideGirthAt(positions, idx, lv(L.crotch) * 0.92, 1)),
    levels_m: { chest: lv(L.chest), waist: lv(L.waist), hip: lv(L.hip), armMidY, armholeX: torsoHalf, bicepX },
  };
}
