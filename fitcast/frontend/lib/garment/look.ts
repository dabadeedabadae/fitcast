import type { PhotoAnchors } from '../figure/photoMap';

type P = { x: number; y: number };
const d = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function sleeveFromAnchors(anchors: PhotoAnchors): 'short' | 'long' | null {
  const P = anchors.points;
  const sw = d(P.shoulder_left, P.shoulder_right);
  if (!(sw > 0)) return null;
  const len = (d(P.armpit_left, mid(P.cuff_left_top, P.cuff_left_bottom)) + d(P.armpit_right, mid(P.cuff_right_top, P.cuff_right_bottom))) / 2;
  return len / sw >= 0.45 ? 'long' : 'short';
}
