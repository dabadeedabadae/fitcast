import { thresholdGray, type GrayImage } from './raster';

export interface Region {
  id: number;
  area: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  touchesBorder: boolean;
}

export interface LabelResult {
  labels: Int32Array;
  regions: Region[];
}

export function labelComponents(width: number, height: number, pred: (i: number) => boolean): LabelResult {
  const n = width * height;
  const labels = new Int32Array(n).fill(-1);
  const regions: Region[] = [];
  const stack: number[] = [];
  for (let start = 0; start < n; start++) {
    if (labels[start] !== -1 || !pred(start)) continue;
    const id = regions.length;
    const r: Region = { id, area: 0, bbox: { x0: width, y0: height, x1: -1, y1: -1 }, touchesBorder: false };
    labels[start] = id;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % width;
      const y = (i - x) / width;
      r.area++;
      if (x < r.bbox.x0) r.bbox.x0 = x;
      if (x > r.bbox.x1) r.bbox.x1 = x;
      if (y < r.bbox.y0) r.bbox.y0 = y;
      if (y > r.bbox.y1) r.bbox.y1 = y;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) r.touchesBorder = true;
      if (x > 0 && labels[i - 1] === -1 && pred(i - 1)) {
        labels[i - 1] = id;
        stack.push(i - 1);
      }
      if (x < width - 1 && labels[i + 1] === -1 && pred(i + 1)) {
        labels[i + 1] = id;
        stack.push(i + 1);
      }
      if (y > 0 && labels[i - width] === -1 && pred(i - width)) {
        labels[i - width] = id;
        stack.push(i - width);
      }
      if (y < height - 1 && labels[i + width] === -1 && pred(i + width)) {
        labels[i + width] = id;
        stack.push(i + width);
      }
    }
    regions.push(r);
  }
  return { labels, regions };
}

export function maskComponents(mask: Uint8Array, width: number, height: number): LabelResult {
  return labelComponents(width, height, (i) => mask[i] === 1);
}

export function maskHoles(mask: Uint8Array, width: number, height: number): LabelResult {
  const bg = labelComponents(width, height, (i) => mask[i] === 0);
  const holes = bg.regions.filter((r) => !r.touchesBorder);
  const map = new Map<number, number>();
  holes.forEach((h, k) => map.set(h.id, k));
  const labels = new Int32Array(width * height).fill(-1);
  for (let i = 0; i < labels.length; i++) {
    const l = bg.labels[i]!;
    if (l !== -1 && map.has(l)) labels[i] = map.get(l)!;
  }
  return { labels, regions: holes.map((h, k) => ({ ...h, id: k })) };
}

export function fillHoles(mask: Uint8Array, holes: LabelResult, ids: number[]): Uint8Array {
  const set = new Set(ids);
  const out = mask.slice();
  for (let i = 0; i < out.length; i++) if (!out[i] && set.has(holes.labels[i]!)) out[i] = 1;
  return out;
}

export function keepComponents(mask: Uint8Array, comps: LabelResult, ids: number[]): Uint8Array {
  const set = new Set(ids);
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < out.length; i++) if (mask[i] && set.has(comps.labels[i]!)) out[i] = 1;
  return out;
}

export interface PostprocessOptions {
  smallHoleFraction?: number;
}

export interface PostprocessResult {
  threshold: number;
  thresholded: Uint8Array;
  mask: Uint8Array;
  removedComponents: Region[];
  removedLabels: Int32Array;
  openHoles: Region[];
  holeLabels: Int32Array;
  smallHolesFilled: number;
  keptArea: number;
}

export function postprocessSoftMask(soft: GrayImage, threshold: number, opts: PostprocessOptions = {}): PostprocessResult {
  const { width, height } = soft;
  const thresholded = thresholdGray(soft, threshold);
  const comps = maskComponents(thresholded, width, height);
  let best = -1;
  let bestArea = 0;
  for (const r of comps.regions)
    if (r.area > bestArea) {
      bestArea = r.area;
      best = r.id;
    }
  const largest = best >= 0 ? keepComponents(thresholded, comps, [best]) : new Uint8Array(thresholded.length);
  const removedComponents = comps.regions.filter((r) => r.id !== best);
  const holes = maskHoles(largest, width, height);
  const smallMax = (opts.smallHoleFraction ?? 0.005) * Math.max(1, bestArea);
  const small = holes.regions.filter((h) => h.area <= smallMax).map((h) => h.id);
  const mask = fillHoles(largest, holes, small);
  const openHoles = holes.regions.filter((h) => h.area > smallMax);
  return {
    threshold,
    thresholded,
    mask,
    removedComponents,
    removedLabels: comps.labels,
    openHoles,
    holeLabels: holes.labels,
    smallHolesFilled: small.length,
    keptArea: bestArea,
  };
}

