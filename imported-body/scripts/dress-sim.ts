import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadAsset } from '../src/load';
import { deform, type Weights } from '../src/deform';
import { buildSkeleton, computeSkin } from '../src/rig';
import { verifiedAPose } from '../src/pose';
import { buildColliders, profileAt, resolvePoint } from '../src/collider';
import { penetration, projectOutOfMesh } from '../src/penetration';
import { gradeGarment, applyGrade, shapeToBody, tightenCollar, halfWidthAt } from '../src/garmentFit';
import { zoneEase, clearanceMap } from '../src/fitReport';
import { measureImported } from '../src/measure';
import { buildCloth, stepCloth, stretchStats, updateNormals, DEFAULT_CLOTH, type ClothParams } from '../src/cloth';

const args = process.argv.slice(2);
const opt = (n: string, d: string) => (args.indexOf(`--${n}`) >= 0 ? args[args.indexOf(`--${n}`) + 1]! : d);
const garmentId = opt('garment', 'tshirt');
const shapeId = opt('shape', 'base');
const shrinkFrames = Number(opt('shrink', '420'));
const settleFrames = Number(opt('settle', '240'));
const ease = Number(opt('ease', '0.012'));

const SHAPES: Record<string, { w: Partial<Weights>; h?: number }> = {
  base: { w: {} },
  athletic: { w: { chest: 0.8, waist: -0.6, shoulders: 1, arms: 0.7, thighs: 0.4 } },
  round: { w: { chest: 0.4, waist: 1, hip: 0.8, arms: 0.2, thighs: 0.6 } },
  slim: { w: { chest: -0.6, waist: -0.8, hip: -0.5, arms: -0.6, thighs: -0.6 } },
  tall: { w: {}, h: 190 },
};
const asset = loadAsset();
const shape = SHAPES[shapeId] ?? SHAPES.base!;
const body = deform(asset, shape.w, { mode: shape.h ? 'proportional' : 'keep_girths', height_cm: shape.h ?? asset.landmarks.height * 100 });
const sk = computeSkin(asset, body, buildSkeleton(asset, body));
const pose = verifiedAPose(asset, body, sk);
if (!pose.verified) { console.log(`FAIL  A-поза не проверена: ${pose.failed.join('; ')}`); process.exit(1); }
const colliders = buildColliders(asset, pose.positions);

const raw = JSON.parse(readFileSync(`imported-body/out/garment-${garmentId}.json`, 'utf8'));
const target = new Float32Array(raw.positions as number[]);
const gi = new Uint32Array(raw.index as number[]);
const gn = target.length / 3;

const easeChest = Number(opt('ease', '0.10'));
const hemFraction = Number(opt('hem', '0.416'));
let bodyTop = -Infinity;
for (let i = 0; i < pose.positions.length / 3; i++) bodyTop = Math.max(bodyTop, pose.positions[i * 3 + 1]!);
const k = bodyTop / asset.landmarks.height;
const bodyChestGirth = measureImported(asset, body, shape.h ? 'proportional' : 'keep_girths').chest_cm / 100;
const yChest = asset.landmarks.chest * k;
const chestRing = colliders.torso.reduce((best, r) => (Math.abs(r.y - yChest) < Math.abs(best.y - yChest) ? r : best));
let gzSum = 0, gzN = 0;
{
  let t = -Infinity, b = Infinity;
  for (let i = 0; i < gn; i++) { t = Math.max(t, target[i * 3 + 1]!); b = Math.min(b, target[i * 3 + 1]!); }
  for (let i = 0; i < gn; i++) {
    const y = (target[i * 3 + 1]! - b) / (t - b);
    if (y > 0.15 && y < 0.45) { gzSum += target[i * 3 + 2]!; gzN++; }
  }
}
const grade = gradeGarment(target, gi, bodyChestGirth, easeChest, bodyTop * hemFraction, colliders.shoulderY);
const armholeTarget = asset.landmarks.armpit * k - 0.02;
applyGrade(target, grade, gzSum / gzN, chestRing.cz);
const offsetY = grade.offsetY;
const neckCap = colliders.capsules.find((c) => c.name === 'neck');
const collarYNow = grade.collarY;
const chestYNow = grade.garment.chestY * grade.scaleY + grade.offsetY;
const collarHalf = halfWidthAt(target, collarYNow - 0.005, 0.012);
const collarWant = neckCap ? neckCap.r * Number(opt('collar', '1.45')) : collarHalf;
const collarFactor = collarHalf > 1e-6 ? Math.min(1, collarWant / collarHalf) : 1;
const shapeEase = Number(opt('shape', '0'));
const shapedVerts = shapeEase > 0
  ? shapeToBody(target, (y, ang) => profileAt(colliders, y, ang), shapeEase, asset.landmarks.armpit * k - 0.03, 0.14)
  : 0;
