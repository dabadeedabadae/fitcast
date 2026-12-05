import { readFileSync, writeFileSync } from 'node:fs';

interface Prepared {
  base: number[];
  index: number[];
  landmarks: Record<string, number>;
  partsIndex: { kind: string; vertices: number[]; cut?: boolean }[];
}
const [targetId, refId, outFile] = process.argv.slice(2);
if (!targetId || !refId || !outFile) throw new Error('usage: compose-outfit <target id> <reference id> <out file>');
const load = (id: string) => JSON.parse(readFileSync(`imported-body/out/outfit-${id}.json`, 'utf8')) as Prepared;
const T = load(targetId), R = load(refId);

const kindOf = (p: Prepared) => {
  const k = new Array<string>(p.base.length / 3).fill('other');
  for (const part of p.partsIndex) for (const v of part.vertices) k[v] = part.kind;
  return k;
};
const tKind = kindOf(T), rKind = kindOf(R);
const isBody = (k: string) => k === 'head' || k === 'arm_left' || k === 'arm_right';
const tp = Float64Array.from(T.base), rp = Float64Array.from(R.base);
const nT = tp.length / 3, nR = rp.length / 3;

function necklineFront(p: Prepared): number {
  const b = p.base, kind = kindOf(p), arm = p.landmarks.armpit!;
  const top = [...Array(b.length / 3).keys()].filter((i) => kind[i] === 'top');
  const zs = top.filter((i) => Math.abs(b[i * 3 + 1]! - arm) < 0.03).map((i) => b[i * 3 + 2]!);
  const zmid = (Math.min(...zs) + Math.max(...zs)) / 2;
  const front = top.filter((i) => Math.abs(b[i * 3]!) < 0.03 && b[i * 3 + 2]! > zmid);
  if (!front.length) throw new Error('cannot find the front of the neckline');
  return Math.max(...front.map((i) => b[i * 3 + 1]!));
}
const knots = (p: Prepared) => { const L = p.landmarks; return [0, L.ankle!, L.crotch!, L.armpit!, necklineFront(p), L.height!]; };
const from = knots(T), to = knots(R);
for (let i = 1; i < from.length; i++) if (!(from[i]! > from[i - 1]!) || !(to[i]! > to[i - 1]!)) throw new Error(`landmarks out of order at knot ${i}`);
const mapY = (y: number) => {
  for (let i = 1; i < from.length; i++) if (y <= from[i]! || i === from.length - 1) {
    const f = (y - from[i - 1]!) / (from[i]! - from[i - 1]!);
    return to[i - 1]! + f * (to[i]! - to[i - 1]!);
  }
  return y;
};
for (let i = 0; i < nT; i++) tp[i * 3 + 1] = mapY(tp[i * 3 + 1]!);

const reach = (p: Float64Array, n: number) => { let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(p[i * 3]!)); return m; };
const armpitY = R.landmarks.armpit!;
let s0 = 0;
for (let i = 0; i < nT; i++) if (tKind[i] === 'top' && Math.abs(tp[i * 3 + 1]! - (armpitY - 0.04)) < 0.015) s0 = Math.max(s0, Math.abs(tp[i * 3]!));
const tArms = [...Array(nT).keys()].filter((i) => tKind[i] === 'arm_left' || tKind[i] === 'arm_right');
const tCuffRaw = Math.min(...tArms.map((i) => Math.abs(tp[i * 3]!)));
const refWrist = reach(rp, nR) - 0.108 * R.landmarks.height!;
const kArm = (refWrist - s0) / (tCuffRaw - s0);
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
for (let i = 0; i < nT; i++) {
  const ax = Math.abs(tp[i * 3]!);
  if (ax <= s0) continue;
  const w = smooth(armpitY - 0.1, armpitY - 0.04, tp[i * 3 + 1]!);
  tp[i * 3] = Math.sign(tp[i * 3]!) * (ax + w * (ax - s0) * (kArm - 1));
}

