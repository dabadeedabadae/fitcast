import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const [file, id, baseId, layerArg] = process.argv.slice(2);
if (!file || !id || !baseId) throw new Error('usage: garment-source <mesh> <id> <base id> [top|bottom]');
const layer = (layerArg ?? 'top') as 'top' | 'bottom';
const EASE = Number(process.env.IB_EASE ?? 1.06);

async function load(path: string): Promise<THREE.BufferGeometry> {
  const buf = readFileSync(path);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  let root: THREE.Object3D;
  if (/\.fbx$/i.test(path)) root = new FBXLoader().parse(ab, '');
  else if (/\.obj$/i.test(path)) root = new OBJLoader().parse(buf.toString('utf8'));
  else root = (await new Promise<{ scene: THREE.Object3D }>((res, rej) => new GLTFLoader().parse(ab, '', res, rej))).scene;
  root.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    parts.push(g.index ? g : (g.setIndex([...Array(g.attributes.position!.count).keys()]), g));
  });
  if (!parts.length) throw new Error(`${path}: no mesh`);
  const pos: number[] = [], idx: number[] = [];
  for (const g of parts) {
    const off = pos.length / 3;
    pos.push(...(g.attributes.position!.array as ArrayLike<number>));
    for (const v of g.index!.array as ArrayLike<number>) idx.push(v + off);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return mergeVertices(geo, 1e-6);
}

interface Prepared { base: number[]; index: number[]; landmarks: Record<string, number>; partsIndex: { kind: string; vertices: number[] }[] }
const B = JSON.parse(readFileSync(`imported-body/out/outfit-${baseId}.json`, 'utf8')) as Prepared;
const bKind = new Array<string>(B.base.length / 3).fill('other');
for (const p of B.partsIndex) for (const v of p.vertices) bKind[v] = p.kind;

function sectionY(pos: ArrayLike<number>, index: ArrayLike<number>, y: number, keep: (v: number) => boolean) {
  const xs: number[] = [], zs: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const v = [index[t]!, index[t + 1]!, index[t + 2]!];
    if (!v.every(keep)) continue;
    for (let e = 0; e < 3; e++) {
      const a = v[e]! * 3, b = v[(e + 1) % 3]! * 3;
      if ((pos[a + 1]! - y) * (pos[b + 1]! - y) > 0 || pos[a + 1] === pos[b + 1]) continue;
      const f = (y - pos[a + 1]!) / (pos[b + 1]! - pos[a + 1]!);
      xs.push(pos[a]! + f * (pos[b]! - pos[a]!)); zs.push(pos[a + 2]! + f * (pos[b + 2]! - pos[a + 2]!));
    }
  }
  return { xs, zs };
}
const trunkHalf = (pos: ArrayLike<number>, index: ArrayLike<number>, y: number, keep: (v: number) => boolean, limit: number) => {
  const { xs } = sectionY(pos, index, y, keep);
  const t = xs.map(Math.abs).filter((x) => x < limit);
  return t.length ? Math.max(...t) : NaN;
};