const collarMoved = tightenCollar(target, collarYNow, chestYNow, [0, neckCap ? neckCap.a[2] : chestRing.cz], collarFactor);
if (process.env.IB_TRACE) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < gn; i++) { lo = Math.min(lo, target[i * 3 + 1]!); hi = Math.max(hi, target[i * 3 + 1]!); }
  console.log(`  after grade+collar: y ${lo.toFixed(3)}..${hi.toFixed(3)} collarY ${collarYNow.toFixed(3)} chestY ${chestYNow.toFixed(3)} factor ${collarFactor.toFixed(3)}`);
}

const standoff = Number(opt('standoff', '0.004'));
const start = new Float32Array(target);
for (let pass = 0; pass < 6; pass++) for (let i = 0; i < gn; i++) resolvePoint(colliders, start, i, standoff);
let startInside = 0;
const probe0 = new Float32Array(start);
for (let i = 0; i < gn; i++) if (resolvePoint(colliders, probe0, i, 0.002)) startInside++;

const params: ClothParams = { ...DEFAULT_CLOTH, thickness: 0.0006, iterations: 6, substeps: 5, friction: 0.25, gravity: 0 };
const cloth = buildCloth(target, gi);
cloth.pos.set(start);
cloth.prev.set(start);
const t0 = Date.now();
for (let f = 0; f < shrinkFrames; f++) {
  const u = f / shrinkFrames;
  params.gravity = DEFAULT_CLOTH.gravity * Math.min(1, u / 0.2);
  stepCloth(cloth, colliders, params, 1 / 60);
  if (process.env.IB_TRACE && f % 40 === 0) {
    const st = stretchStats(cloth);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < gn; i++) { lo = Math.min(lo, cloth.pos[i * 3 + 1]!); hi = Math.max(hi, cloth.pos[i * 3 + 1]!); }
    console.log(`  f${f} g=${params.gravity.toFixed(1)} stretch ${st.mean.toFixed(2)}%/${st.max.toFixed(0)}% hem ${lo.toFixed(3)} collar ${hi.toFixed(3)}`);
  }
}
params.gravity = DEFAULT_CLOTH.gravity;
let afterShrink = new Float32Array(cloth.pos);
for (let f = 0; f < settleFrames; f++) {
  if (f === Math.floor(settleFrames / 2)) afterShrink = new Float32Array(cloth.pos);
  stepCloth(cloth, colliders, params, 1 / 60);
  if (process.env.IB_TRACE && f % 40 === 0) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < gn; i++) { lo = Math.min(lo, cloth.pos[i * 3 + 1]!); hi = Math.max(hi, cloth.pos[i * 3 + 1]!); }
    console.log(`  settle f${f} hem ${lo.toFixed(3)} collar ${hi.toFixed(3)}`);
  }
}
const ms = Date.now() - t0;

const projected = projectOutOfMesh(pose.positions, asset.index, cloth.pos, 0.003);
if (projected) {
  cloth.prev.set(cloth.pos);
  for (let f = 0; f < 40; f++) stepCloth(cloth, colliders, params, 1 / 60);
}

let slip = 0, nonFinite = 0;
for (let i = 0; i < cloth.pos.length; i++) if (!Number.isFinite(cloth.pos[i]!)) nonFinite++;
for (let i = 0; i < gn; i++) slip = Math.max(slip, Math.abs(cloth.pos[i * 3 + 1]! - afterShrink[i * 3 + 1]!));
updateNormals(cloth);
const probe = new Float32Array(cloth.pos);
let insideColliders = 0;
for (let i = 0; i < gn; i++) if (resolvePoint(colliders, probe, i, 0, cloth.normals)) insideColliders++;
const pen = penetration(pose.positions, asset.index, cloth.pos);
const st = stretchStats(cloth);
let hem = Infinity, collar = -Infinity;
for (let i = 0; i < gn; i++) { hem = Math.min(hem, cloth.pos[i * 3 + 1]!); collar = Math.max(collar, cloth.pos[i * 3 + 1]!); }
const held = slip < 0.03 && nonFinite === 0;
const chestEase = {
  zone: 'грудь (по градировке)',
  y: Number((grade.garment.chestY * grade.scaleY + grade.offsetY).toFixed(3)),
  body_cm: Number((bodyChestGirth * 100).toFixed(1)),
  garment_cm: Number((grade.garment.chestGirth * grade.scaleXZ * 100).toFixed(1)),
  ease_cm: Number((grade.garment.chestGirth * grade.scaleXZ * 100 - bodyChestGirth * 100).toFixed(1)),
  verdict: 'graded' as const,
};
const easeZones = zoneEase(pose.positions, asset.index, cloth.pos, gi, [
  { zone: 'талия', y: asset.landmarks.waist * k },
  { zone: 'бёдра', y: asset.landmarks.hip * k },
]);
const cmap = clearanceMap(colliders, cloth.pos);
let cmin = Infinity, cmax = -Infinity, cmean = 0;
for (let i = 0; i < cmap.length; i++) { cmin = Math.min(cmin, cmap[i]!); cmax = Math.max(cmax, cmap[i]!); cmean += cmap[i]!; }
cmean /= cmap.length;