export interface MaskQuality {
  status: 'ok' | 'suspicious' | 'empty';
  coverage: number;
  touchesBorder: boolean;
  components: number;
  openHoles: number;
  openHoleArea: number;
  warnings: string[];
}

export function assessMask(mask: Uint8Array, width: number, height: number): MaskQuality {
  const comps = maskComponents(mask, width, height);
  const holes = maskHoles(mask, width, height);
  let area = 0;
  for (let i = 0; i < mask.length; i++) area += mask[i]!;
  const coverage = area / (width * height);
  let borderHits = 0;
  for (let x = 0; x < width; x++) borderHits += mask[x]! + mask[(height - 1) * width + x]!;
  for (let y = 0; y < height; y++) borderHits += mask[y * width]! + mask[y * width + width - 1]!;
  const touchesBorder = borderHits / (2 * (width + height)) > 0.15;
  const openHoleArea = holes.regions.reduce((a, h) => a + h.area, 0);
  const warnings: string[] = [];
  if (area === 0) warnings.push('mask is empty');
  if (coverage > 0 && coverage < 0.05) warnings.push('mask covers less than 5% of the frame; the garment may not have been found');
  if (coverage > 0.9) warnings.push('mask covers more than 90% of the frame; the background was probably included');
  if (touchesBorder) warnings.push('mask touches the frame edge; the garment is cropped or the background was included');
  if (comps.regions.length > 1) warnings.push(`${comps.regions.length} separate fragments`);
  if (holes.regions.length > 0) warnings.push(`internal gaps: ${holes.regions.length} (${((openHoleArea / Math.max(1, area)) * 100).toFixed(1)}% of garment area); keep the real neckline, fill in the rest`);
  return { status: area === 0 ? 'empty' : warnings.length ? 'suspicious' : 'ok', coverage, touchesBorder, components: comps.regions.length, openHoles: holes.regions.length, openHoleArea, warnings };
}

export interface CarveResult {
  mask: Uint8Array;
  carved: number;
}

export function carveBackground(rgba: ArrayLike<number>, soft: ArrayLike<number>, mask: Uint8Array, width: number, height: number): CarveResult {
  const n = width * height;
  const median = (inside: boolean): [number, number, number] => {
    const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
    let count = 0;
    for (let i = 0; i < n; i += 3) if ((mask[i] === 1) === inside) { count++; for (let k = 0; k < 3; k++) hist[k]![rgba[i * 4 + k]!]!++; }
    return [0, 1, 2].map((k) => { let acc = 0; for (let v = 0; v < 256; v++) { acc += hist[k]![v]!; if (acc * 2 >= count) return v; } return 0; }) as [number, number, number];
  };
  let area = 0;
  for (let i = 0; i < n; i++) area += mask[i]!;
  if (area === 0 || area === n) return { mask, carved: 0 };
  const bg = median(false), fg = median(true);
  const dist = (i: number, c: [number, number, number]) => Math.hypot(rgba[i * 4]! - c[0], rgba[i * 4 + 1]! - c[1], rgba[i * 4 + 2]! - c[2]);
  const bgLike = (i: number) => { if (soft[i]! >= 250) return false; const b = dist(i, bg); return b < 60 && b < 0.5 * dist(i, fg); };
  const out = Uint8Array.from(mask);
  const stack: number[] = [];
  for (let i = 0; i < n; i++) {
    if (mask[i] !== 1 || !bgLike(i)) continue;
    const x = i % width, y = (i - x) / width;
    const touches = x === 0 || y === 0 || x === width - 1 || y === height - 1 || mask[i - 1] === 0 || mask[i + 1] === 0 || mask[i - width] === 0 || mask[i + width] === 0;
    if (touches) { out[i] = 0; stack.push(i); }
  }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % width;
    for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
      if (j < 0 || j >= n || out[j] !== 1 || !bgLike(j)) continue;
      out[j] = 0;
      stack.push(j);
    }
  }
  const comps = maskComponents(out, width, height);
  let best = -1;
  for (const r of comps.regions) if (best < 0 || r.area > comps.regions[best]!.area) best = r.id;
  const kept = best >= 0 ? keepComponents(out, comps, [best]) : out;
  let left = 0;
  for (let i = 0; i < n; i++) left += kept[i]!;
  if (left < 0.6 * area) return { mask, carved: 0 };
  return { mask: kept, carved: area - left };
}