const geo = await load(file);
let p = Float64Array.from(geo.attributes.position!.array as ArrayLike<number>);
let index = Array.from(geo.index!.array as ArrayLike<number>);
let strayVertices = 0;
{
  const nv = p.length / 3, par = Int32Array.from({ length: nv }, (_, i) => i);
  const find = (x: number): number => { while (par[x] !== x) { par[x] = par[par[x]!]!; x = par[x]!; } return x; };
  for (let t = 0; t < index.length; t += 3) { par[find(index[t]!)] = find(index[t + 1]!); par[find(index[t + 1]!)] = find(index[t + 2]!); }
  const comps = new Map<number, number[]>();
  for (let i = 0; i < nv; i++) { const r = find(i); let c = comps.get(r); if (!c) comps.set(r, (c = [])); c.push(i); }
  let H = 0, yLo = 0; { let lo = Infinity, hi = -Infinity; for (let i = 0; i < nv; i++) { lo = Math.min(lo, p[i * 3 + 1]!); hi = Math.max(hi, p[i * 3 + 1]!); } H = hi - lo; yLo = lo; }
  const drop = new Uint8Array(nv);
  const details = process.env.IB_DROP_DETAILS === '1';
  for (const vs of comps.values()) {
    const ys = vs.map((v) => p[v * 3 + 1]!), yMin = Math.min(...ys);
    const ring = details && vs.length < 0.8 * nv && yMin > yLo + 0.85 * H;
    if (vs.length > (details ? 200 : 8) && !ring) continue;
    const ext = [0, 1, 2].map((k) => Math.max(...vs.map((v) => p[v * 3 + k]!)) - Math.min(...vs.map((v) => p[v * 3 + k]!)));
    const xs = vs.map((v) => p[v * 3]!), onCentre = Math.min(...xs) < 0.002 * H && Math.max(...xs) > -0.002 * H;
    if (ring && onCentre) { for (const v of vs) drop[v] = 1; strayVertices += vs.length; continue; }
    if ((vs.length <= 8 && Math.max(...ext) > 0.25 * H) || (details && onCentre && Math.max(...ext) < 0.08 * H)) { for (const v of vs) drop[v] = 1; strayVertices += vs.length; }
  }
  if (strayVertices) {
    const out: number[] = [];
    for (let t = 0; t < index.length; t += 3) if (!drop[index[t]!] && !drop[index[t + 1]!] && !drop[index[t + 2]!]) out.push(index[t]!, index[t + 1]!, index[t + 2]!);
    index = out;
    const keep = index[0]!;
    for (let i = 0; i < nv; i++) if (drop[i]) for (let k = 0; k < 3; k++) p[i * 3 + k] = p[keep * 3 + k]!;
  }
}
let capFaces = 0;
if (layer === 'top') {
  let xl = Infinity, xh = -Infinity;
  for (let i = 0; i < p.length; i += 3) { xl = Math.min(xl, p[i]!); xh = Math.max(xh, p[i]!); }
  const band = (xh - xl) * Number(process.env.IB_CUFF_CUT ?? 0.04);
  const keep: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const v = [index[t]!, index[t + 1]!, index[t + 2]!];
    if (v.some((q) => p[q * 3]! > xh - band || p[q * 3]! < xl + band)) { capFaces++; continue; }
    keep.push(...v);
  }
  const remap = new Int32Array(p.length / 3).fill(-1), q: number[] = [];
  index = keep.map((v) => { if (remap[v] === -1) { remap[v] = q.length / 3; q.push(p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!); } return remap[v]!; });
  p = Float64Array.from(q);
}
let hemFaces = 0, deepFaces = 0;
const hemCut = Number(process.env.IB_HEM_CUT ?? 0);
if (layer === 'top' && hemCut > 0) {
  let yl = Infinity, yh = -Infinity, xl = Infinity, xh = -Infinity, zl = Infinity, zh = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    xl = Math.min(xl, p[i]!); xh = Math.max(xh, p[i]!); yl = Math.min(yl, p[i + 1]!); yh = Math.max(yh, p[i + 1]!); zl = Math.min(zl, p[i + 2]!); zh = Math.max(zh, p[i + 2]!);
  }
  const lim = yl + (yh - yl) * hemCut, ox = (xl + xh) / 2, oz = (zl + zh) / 2;
  const HB = 50, AB = 32, IN_MARGIN = 0.012;
  const contour = new Float64Array(HB * AB);
  const hb = (y: number) => Math.min(HB - 1, Math.max(0, Math.floor(((y - yl) / (yh - yl)) * HB)));
  const ab = (x: number, z: number) => ((Math.floor(((Math.atan2(z - oz, x - ox) + Math.PI) / (2 * Math.PI)) * AB) % AB) + AB) % AB;
  const addContour = (x: number, y: number, z: number) => {
    const h = hb(y), a = ab(x, z), r = Math.hypot(x - ox, z - oz);
    for (const dh of [-1, 0, 1]) {
      const hh = h + dh;
      if (hh >= 0 && hh < HB) contour[hh * AB + a] = Math.max(contour[hh * AB + a]!, r);
    }
  };
  for (let i = 0; i < p.length; i += 3) addContour(p[i]!, p[i + 1]!, p[i + 2]!);
  const step = (yh - yl) / HB / 2;
  for (let t = 0; t < index.length; t += 3) for (let e = 0; e < 3; e++) {
    const A = index[t + e]! * 3, Bv = index[t + (e + 1) % 3]! * 3;
    const len = Math.hypot(p[Bv]! - p[A]!, p[Bv + 1]! - p[A + 1]!, p[Bv + 2]! - p[A + 2]!), m = Math.ceil(len / step);
    for (let j = 1; j < m; j++) { const f = j / m; addContour(p[A]! + f * (p[Bv]! - p[A]!), p[A + 1]! + f * (p[Bv + 1]! - p[A + 1]!), p[A + 2]! + f * (p[Bv + 2]! - p[A + 2]!)); }
  }
  const contourAt = (y: number, x: number, z: number) => {
    const h = hb(y), a0 = ab(x, z);
    let m = 0;
    for (let d = -2; d <= 2; d++) m = Math.max(m, contour[h * AB + ((a0 + d + AB) % AB)]!);
    return m;
  };
  const deepLim = yl + (yh - yl) * Number(process.env.IB_DEEP_CUT ?? 0);
  const deepX = Number(process.env.IB_DEEP_X ?? Infinity);
  const rayHits = (skip: number, x: number, y: number, z: number, dx: number, dz: number) => {
    for (let t = 0; t < index.length; t += 3) {
      if (t === skip) continue;
      const A = index[t]! * 3, Bv = index[t + 1]! * 3, Cv = index[t + 2]! * 3;
      const e1 = [p[Bv]! - p[A]!, p[Bv + 1]! - p[A + 1]!, p[Bv + 2]! - p[A + 2]!], e2 = [p[Cv]! - p[A]!, p[Cv + 1]! - p[A + 1]!, p[Cv + 2]! - p[A + 2]!];
      const h = [-dz * e2[1]!, dz * e2[0]! - dx * e2[2]!, dx * e2[1]!];
      const det = e1[0]! * h[0]! + e1[1]! * h[1]! + e1[2]! * h[2]!;
      if (Math.abs(det) < 1e-12) continue;
      const f = 1 / det, sv = [x - p[A]!, y - p[A + 1]!, z - p[A + 2]!];
      const u = f * (sv[0]! * h[0]! + sv[1]! * h[1]! + sv[2]! * h[2]!);
      if (u < 0 || u > 1) continue;
      const q = [sv[1]! * e1[2]! - sv[2]! * e1[1]!, sv[2]! * e1[0]! - sv[0]! * e1[2]!, sv[0]! * e1[1]! - sv[1]! * e1[0]!];
      const w = f * (dx * q[0]! + dz * q[2]!);
      if (w < 0 || u + w > 1) continue;
      if (f * (e2[0]! * q[0]! + e2[1]! * q[1]! + e2[2]! * q[2]!) > 0.002) return true;
    }
    return false;
  };
  const covered = (t: number, x: number, y: number, z: number) => {
    const r = Math.hypot(x - ox, z - oz) || 1, ux = (x - ox) / r, uz = (z - oz) / r;
    return rayHits(t, x, y, z, ux, uz) || (rayHits(t, x, y, z, -uz, ux) && rayHits(t, x, y, z, uz, -ux));
  };
  const keep: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t]!, index[t + 1]!, index[t + 2]!];
    if ((p[a * 3 + 1]! + p[b * 3 + 1]! + p[c * 3 + 1]!) / 3 < lim) {
      const u = [0, 1, 2].map((k) => p[b * 3 + k]! - p[a * 3 + k]!), w = [0, 1, 2].map((k) => p[c * 3 + k]! - p[a * 3 + k]!);
      const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
      const len = Math.hypot(n[0]!, n[1]!, n[2]!);
      const cx = (p[a * 3]! + p[b * 3]! + p[c * 3]!) / 3 - ox, cy = (p[a * 3 + 1]! + p[b * 3 + 1]! + p[c * 3 + 1]!) / 3, cz = (p[a * 3 + 2]! + p[b * 3 + 2]! + p[c * 3 + 2]!) / 3 - oz;
      const r = Math.hypot(cx, cz) || 1;
      const inward = (n[0]! * cx + n[2]! * cz) / (r * len) < -0.3;
      const inside = Math.hypot(cx, cz) < contourAt(cy, cx + ox, cz + oz) - IN_MARGIN;
      if ((Math.abs(n[1]!) > 0.6 * len || inward) && inside && covered(t, cx + ox, cy, cz + oz)) { hemFaces++; continue; }
    }
    if (deepLim > yl && [a, b, c].every((v) => Math.abs(p[v * 3]! - ox) < deepX) && [a, b, c].some((v) => p[v * 3 + 1]! < deepLim && Math.hypot(p[v * 3]! - ox, p[v * 3 + 2]! - oz) < contourAt(p[v * 3 + 1]!, p[v * 3]!, p[v * 3 + 2]!) - 0.03)
      && covered(t, (p[a * 3]! + p[b * 3]! + p[c * 3]!) / 3, (p[a * 3 + 1]! + p[b * 3 + 1]! + p[c * 3 + 1]!) / 3, (p[a * 3 + 2]! + p[b * 3 + 2]! + p[c * 3 + 2]!) / 3)) { deepFaces++; continue; }
    keep.push(a, b, c);
  }
  if (hemFaces || deepFaces) {
    const remap = new Int32Array(p.length / 3).fill(-1), q: number[] = [];
    index = keep.map((v) => { if (remap[v] === -1) { remap[v] = q.length / 3; q.push(p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!); } return remap[v]!; });
    p = Float64Array.from(q);
  }
}
let zeroFaces = 0;
{
  const keep: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3];
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-10) { zeroFaces++; continue; }
    keep.push(index[t]!, index[t + 1]!, index[t + 2]!);
  }
  index = keep;
}
for (let round = 0; round < Number(process.env.IB_SUBDIV ?? 1); round++) {
  const pts = Array.from(p), mid = new Map<string, number>(), out: number[] = [];
  const m = (a: number, b: number) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    let v = mid.get(key);
    if (v === undefined) { v = pts.length / 3; for (let k = 0; k < 3; k++) pts.push((pts[a * 3 + k]! + pts[b * 3 + k]!) / 2); mid.set(key, v); }
    return v;
  };
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]!, b = index[t + 1]!, c = index[t + 2]!, ab = m(a, b), bc = m(b, c), ca = m(c, a);
    out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  p = Float64Array.from(pts); index = out;
}
const n = p.length / 3;
const bbox = () => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, p[i * 3 + k]!); hi[k] = Math.max(hi[k]!, p[i * 3 + k]!); }
  return { lo, hi };
};