const shoulderTop = (p: Float64Array, ids: number[], x: number) => {
  let m = -Infinity;
  for (const i of ids) if (Math.abs(Math.abs(p[i * 3]!) - x) < 0.015) m = Math.max(m, p[i * 3 + 1]!);
  return m;
};
const tTopIds = [...Array(nT).keys()].filter((i) => tKind[i] === 'top');
const rTopIds = [...Array(nR).keys()].filter((i) => rKind[i] === 'top');
const shoulderLift = Math.max(0, shoulderTop(rp, rTopIds, 0.15) - shoulderTop(tp, tTopIds, 0.15));
if (shoulderLift > 0.005) {
  const yTop = shoulderTop(tp, tTopIds, 0.15);
  for (const i of tTopIds) {
    const ax = Math.abs(tp[i * 3]!), y = tp[i * 3 + 1]!;
    const wy = smooth(armpitY, yTop, y);
    const wx = smooth(0.05, 0.11, ax) * (1 - smooth(s0 + 0.01, s0 + 0.11, ax));
    tp[i * 3 + 1] = y + shoulderLift * wy * wx;
  }
}

const out: number[] = [];
const outIndex: number[] = [];
const remapT = new Int32Array(nT).fill(-1);
for (let i = 0; i < nT; i++) if (!isBody(tKind[i]!)) { remapT[i] = out.length / 3; out.push(tp[i * 3]!, tp[i * 3 + 1]!, tp[i * 3 + 2]!); }
for (let t = 0; t < T.index.length; t += 3) {
  const a = remapT[T.index[t]!]!, b = remapT[T.index[t + 1]!]!, c = remapT[T.index[t + 2]!]!;
  if (a >= 0 && b >= 0 && c >= 0) outIndex.push(a, b, c);
}

