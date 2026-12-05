import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const DIR = 'imported-body/assets';
const STATURE = process.env.IB_STATURE ?? '175';
const REF = process.env.IB_BODY_REF ?? 'outfit01';
const ASSEMBLY = process.env.IB_ASSEMBLY ?? 'layers';
const files = readdirSync(DIR).filter((f) => /^outfit-\d+\.(fbx|glb|gltf|obj)$/i.test(f)).sort();
const garmentOnly = Object.entries(JSON.parse(readFileSync(`${DIR}/outfits.json`, 'utf8'))).filter(([, m]) => m?.topMesh).map(([id]) => id);
const REQUIRED = ['top', 'bottom', 'head', 'arm_left', 'arm_right', 'shoe_left', 'shoe_right'];
const TYPES = ['TSHIRT', 'SHIRT', 'JACKET', 'COAT', 'SWEATER', 'HOODIE', 'CARDIGAN', 'BLAZER', 'PANTS', 'JEANS', 'SHORTS', 'SKIRT', 'DRESS'];
const manifest = JSON.parse(readFileSync(`${DIR}/outfits.json`, 'utf8'));
const rows = [];
let figureEnv = {};
const run = (args, env = {}) => spawnSync(process.execPath, ['--import', 'tsx', ...args], { encoding: 'utf8', env: { ...process.env, ...figureEnv, ...env } });