let { lo, hi } = bbox();
const span = [0, 1, 2].map((k) => hi[k]! - lo[k]!);
if (layer === 'top' && !(span[0]! >= span[1]! * 0.85 && span[1]! >= span[2]! && span[0]! >= span[2]!)) {
  throw new Error(`unexpected orientation, bbox ${span.map((s) => s.toFixed(3))} — expected x (sleeves) ≥ y ≥ z`);
}
for (let i = 0; i < n; i++) { p[i * 3] -= (lo[0]! + hi[0]!) / 2; p[i * 3 + 2] -= (lo[2]! + hi[2]!) / 2; p[i * 3 + 1] -= lo[1]!; }
({ lo, hi } = bbox());
const all = () => true;
const H0 = hi[1]!;
const hemHalf = trunkHalf(p, index, H0 * 0.1, all, Infinity);
const limit = hemHalf * 1.35;
let rootY = Infinity;
for (let i = 0; i < n; i++) { const ax = Math.abs(p[i * 3]!); if (ax > limit && ax < limit * 1.6) rootY = Math.min(rootY, p[i * 3 + 1]!); }
if (!Number.isFinite(rootY)) throw new Error('no sleeve root found');
const neckTop = (front: boolean) => { let m = -Infinity; for (let i = 0; i < n; i++) if (Math.abs(p[i * 3]!) < 0.15 * hemHalf && (p[i * 3 + 2]! > 0) === front) m = Math.max(m, p[i * 3 + 1]!); return m; };
let flipped = false;
if (layer === 'top' && neckTop(true) > neckTop(false)) {
  for (let i = 0; i < n; i++) { p[i * 3] = -p[i * 3]!; p[i * 3 + 2] = -p[i * 3 + 2]!; }
  flipped = true;
}

