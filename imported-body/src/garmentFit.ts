import { sliceContours } from './geom/measure';

export interface GarmentLandmarks {
  hemY: number;
  armpitY: number;
  sleeveTipY: number;
  shoulderY: number;
  collarY: number;
  chestGirth: number;
  chestY: number;
  torsoHalfWidth: number;
}

function outerGirth(p: Float32Array, idx: Uint32Array, y: number): number {
  try {
    const cs = sliceContours(p, idx, y);
    if (!cs.length) return NaN;
    return Math.max(...cs.map((c) => c.perimeter));
  } catch {
    return NaN;
  }
}

export function garmentLandmarks(p: Float32Array, idx: Uint32Array): GarmentLandmarks {
  const n = p.length / 3;
  let top = -Infinity, bot = Infinity;
  for (let i = 0; i < n; i++) { top = Math.max(top, p[i * 3 + 1]!); bot = Math.min(bot, p[i * 3 + 1]!); }
  const H = top - bot;
  const B = 60;
  const w = new Array<number>(B).fill(0);
  for (let i = 0; i < n; i++) {
    const b = Math.min(B - 1, Math.max(0, Math.floor(((p[i * 3 + 1]! - bot) / H) * B)));
    w[b] = Math.max(w[b]!, Math.abs(p[i * 3]!));
  }
  const yOf = (b: number) => bot + ((b + 0.5) / B) * H;
  const lower = w.slice(0, Math.floor(B * 0.45)).sort((a, b) => a - b);
  const torsoHalf = lower[Math.floor(lower.length / 2)]!;
  let tip = 0;
  for (let b = 0; b < B; b++) if (w[b]! > w[tip]!) tip = b;
  let armpit = tip;
  for (let b = tip; b >= 0; b--) if (w[b]! <= torsoHalf * 1.06) { armpit = b; break; }
  let shoulder = B - 1;
  for (let b = tip; b < B; b++) if (w[b]! <= torsoHalf * 1.2) { shoulder = b; break; }
  const chestB = Math.max(0, armpit - 2);
  return {
    hemY: bot,
    armpitY: yOf(armpit),
    sleeveTipY: yOf(tip),
    shoulderY: yOf(shoulder),
    collarY: top,
    chestY: yOf(chestB),
    chestGirth: outerGirth(p, idx, yOf(chestB)),
    torsoHalfWidth: torsoHalf,
  };
}

export interface Grade {
  scaleXZ: number;
  scaleY: number;
  offsetY: number;
  garment: GarmentLandmarks;
  bodyChestGirth: number;
  easeChest_cm: number;
  hemTargetY: number;
  shoulderTargetY: number;
  collarY: number;
}

export function gradeGarment(
  gp: Float32Array,
  gi: Uint32Array,
  bodyChestGirth: number,
  easeChest: number,
  hemTargetY: number,
  shoulderTargetY: number,
): Grade {
  const L = garmentLandmarks(gp, gi);
  const scaleXZ = (bodyChestGirth + easeChest) / L.chestGirth;
  const scaleY = (shoulderTargetY - hemTargetY) / (L.shoulderY - L.hemY);
  const offsetY = shoulderTargetY - L.shoulderY * scaleY;
  return { scaleXZ, scaleY, offsetY, garment: L, bodyChestGirth, easeChest_cm: easeChest * 100, hemTargetY, shoulderTargetY, collarY: L.collarY * scaleY + offsetY };
}

export function piecewiseY(gy: number, L: GarmentLandmarks, shoulderTarget: number, armholeTarget: number, hemTarget: number): number {
  const k1 = (shoulderTarget - armholeTarget) / (L.shoulderY - L.armpitY || 1e-9);
  const k2 = (armholeTarget - hemTarget) / (L.armpitY - L.hemY || 1e-9);
  if (gy >= L.armpitY) return armholeTarget + (gy - L.armpitY) * k1;
  return armholeTarget + (gy - L.armpitY) * k2;
}

export function applyGrade(gp: Float32Array, g: Grade, zMid: number, bodyCz: number, armholeTarget?: number): void {
  for (let i = 0; i < gp.length / 3; i++) {
    gp[i * 3] = gp[i * 3]! * g.scaleXZ;
    gp[i * 3 + 1] =
      armholeTarget === undefined
        ? gp[i * 3 + 1]! * g.scaleY + g.offsetY
        : piecewiseY(gp[i * 3 + 1]!, g.garment, g.shoulderTargetY, armholeTarget, g.hemTargetY);
    gp[i * 3 + 2] = (gp[i * 3 + 2]! - zMid) * g.scaleXZ + bodyCz;
  }
}

