import type { EventType, FitTag, GarmentType, Precipitation } from './api';

export const GARMENT_LABELS: Record<GarmentType, string> = {
  TSHIRT: 'T-shirt', SHIRT: 'Shirt', JACKET: 'Jacket', COAT: 'Coat', SWEATER: 'Sweater',
  HOODIE: 'Hoodie', CARDIGAN: 'Cardigan', BLAZER: 'Blazer', PANTS: 'Pants', JEANS: 'Jeans', SHORTS: 'Shorts',
  SKIRT: 'Skirt', DRESS: 'Dress', SHOES: 'Shoes', ACCESSORY: 'Accessory',
};

export const FIT_LABELS: Record<FitTag, string> = { GOOD: 'Fits well', TIGHT: 'Too tight', LOOSE: 'Too loose' };

export const EVENT_LABELS: Record<EventType, string> = {
  CASUAL: 'Casual', GYM: 'Gym', BUSINESS: 'Business meeting', FORMAL: 'Formal event', OUTDOOR: 'Outdoors',
  DATE: 'Date', WEDDING_GUEST: 'Wedding (guest)', INTERVIEW: 'Job interview', PARTY: 'Party',
  THEATER: 'Theater or restaurant', TRAVEL: 'Travel', STUDY: 'Study', FAMILY_WALK: 'Walk with kids',
};

export const PRECIPITATION_LABELS: Record<Precipitation, string> = { NONE: 'No precipitation', RAIN: 'Rain', SNOW: 'Snow', MIXED: 'Rain and snow' };

export const EVENT_HINTS: Record<EventType, string> = {
  CASUAL: 'Everyday comfort', GYM: 'Sportswear, freedom of movement', BUSINESS: 'Neat and restrained',
  FORMAL: 'Smart, dressed up', OUTDOOR: 'Practical, ready for the weather',
  DATE: 'A bit dressed up, your style', WEDDING_GUEST: 'Festive, but not white', INTERVIEW: 'Blazer, shirt, calm colors',
  PARTY: 'Bright colors welcome', THEATER: 'Smart casual, no hoodie', TRAVEL: 'Comfortable layers',
  STUDY: 'Comfortable and neat', FAMILY_WALK: 'Practical, easy to move in',
};

export function weatherIcon(code: number): string {
  if (code === 0 || code === 1) return '☀\uFE0F';
  if (code === 2) return '⛅';
  if (code === 3) return '☁\uFE0F';
  if (code === 45 || code === 48) return '🌫';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return '❄\uFE0F';
  if (code >= 95) return '⛈\uFE0F';
  if (code >= 51) return '🌧';
  return '☁\uFE0F';
}

export const formatTemp = (c: number) => `${c > 0 ? '+' : ''}${Math.round(c)}°`;

export const COLORS: { id: string; label: string; hex: string }[] = [
  { id: 'black', label: 'Black', hex: '#1b1b1f' },
  { id: 'white', label: 'White', hex: '#f4f4f2' },
  { id: 'gray', label: 'Gray', hex: '#8d9097' },
  { id: 'beige', label: 'Beige', hex: '#d8c3a0' },
  { id: 'brown', label: 'Brown', hex: '#7a5134' },
  { id: 'red', label: 'Red', hex: '#c62f35' },
  { id: 'orange', label: 'Orange', hex: '#e57a2c' },
  { id: 'yellow', label: 'Yellow', hex: '#e8c53a' },
  { id: 'green', label: 'Green', hex: '#3f8a4c' },
  { id: 'blue', label: 'Blue', hex: '#3a6fd1' },
  { id: 'navy', label: 'Navy', hex: '#1f2f5c' },
  { id: 'purple', label: 'Purple', hex: '#7b4bb3' },
  { id: 'pink', label: 'Pink', hex: '#e48fb0' },
];
export const colorById = (id: string) => COLORS.find((c) => c.id === id);

type Colored = { dominantColor: string; colorHex?: string | null };
export const itemHex = (i: Colored, fallback = '#cccccc') => i.colorHex ?? colorById(i.dominantColor)?.hex ?? fallback;
export function itemColorLabel(i: Colored): string {
  const name = colorById(i.dominantColor)?.label ?? i.dominantColor;
  return i.colorHex ? `Custom, close to ${name.toLowerCase()}` : name;
}

function toLab([r, g, b]: number[]): [number, number, number] {
  const lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const [R, G, B] = [lin(r!), lin(g!), lin(b!)];
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), y = f(0.2126 * R + 0.7152 * G + 0.0722 * B), z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

const NEUTRALS = new Set(['black', 'white', 'gray']);
const lch = (lab: number[]): [number, number, number] => [lab[0]!, Math.hypot(lab[1]!, lab[2]!), (Math.atan2(lab[2]!, lab[1]!) * 180 / Math.PI + 360) % 360];

export function nearestRgb(px: number[]): string {
  const p = toLab(px), [L, C, h] = lch(p);
  let best = COLORS[0]!.id, bestD = Infinity;
  for (const c of COLORS) {
    const q = toLab([1, 3, 5].map((i) => parseInt(c.hex.slice(i, i + 2), 16)));
    let d: number;
    if (C < 13) d = (p[0]! - q[0]!) ** 2 + (p[1]! - q[1]!) ** 2 + (p[2]! - q[2]!) ** 2;
    else {
      if (NEUTRALS.has(c.id)) continue;
      const [qL, qC, qh] = lch(q), dh = Math.min(Math.abs(h - qh), 360 - Math.abs(h - qh));
      d = (dh / 30) ** 2 + ((L - qL) / 25) ** 2 + ((C - qC) / 30) ** 2;
    }
    if (d < bestD) { bestD = d; best = c.id; }
  }
  return best;
}

export function nearestPaletteColor(hex: string): string {
  return nearestRgb([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
}

export async function suggestColor(file: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) { bitmap.close(); return null; }
  ctx.drawImage(bitmap, 0, 0, size, size);
  bitmap.close();
  const { data } = ctx.getImageData(size * 0.3, size * 0.3, size * 0.4, size * 0.4);
  const r: number[] = [], g: number[] = [], b: number[] = [];
  for (let i = 0; i < data.length; i += 4) { r.push(data[i]!); g.push(data[i + 1]!); b.push(data[i + 2]!); }
  const median = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1] ?? 128;
  const px = [median(r), median(g), median(b)];
  return nearestRgb(px);
}

export function featureLabel(f: string): string {
  const [kind, value = ''] = f.split(':');
  if (kind === 'color') return (colorById(value)?.label ?? value).toLowerCase();
  if (kind === 'type') return ((GARMENT_LABELS as Record<string, string>)[value] ?? value).toLowerCase();
  if (kind === 'pair') { const [a, b] = value.split('+'); return `${a} top + ${b} bottom`; }
  return ({ layered: 'layers', patterned: 'patterns', 'short-sleeve': 'short sleeves', 'all-neutral': 'neutral colors',
    bright: 'bright colors', formal: 'dressier looks', dark: 'dark outfits' } as Record<string, string>)[f] ?? f;
}
