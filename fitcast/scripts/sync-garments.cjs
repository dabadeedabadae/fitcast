const { readdirSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } = require('node:fs');
const { resolve } = require('node:path');
const SRC = resolve(process.env.GARMENTS_SRC ?? '../imported-body/out/photo');
const OUT = resolve('frontend/public/garments');
if (!existsSync(SRC)) throw new Error('no packages in ' + SRC + ' (run npm run ib:photo in the repository root)');
mkdirSync(OUT, { recursive: true });
const SAMPLE_TYPE = { pants_4cc4e673: 'JEANS', pants_9cb9ae19: 'JEANS', pants_e0dc1f06: 'PANTS' };
const list = [];
for (const name of readdirSync(SRC).sort()) {
  const g = JSON.parse(readFileSync(resolve(SRC, name, 'garment.json'), 'utf8'));
  mkdirSync(resolve(OUT, name), { recursive: true });
  copyFileSync(resolve(SRC, name, 'texture.jpg'), resolve(OUT, name, 'texture.jpg'));
  const type = g.category === 'tshirt' ? 'TSHIRT' : SAMPLE_TYPE[name];
  if (!type) { console.warn('skip, garment type unknown:', name); continue; }
  const pkg = { id: name, category: g.category, type, anchors: g.anchors, baseColor: g.baseColor, needsReview: g.needsReview, anchorIssues: g.anchorIssues, landmarkStatus: g.landmarkStatus, textureUrl: `/garments/${name}/texture.jpg` };
  writeFileSync(resolve(OUT, name, 'garment.json'), JSON.stringify(pkg));
  list.push({ id: name, category: g.category, type, url: `/garments/${name}/garment.json`, textureUrl: pkg.textureUrl, baseColor: g.baseColor, needsReview: g.needsReview });
}
writeFileSync(resolve(OUT, 'index.json'), JSON.stringify(list, null, 2));
console.log(`${list.length} garments -> ${OUT} (needs review: ${list.filter((g) => g.needsReview).length})`);