export function tightenCollar(gp: Float32Array, collarY: number, chestY: number, centre: [number, number], factor: number): number {
  let touched = 0;
  const span = collarY - chestY || 1e-9;
  for (let i = 0; i < gp.length / 3; i++) {
    const y = gp[i * 3 + 1]!;
    const t = (y - chestY) / span;
    if (t <= 0) continue;
    const u = Math.min(1, t);
    const w = u * u * (3 - 2 * u);
    const f = 1 + (factor - 1) * w;
    gp[i * 3] = centre[0] + (gp[i * 3]! - centre[0]) * f;
    gp[i * 3 + 2] = centre[1] + (gp[i * 3 + 2]! - centre[1]) * f;
    touched++;
  }
  return touched;
}

export function halfWidthAt(gp: Float32Array, y: number, band: number): number {
  let w = 0;
  for (let i = 0; i < gp.length / 3; i++) if (Math.abs(gp[i * 3 + 1]! - y) < band) w = Math.max(w, Math.abs(gp[i * 3]!));
  return w;
}

export function shapeToBody(
  gp: Float32Array,
  ringAt: (y: number, ang: number) => { r: number; cx: number; cz: number } | null,
  easeCirc: number,
  torsoTopY: number,
  fade: number,
): number {
  const easeR = easeCirc / (2 * Math.PI);
  const n = gp.length / 3;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { lo = Math.min(lo, gp[i * 3 + 1]!); hi = Math.max(hi, gp[i * 3 + 1]!); }
  const BANDS = 40;
  const h = (hi - lo) / BANDS || 1;
  const gR: number[][] = Array.from({ length: BANDS }, () => []);
  const tR: number[][] = Array.from({ length: BANDS }, () => []);
  for (let i = 0; i < n; i++) {
    const y = gp[i * 3 + 1]!;
    const b = Math.max(0, Math.min(BANDS - 1, Math.floor((y - lo) / h)));
    const ring = ringAt(y, Math.atan2(gp[i * 3 + 2]!, gp[i * 3]!));
    if (!ring) continue;
    const d = Math.hypot(gp[i * 3]! - ring.cx, gp[i * 3 + 2]! - ring.cz);
    if (Math.abs(gp[i * 3]!) > ring.r * 1.9) continue;
    gR[b]!.push(d);
    tR[b]!.push(ring.r + easeR);
  }
  const pct = (a: number[], q: number) => (a.length ? a.slice().sort((x, y2) => x - y2)[Math.min(a.length - 1, Math.floor(a.length * q))]! : NaN);
  const want = new Array<number>(BANDS).fill(NaN);
  for (let b = 0; b < BANDS; b++) want[b] = pct(tR[b]!, 0.5);
  let running = 0;
  for (let b = 0; b < BANDS; b++) {
    if (Number.isFinite(want[b]!)) running = Math.max(running, want[b]!);
    want[b] = running || NaN;
  }
  const factor = new Array<number>(BANDS).fill(1);
  for (let b = 0; b < BANDS; b++) {
    const g = pct(gR[b]!, 0.95), t = want[b]!;
    if (Number.isFinite(g) && Number.isFinite(t) && g > 1e-6) factor[b] = Math.min(1, t / g);
  }
  const sm = factor.map((_, b) => {
    let s2 = 0, w2 = 0;
    for (let k = -2; k <= 2; k++) {
      const j = b + k;
      if (j < 0 || j >= BANDS) continue;
      const wk = 1 / (1 + Math.abs(k));
      s2 += factor[j]! * wk; w2 += wk;
    }
    return s2 / w2;
  });
  let moved = 0;
  for (let i = 0; i < n; i++) {
    const y = gp[i * 3 + 1]!;
    const w = y >= torsoTopY ? 0 : Math.min(1, (torsoTopY - y) / fade);
    if (w <= 0) continue;
    const ring = ringAt(y, Math.atan2(gp[i * 3 + 2]!, gp[i * 3]!));
    if (!ring) continue;
    const b = Math.max(0, Math.min(BANDS - 1, Math.floor((y - lo) / h)));
    const f = 1 + (sm[b]! - 1) * w;
    if (f >= 0.999) continue;
    gp[i * 3] = ring.cx + (gp[i * 3]! - ring.cx) * f;
    gp[i * 3 + 2] = ring.cz + (gp[i * 3 + 2]! - ring.cz) * f;
    moved++;
  }
  return moved;
}