const bArm = B.landmarks.armpit!;
const bTop = (v: number) => bKind[v] === layer;
const bHalf: number[] = [], sHalf: number[] = [];
const sScaleGuess = (bArm - B.landmarks.topHem!) / (rootY - 0);
for (const d of [0.05, 0.075, 0.1, 0.12]) {
  bHalf.push(trunkHalf(B.base, B.index, bArm - d, bTop, 0.3));
  sHalf.push(trunkHalf(p, index, rootY - d / sScaleGuess, all, limit));
}
const med = (a: number[]) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s[s.length >> 1]!; };
const k = (med(bHalf) * EASE) / med(sHalf);
for (let i = 0; i < p.length; i++) p[i] *= k;
const dy = bArm - rootY * k;
for (let i = 0; i < n; i++) p[i * 3 + 1] += dy;
const zMid = (pos: ArrayLike<number>, idx: ArrayLike<number>, keep: (v: number) => boolean) => {
  const mids: number[] = [];
  for (const d of [0.05, 0.08, 0.11]) {
    const s = sectionY(pos, idx, bArm - d, keep);
    const zs = s.zs.filter((_, j) => Math.abs(s.xs[j]!) < 0.06);
    if (zs.length >= 2) mids.push((Math.min(...zs) + Math.max(...zs)) / 2);
  }
  return med(mids);
};
const dz = zMid(B.base, B.index, bTop) - zMid(p, index, all);
for (let i = 0; i < n; i++) p[i * 3 + 2] += dz;
let shoulderFit = 1;
if (layer === 'top' && process.env.IB_SHOULDER_FIT !== '0') {
  const SHOULDER_ALLOW = 0.01;
  const shoulderY = (pos: ArrayLike<number>, keep: (v: number) => boolean, count: number) => {
    let m = -Infinity;
    for (let i = 0; i < count; i++) if (keep(i) && Math.abs(pos[i * 3]!) >= 0.14 && Math.abs(pos[i * 3]!) < 0.21) m = Math.max(m, pos[i * 3 + 1]!);
    return m;
  };
  const bSh = shoulderY(B.base, bTop, B.base.length / 3), gSh = shoulderY(p, all, n);
  if (Number.isFinite(bSh) && Number.isFinite(gSh) && gSh > bSh + SHOULDER_ALLOW) {
    shoulderFit = (bSh + SHOULDER_ALLOW - bArm) / (gSh - bArm);
    for (let i = 0; i < n; i++) {
      const y = p[i * 3 + 1]!;
      if (y <= bArm) continue;
      const ax = Math.abs(p[i * 3]!), w = ax <= 0.2 ? 1 : ax >= 0.3 ? 0 : 1 - ((ax - 0.2) / 0.1) ** 2 * (3 - 2 * (ax - 0.2) / 0.1);
      p[i * 3 + 1] = bArm + (y - bArm) * (1 - w * (1 - shoulderFit));
    }
  }
}