const report = {
  garment: garmentId, shape: shapeId, method: 'shrink-dress', ms,
  phases: { standoff, shrinkFrames, settleFrames, pinnedVertices: 0 },
  grade: {
    scaleXZ: Number(grade.scaleXZ.toFixed(4)), scaleY: Number(grade.scaleY.toFixed(4)), offsetY: Number(offsetY.toFixed(4)),
    easeChest_cm: grade.easeChest_cm, bodyChest_cm: Number((bodyChestGirth * 100).toFixed(1)),
    garmentChestGirth_cm: Number((grade.garment.chestGirth * 100).toFixed(1)),
    hemTarget_y: Number(grade.hemTargetY.toFixed(3)), shoulderTarget_y: Number(grade.shoulderTargetY.toFixed(3)), armholeTarget_y: Number(armholeTarget.toFixed(3)),
    verticesInsideAtStart: startInside,
    shaping: { easeCirc_cm: Number((shapeEase * 100).toFixed(1)), verticesShaped: shapedVerts },
    collar: { before_cm: Number((collarHalf * 200).toFixed(1)), after_cm: Number((collarHalf * collarFactor * 200).toFixed(1)), neck_cm: neckCap ? Number((neckCap.r * 200).toFixed(1)) : null, factor: Number(collarFactor.toFixed(3)), verticesMoved: collarMoved },
  },
  settled: {
    hem_y: Number(hem.toFixed(3)), collar_y: Number(collar.toFixed(3)),
    hem_vs_hip_cm: Number(((hem - asset.landmarks.hip * k) * 100).toFixed(1)),
    hem_vs_target_cm: Number(((hem - grade.hemTargetY) * 100).toFixed(1)),
    stretch_mean_pct: Number(st.mean.toFixed(2)), stretch_max_pct: Number(st.max.toFixed(1)), edges_over_10pct: st.over10,
    stretch_max_abs_mm: Number(st.maxAbs_mm.toFixed(1)), shortEdgesExcluded: st.shortEdges,
  },
  fit: { ease: [chestEase, ...easeZones], clearance_mm: { min: Number(cmin.toFixed(1)), mean: Number(cmean.toFixed(1)), max: Number(cmax.toFixed(1)) } },
  checks: { nonFinite, projectedOntoSkin: projected, verticesInsideBodyMesh: pen.inside, insideShare_pct: Number(((pen.inside / gn) * 100).toFixed(2)), deepestPenetration_mm: Number(pen.worst_mm.toFixed(1)), insideColliderApprox: insideColliders, slipDuringFreeSettle_m: Number(slip.toFixed(4)), heldWithoutPins: held },
};
mkdirSync('imported-body/out', { recursive: true });
writeFileSync(`imported-body/out/sim-${garmentId}-${shapeId}.json`, JSON.stringify({
  ...report,
  body: Array.from(pose.positions).map((v) => Number(v.toFixed(5))),
  bodyIndex: Array.from(asset.index),
  garment: Array.from(cloth.pos).map((v) => Number(v.toFixed(5))),
  garmentIndex: Array.from(gi),
  aligned: Array.from(start).map((v) => Number(v.toFixed(5))),
  pinned: [],
  clearance: Array.from(cmap).map((v) => Number(v.toFixed(1))),
  colliders: { torso: colliders.torso, capsules: colliders.capsules },
}));
mkdirSync('imported-body/reports', { recursive: true });
writeFileSync(`imported-body/reports/stage-I12-dress-${garmentId}-${shapeId}.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
const penShare = pen.inside / gn;
const ok = held && nonFinite === 0 && penShare < 0.01;
console.log(ok ? 'RESULT: PASS' : 'RESULT: FAIL');
process.exit(ok ? 0 : 1);