const centroid = (p: Float64Array, ids: number[]) => {
  const c = [0, 0, 0];
  for (const i of ids) for (let k = 0; k < 3; k++) c[k]! += p[i * 3 + k]!;
  return c.map((v) => v / Math.max(ids.length, 1));
};
const neckY = R.landmarks.neck_base!;
const collar = [...Array(nT).keys()].filter((i) => !isBody(tKind[i]!) && Math.abs(tp[i * 3 + 1]! - neckY) < 0.03 && Math.abs(tp[i * 3]!) < 0.1);
const rNeck = [...Array(nR).keys()].filter((i) => rKind[i] === 'head' && Math.abs(rp[i * 3 + 1]! - neckY) < 0.03);
if (!collar.length || !rNeck.length) throw new Error('cannot find the collar or the reference neck');
const frontOf = (p: Float64Array, ids: number[]) => Math.max(...ids.filter((i) => Math.abs(p[i * 3]!) < 0.04).map((i) => p[i * 3 + 2]!));
const tHead = [...Array(nT).keys()].filter((i) => tKind[i] === 'head');
const tHeadBottom = Math.min(...tHead.map((i) => tp[i * 3 + 1]!));
const tThroat = tHead.filter((i) => tp[i * 3 + 1]! < tHeadBottom + 0.015);
const refBottom0 = Math.min(...[...Array(nR).keys()].filter((i) => rKind[i] === 'head').map((i) => rp[i * 3 + 1]!));
const rThroat = [...Array(nR).keys()].filter((i) => rKind[i] === 'head' && rp[i * 3 + 1]! < refBottom0 + 0.015);
if (!tThroat.length || !rThroat.length) throw new Error('cannot find the throat of the outfit head or of the reference');
const headWasCut = T.partsIndex.some((p) => p.kind === 'head' && p.cut);
const collarFront = [...Array(nT).keys()].filter((i) => !isBody(tKind[i]!) && tKind[i] !== 'bottom' && tp[i * 3 + 1]! > neckY - 0.04 && tp[i * 3 + 1]! < neckY + 0.01);
const headShift = [0, 0, headWasCut ? frontOf(tp, collarFront) - 0.01 - frontOf(rp, rThroat) : frontOf(tp, tThroat) - frontOf(rp, rThroat)];
void centroid(tp, collar); void rNeck;
const refHeadIds = [...Array(nR).keys()].filter((i) => rKind[i] === 'head');
const refHeadBottom = Math.min(...refHeadIds.map((i) => rp[i * 3 + 1]!));
let collarTop = -Infinity;
for (let i = 0; i < nT; i++) if (!isBody(tKind[i]!) && tKind[i] !== 'bottom' && Math.abs(tp[i * 3]!) < 0.09) collarTop = Math.max(collarTop, tp[i * 3 + 1]!);
const neckBottomTarget = Math.min(refHeadBottom, collarTop - 0.03);
const flareTop = refHeadBottom + 0.06;
const rNeckRing = refHeadIds.filter((i) => rp[i * 3 + 1]! >= refHeadBottom + 0.06 && rp[i * 3 + 1]! < refHeadBottom + 0.09);
const neckCz = (Math.max(...rNeckRing.map((i) => rp[i * 3 + 2]!)) + Math.min(...rNeckRing.map((i) => rp[i * 3 + 2]!))) / 2;
const collarRim = [...Array(nT).keys()].filter((i) => !isBody(tKind[i]!) && tKind[i] === 'top' && Math.abs(tp[i * 3]!) < 0.12 && tp[i * 3 + 1]! > collarTop - 0.025);
const rimR = collarRim.map((i) => Math.hypot(tp[i * 3]!, tp[i * 3 + 2]! - (neckCz + headShift[2]!))).sort((p, q) => p - q);
const collarFitR = Math.min(0.09, Math.max(0.06, (rimR[rimR.length >> 1] ?? 0.065) - 0.005));
const naturalNeckR = Math.max(0.04, Math.min(collarFitR, Math.max(...rNeckRing.map((i) => Math.hypot(rp[i * 3]!, rp[i * 3 + 2]! - neckCz)))));
const NECK_R = naturalNeckR;
const collarTopRef = Math.min(flareTop - 0.01, collarTop);
let backCover = -Infinity;
for (let i = 0; i < nT; i++) if (!isBody(tKind[i]!) && tKind[i] === 'top' && Math.abs(tp[i * 3]!) < 0.12 && tp[i * 3 + 2]! < neckCz) backCover = Math.max(backCover, tp[i * 3 + 1]!);
const tuckFlare = backCover < flareTop;
let tucked = 0;
const tuckedZ = new Map<number, number>();
const neckLowered = refHeadBottom - neckBottomTarget;

const cuffX: Record<string, number> = {};
for (const side of ['arm_left', 'arm_right']) {
  const ids = [...Array(nT).keys()].filter((i) => tKind[i] === side);
  if (!ids.length) throw new Error(`target has no ${side}`);
  cuffX[side] = Math.min(...ids.map((i) => Math.abs(tp[i * 3]!)));
}
const handShift: Record<string, number[]> = {};
for (const side of ['arm_left', 'arm_right']) {
  const x0 = cuffX[side]!;
  const sgn = side === 'arm_left' ? 1 : -1;
  const sleeve = [...Array(nT).keys()].filter((i) => !isBody(tKind[i]!) && tp[i * 3]! * sgn > x0 - 0.03 && tp[i * 3]! * sgn <= x0 + 0.005);
  const rArm = [...Array(nR).keys()].filter((i) => rKind[i] === side && Math.abs(Math.abs(rp[i * 3]!) - x0) < 0.02);
  handShift[side] = sleeve.length && rArm.length
    ? [0, centroid(tp, sleeve)[1]! - centroid(rp, rArm)[1]!, centroid(tp, sleeve)[2]! - centroid(rp, rArm)[2]!]
    : [0, 0, 0];
}