for (const f of [...files, ...garmentOnly]) {
  const only = garmentOnly.includes(f);
  const id = only ? f : `outfit${f.match(/^outfit-(\d+)/)[1]}`;
  const row = { file: only ? `${id} (garment only)` : f, id, status: 'PASS', notes: [] };
  rows.push(row);
  if (!only && !f.toLowerCase().endsWith('.fbx')) { row.status = 'SKIP'; row.notes.push('формат не поддерживается, нужен FBX'); continue; }
  const m = manifest[id];
  figureEnv = m?.surfYMax !== undefined ? { IB_SURF_YMAX: String(m.surfYMax) } : {};
  if (!m || !TYPES.includes(m.top) || !TYPES.includes(m.bottom) || !m.label) {
    row.status = 'FAIL'; row.notes.push(`нет типа верха/низа в ${DIR}/outfits.json — впишите { "label", "top", "bottom" } для ${id}`); continue;
  }
  row.garments = { top: m.top, bottom: m.bottom, label: m.label };
  const ref = m.ref ?? REF;
  let prep;
  if (only) {
    const mesh = `imported-body/out/layered-${id}.json`;
    const src = run(['imported-body/scripts/garment-source.ts', m.topMesh, `garment-${id}`, ref, 'top'], {
      ...(m.ease ? { IB_EASE: String(m.ease) } : {}), ...(m.cuffCut ? { IB_CUFF_CUT: String(m.cuffCut) } : {}), ...(m.hemCut ? { IB_HEM_CUT: String(m.hemCut) } : {}), ...(m.deepCut ? { IB_DEEP_CUT: String(m.deepCut) } : {}), ...(m.deepCutX ? { IB_DEEP_X: String(m.deepCutX) } : {}), ...(m.dropDetails ? { IB_DROP_DETAILS: '1' } : {}),
    });
    const comp = src.status !== 0 ? src : run(['imported-body/scripts/layer-outfit.ts', ref, `garment-${id}`, ref, mesh], { ...(m.inner ? { IB_INNER: '1' } : {}), ...(m.collarClear ? { IB_COLLAR_CLEAR: '1' } : {}), ...(m.innerShrink ? { IB_INNER_SHRINK: String(m.innerShrink) } : {}), ...(m.collarMargin ? { IB_COLLAR_MARGIN: String(m.collarMargin) } : {}), ...(m.collarSmooth ? { IB_COLLAR_SMOOTH: String(m.collarSmooth) } : {}), ...(m.sleeve ? { IB_SLEEVE: m.sleeve } : {}), ...(m.cuffGap !== undefined ? { IB_CUFF_GAP: String(m.cuffGap) } : {}), ...(m.innerNeckDrop !== undefined ? { IB_INNER_NECK_DROP: String(m.innerNeckDrop) } : {}) });
    row.assembly = 'garment-only';
    if (comp.status === 0) { try { row.compose = JSON.parse(comp.stdout.trim().split('\n').pop()); } catch { } }
    prep = comp.status === 0 ? run(['imported-body/scripts/prepare-outfit.ts', mesh, id, STATURE]) : comp;
  } else if (id === REF || m.base) prep = run(['imported-body/scripts/prepare-outfit.ts', `${DIR}/${f}`, id, STATURE]);
  else {
    const raw = run(['imported-body/scripts/prepare-outfit.ts', `${DIR}/${f}`, `raw-${id}`, STATURE]);
    const mesh = `imported-body/out/${ASSEMBLY === 'compose' ? 'composed' : 'layered'}-${id}.json`;
    const comp = raw.status !== 0 ? raw : ASSEMBLY === 'compose'
      ? run(['imported-body/scripts/compose-outfit.ts', `raw-${id}`, ref, mesh])
      : run(['imported-body/scripts/layer-outfit.ts', ref, `raw-${id}`, `raw-${id}`, mesh]);
    row.assembly = ASSEMBLY;
    if (comp.status === 0) { try { row.compose = JSON.parse(comp.stdout.trim().split('\n').pop()); } catch { } }
    prep = comp.status === 0 ? run(['imported-body/scripts/prepare-outfit.ts', mesh, id, STATURE]) : comp;
  }
  if (prep.status !== 0) { row.status = 'FAIL'; const lines = (prep.stderr || prep.stdout).trim().split('\n'); row.notes.push('подготовка упала: ' + (lines.find((l) => /Error/.test(l)) ?? lines.slice(-2).join(' ')).trim()); continue; }
  const o = JSON.parse(readFileSync(`imported-body/out/outfit-${id}.json`, 'utf8'));
  const counts = {};
  for (const p of o.parts) counts[p.kind] = (counts[p.kind] ?? 0) + p.vertices;
  row.parts = counts;
  row.landmarks_cm = o.landmarks_cm;
  row.symmetry_mm = o.symmetry_mm;
  row.weld = o.weld;
  const missing = REQUIRED.filter((k) => !counts[k]);
  if (missing.length) { row.status = 'FAIL'; row.notes.push('не размечено: ' + missing.join(', ')); }
  const L = o.landmarks_cm;
  const order = [['ankle', 'crotch'], ['crotch', 'hip'], ['hip', 'waistband'], ['chest', 'armpit'], ['armpit', 'height']];
  for (const [a, b] of order) if (!(L[a] < L[b])) { row.status = 'FAIL'; row.notes.push(`разметка не по порядку: ${a} ${L[a]} ≥ ${b} ${L[b]}`); }
  const chk = run(['imported-body/scripts/check-outfit.ts'], { IB_ASSET: `imported-body/out/asset-${id}.json` });
  const range = (chk.stdout.match(/рабочий диапазон ползунков: (.*)/) ?? [])[1];
  row.sliderRange = range;
  const fails = chk.stdout.split('\n').filter((l) => l.startsWith('FAIL'));
  if (chk.status !== 0) { row.status = 'FAIL'; row.notes.push(...(fails.length ? fails : ['check-outfit: код ' + chk.status])); }
}

writeFileSync('imported-body/reports/stage-I15-batch.json', JSON.stringify({ generatedAt: new Date().toISOString(), stature_cm: Number(STATURE), figures: rows }, null, 2));
for (const r of rows) {
  const p = r.parts ? Object.entries(r.parts).map(([k, v]) => `${k}:${v}`).join(' ') : '';
  console.log(`${r.status.padEnd(4)} ${r.file.padEnd(16)} ${p}`);
  if (r.sliderRange) console.log(`      ползунки: ${r.sliderRange}`);
  for (const n of r.notes) console.log(`      ${n}`);
}
const bad = rows.filter((r) => r.status === 'FAIL').length;
console.log(`RESULT: ${bad ? 'FAIL' : 'PASS'} — фигур ${rows.length}, провалов ${bad}`);
process.exit(bad ? 1 : 0);