let sleeveShift = 0, cuffClamped = 0;
if (layer === 'top') {
  const sectionX = (pos: ArrayLike<number>, idx: ArrayLike<number>, x: number, keep: (v: number) => boolean) => {
    const ys: number[] = [], zs: number[] = [];
    for (let t = 0; t < idx.length; t += 3) {
      const v = [idx[t]!, idx[t + 1]!, idx[t + 2]!];
      if (!v.every(keep)) continue;
      for (let e = 0; e < 3; e++) {
        const a = v[e]! * 3, b = v[(e + 1) % 3]! * 3;
        if ((pos[a]! - x) * (pos[b]! - x) > 0 || pos[a] === pos[b]) continue;
        const f = (x - pos[a]!) / (pos[b]! - pos[a]!);
        ys.push(pos[a + 1]! + f * (pos[b + 1]! - pos[a + 1]!)); zs.push(pos[a + 2]! + f * (pos[b + 2]! - pos[a + 2]!));
      }
    }
    return ys.length >= 3 ? [(Math.min(...ys) + Math.max(...ys)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2] : null;
  };
  const armpitHalf = trunkHalf(p, index, bArm - 0.04, all, 0.3);
  const reachG = Math.max(...Array.from({ length: n }, (_, i) => Math.abs(p[i * 3]!)));
  for (const side of [1, -1]) {
    const arm = side > 0 ? 'arm_left' : 'arm_right';
    const shift = new Map<number, [number, number]>();
    for (let cm = Math.ceil(armpitHalf * 100); cm <= Math.floor(reachG * 100); cm++) {
      const g = sectionX(p, index, side * cm / 100, () => true);
      const b = sectionX(B.base, B.index, side * cm / 100, (v) => bKind[v] === arm || (bKind[v] === 'top' && Math.abs(B.base[v * 3]!) > 0.2));
      if (g && b) shift.set(cm, [b[0]! - g[0]!, b[1]! - g[1]!]);
    }
    if (process.env.IB_DEBUG) console.error("shift", side, [...shift].map(([c, s]) => `${c}:${(s[0]! * 100).toFixed(1)},${(s[1]! * 100).toFixed(1)}`).join(" "));
    const ss = [...shift].filter(([cm]) => cm >= armpitHalf * 100 + 8 && cm <= 60).map(([, s]) => s);
    if (!ss.length) continue;
    const medOf = (k: number) => { const v = ss.map((s) => s[k]!).sort((a, b) => a - b); return v[v.length >> 1]!; };
    const s = [medOf(0), medOf(1)];
    for (let i = 0; i < n; i++) {
      const ax = p[i * 3]! * side;
      if (ax <= armpitHalf) continue;
      const w = Math.min(1, (ax - armpitHalf) / 0.06);
      p[i * 3 + 1] += w * s[0]!; p[i * 3 + 2] += w * s[1]!;
    }
    sleeveShift = Math.max(sleeveShift, Math.hypot(s[0]!, s[1]!));
    const end = Math.max(...Array.from({ length: n }, (_, i) => p[i * 3]! * side));
    const slices = new Map<number, number[]>();
    const cy = new Map<number, [number, number]>();
    for (let i = 0; i < n; i++) {
      const ax = p[i * 3]! * side;
      if (ax < armpitHalf + 0.12) continue;
      const cm = Math.round(ax * 100);
      (slices.get(cm) ?? slices.set(cm, []).get(cm)!).push(i);
    }
    for (const [cm, vs] of slices) {
      const ys = vs.map((i) => p[i * 3 + 1]!), zs = vs.map((i) => p[i * 3 + 2]!);
      const c: [number, number] = [(Math.min(...ys) + Math.max(...ys)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
      cy.set(cm, c);
      const rs = vs.map((i) => Math.hypot(p[i * 3 + 1]! - c[0], p[i * 3 + 2]! - c[1])).sort((a, b) => a - b);
      const lim = rs[rs.length >> 1]! * 1.3, low = rs[rs.length >> 1]! * 0.9;
      for (const i of vs) {
        const r = Math.hypot(p[i * 3 + 1]! - c[0], p[i * 3 + 2]! - c[1]);
        if (r > lim || (r < low && r > 1e-6)) { const k = (r > lim ? lim : low) / r; p[i * 3 + 1] = c[0] + (p[i * 3 + 1]! - c[0]) * k; p[i * 3 + 2] = c[1] + (p[i * 3 + 2]! - c[1]) * k; cuffClamped++; }
      }
    }
  }
}

({ lo, hi } = bbox());
const out: Prepared = {
  base: Array.from(p, (v) => Number(v.toFixed(6))),
  index,
  landmarks: { ...B.landmarks },
  partsIndex: [{ kind: layer, vertices: [...Array(n).keys()] }],
  prealigned: baseId,
} as Prepared & { prealigned: string };
writeFileSync(`imported-body/out/outfit-${id}.json`, JSON.stringify(out));
console.log(JSON.stringify({
  id, source: file.split("/").pop(), cuffFacesCut: capFaces, hemFacesCut: hemFaces, strayVertices, shoulderFit: Number(shoulderFit.toFixed(3)), deepFacesCut: deepFaces, zeroAreaFacesDropped: zeroFaces, vertices: n, triangles: index.length / 3, flipped, scale: Number(k.toFixed(4)), sleeveCentred_cm: Number((sleeveShift * 100).toFixed(1)), cuffVerticesClamped: cuffClamped,
  hem_cm: Number((lo[1]! * 100).toFixed(1)), top_cm: Number((hi[1]! * 100).toFixed(1)), reach_cm: Number((hi[0]! * 100).toFixed(1)),
  trunkHalf_cm: { base: Number((med(bHalf) * 100).toFixed(1)), garment: Number((med(sHalf) * k * 100).toFixed(1)) },
}));