{
  const c = (cuffX.arm_left! + cuffX.arm_right!) / 2;
  cuffX.arm_left = c; cuffX.arm_right = c;
  const L = handShift.arm_left!, Rt = handShift.arm_right!;
  const avg = [0, (L[1]! + Rt[1]!) / 2, (L[2]! + Rt[2]!) / 2];
  handShift.arm_left = avg; handShift.arm_right = avg;
}
const cutOf = (k: string) => cuffX[k]! - 0.015;
const beyond = (i: number) => {
  const k = rKind[i]!;
  return k === 'head' || (k === 'arm_left' && Math.abs(rp[i * 3]!) > cutOf(k));
};
const keep = new Uint8Array(nR);
for (let t = 0; t < R.index.length; t += 3) {
  const tri = [R.index[t]!, R.index[t + 1]!, R.index[t + 2]!];
  if (tri.some(beyond) && tri.every((v) => rKind[v] === rKind[tri[0]!])) for (const v of tri) keep[v] = 1;
}
const remapR = new Int32Array(nR).fill(-1);
const remapMirror = new Int32Array(nR).fill(-1);
let pulled = 0;
for (let i = 0; i < nR; i++) {
  if (!keep[i]) continue;
  const k = rKind[i]!;
  const shift = k === 'head' ? headShift : handShift.arm_left!;
  let x = rp[i * 3]!;
  if (k !== 'head' && Math.abs(x) < cutOf(k)) { x = Math.sign(x) * (cutOf(k) - (cutOf(k) - Math.abs(x)) * 0.15); pulled++; }
  let y = rp[i * 3 + 1]! + shift[1]!;
  const z = rp[i * 3 + 2]! + shift[2]!;
  if (k === 'head' && neckLowered > 0 && rp[i * 3 + 1]! < refHeadBottom + 0.015) y -= neckLowered;
  if (k === 'head' && tuckFlare && rp[i * 3 + 1]! < flareTop) {
    const yRef = rp[i * 3 + 1]!;
    const tt = Math.min(1, Math.max(0, (yRef - collarTopRef) / (flareTop - collarTopRef)));
    const allowed = NECK_R + (naturalNeckR - NECK_R) * tt * tt * (3 - 2 * tt);
    const dx = x, dz = rp[i * 3 + 2]! - neckCz, r = Math.hypot(dx, dz);
    if (r > allowed) { x = (dx / r) * allowed; tuckedZ.set(i, neckCz + (dz / r) * allowed); tucked++; }
  }
  remapR[i] = out.length / 3;
  out.push(x + shift[0]!, y, tuckedZ.has(i) ? tuckedZ.get(i)! + shift[2]! : z);
  if (k === 'arm_left') { remapMirror[i] = out.length / 3; out.push(-(x + shift[0]!), y, z); }
}
for (let t = 0; t < R.index.length; t += 3) {
  const tri = [R.index[t]!, R.index[t + 1]!, R.index[t + 2]!];
  const a = remapR[tri[0]!]!, b = remapR[tri[1]!]!, c = remapR[tri[2]!]!;
  if (a < 0 || b < 0 || c < 0) continue;
  outIndex.push(a, b, c);
  if (rKind[tri[0]!] === 'arm_left') outIndex.push(remapMirror[tri[0]!]!, remapMirror[tri[2]!]!, remapMirror[tri[1]!]!);
}
let cuffsTightened = 0;
for (const side of [1, -1]) {
  const sleeve = [...Array(nT).keys()].filter((i) => remapT[i]! >= 0 && tKind[i] === 'top' && tp[i * 3]! * side > 0);
  const P = (i: number) => remapT[i]! * 3;
  const end = Math.max(...sleeve.map((i) => out[P(i)]! * side));
  const ringIds = sleeve.filter((i) => out[P(i)]! * side > end - 0.025);
  if (!ringIds.length) continue;
  const cy = ringIds.reduce((a, i) => a + out[P(i) + 1]!, 0) / ringIds.length, cz = ringIds.reduce((a, i) => a + out[P(i) + 2]!, 0) / ringIds.length;
  const opening = Math.max(...ringIds.map((i) => Math.hypot(out[P(i) + 1]! - cy, out[P(i) + 2]! - cz)));
  const handVerts: number[] = [];
  for (let i = 0; i < nR; i++) {
    const m = side > 0 ? remapR[i]! : remapMirror[i]!;
    if (m >= 0 && rKind[i] === 'arm_left' && out[m * 3]! * side > end - 0.01 && out[m * 3]! * side < end + 0.015) handVerts.push(m);
  }
  if (!handVerts.length) continue;
  const wrist = Math.max(...handVerts.map((m) => Math.hypot(out[m * 3 + 1]! - cy, out[m * 3 + 2]! - cz)));
  if (opening <= wrist * 1.4) continue;
  const target = wrist * 1.2;
  for (const i of sleeve) {
    const q = P(i), d = end - out[q]! * side;
    if (d > 0.06) continue;
    const w = 1 - d / 0.06;
    const dy = out[q + 1]! - cy, dz = out[q + 2]! - cz, r = Math.hypot(dy, dz);
    if (r <= target) continue;
    const k = 1 - w * w * (3 - 2 * w) * (1 - target / r);
    out[q + 1] = cy + dy * k; out[q + 2] = cz + dz * k;
    cuffsTightened++;
  }
}

let collarTightened = 0;
if (tuckFlare) {
  const czOut = neckCz + headShift[2]!;
  const hugR = NECK_R + 0.008;
  const rimIds = [...Array(nT).keys()].filter((i) => remapT[i]! >= 0 && tKind[i] === 'top' && Math.abs(tp[i * 3]!) < 0.14 && tp[i * 3 + 1]! > collarTop - 0.03);
  const rr = (i: number) => { const q = remapT[i]! * 3; return Math.hypot(out[q]!, out[q + 2]! - czOut); };
  if (rimIds.length && Math.max(...rimIds.map(rr)) > NECK_R * 1.15) {
    for (const i of rimIds) {
      const q = remapT[i]! * 3;
      const r = rr(i);
      if (r <= hugR) continue;
      const w = Math.min(1, Math.max(0, 1 - (collarTop - tp[i * 3 + 1]!) / 0.03));
      const k = 1 - w * w * (3 - 2 * w) * (1 - hugR / r);
      out[q] = out[q]! * k; out[q + 2] = czOut + (out[q + 2]! - czOut) * k;
      collarTightened++;
    }
  }
}

const fixed: number[] = [];
for (let i = 0; i < nR; i++) { if (remapR[i]! >= 0) fixed.push(remapR[i]!); if (remapMirror[i]! >= 0) fixed.push(remapMirror[i]!); }
writeFileSync(outFile, JSON.stringify({ base: out.map((v) => Number(v.toFixed(6))), index: outIndex, fixed }));
console.log(JSON.stringify({
  target: targetId, reference: refId, vertices: out.length / 3, triangles: outIndex.length / 3,
  armSpanScale: Number(kArm.toFixed(3)), shoulderLift_cm: Number((shoulderLift * 100).toFixed(1)), collarVerticesTightened: collarTightened, neckTuckRadius_cm: Number((NECK_R * 100).toFixed(1)), collarFitRadius_cm: Number((collarFitR * 100).toFixed(1)), cuffVerticesTightened: cuffsTightened, backCover_cm: Number((backCover * 100).toFixed(1)), neckFlareTucked: tucked, necklineFront_cm: [Number((from[4]! * 100).toFixed(1)), Number((to[4]! * 100).toFixed(1))], headAnchor: headWasCut ? 'neckline' : 'own-throat', headShiftZ_cm: Number((headShift[2]! * 100).toFixed(1)), collarTop_cm: Number((collarTop * 100).toFixed(1)), neckLowered_cm: Number((neckLowered * 100).toFixed(1)), headShift_cm: headShift.map((v) => Number((v * 100).toFixed(1))),
  cuffX_cm: Object.fromEntries(Object.entries(cuffX).map(([k, v]) => [k, Number((v * 100).toFixed(1))])),
  verticesPulledInsideCuff: pulled,
}));
