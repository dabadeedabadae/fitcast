'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import type { OutfitItem, UserProfile, Wear } from '../../lib/api';
import { mediaUrl } from '../../lib/api';
import { ZERO } from '../../lib/figure/deform';
import { normalizeShape, sexFromApi, shownWeights, type FigureSex } from '../../lib/figure/bodyShape';
import { listFigures, loadFigure, type Figure, type FigureEntry } from '../../lib/figure/figure';
import type { PantsAnchors, PhotoAnchors } from '../../lib/figure/photoMap';
import { sleeveFromAnchors } from '../../lib/garment/look';
import { itemHex } from '../../lib/labels';
import type { Palette, Print, View } from '../fitting/FigureViewer';

const FigureViewer = dynamic(() => import('../fitting/FigureViewer'), { ssr: false, loading: () => <div className="fit-canvas fit-loading">Loading model…</div> });

const LAYERS = ['COAT', 'JACKET', 'BLAZER', 'CARDIGAN'];
const INNER = ['SHIRT', 'SWEATER', 'HOODIE', 'TSHIRT', 'DRESS'];
const BOTTOMS = ['PANTS', 'JEANS', 'SHORTS', 'SKIRT'];
const SKIN = '#d3d4d8';
const hex = (i: OutfitItem | undefined, fallback: string) => (i ? itemHex(i, fallback) : fallback);

const sleeveOf = (i: OutfitItem | undefined) =>
  (i?.garment3d && i.garment3d.category !== 'pants' ? sleeveFromAnchors(i.garment3d.anchors as PhotoAnchors) : null) ?? (i?.type === 'TSHIRT' ? 'short' : null);

let figuresOnce: Promise<FigureEntry[]> | null = null;
const figuresList = () => (figuresOnce ??= listFigures().catch((e) => { figuresOnce = null; throw e; }));

export function pickFigure(all: FigureEntry[], items: OutfitItem[], wear: Wear, sex?: FigureSex) {
  const own = sex ? all.filter((f) => (f.sex ?? 'male') === sex) : [];
  const figures = own.length ? own : all;
  const layer = LAYERS.map((t) => items.find((i) => i.type === t)).find(Boolean);
  const inner = INNER.map((t) => items.find((i) => i.type === t)).find(Boolean);
  const female = sex ? sex === 'female' : wear === 'women' || (wear === 'all' && items.some((i) => i.type === 'SKIRT' || i.type === 'DRESS'));
  const sexOk = (f: FigureEntry) => (f.sex === 'female') === female;
  const best = (item: OutfitItem | undefined) => {
    const sleeve = sleeveOf(item);
    const sleeveOk = (f: FigureEntry) => !sleeve || !f.look?.sleeve || f.look.sleeve === sleeve;
    return figures.filter((f) => f.garments.top === item?.type).sort((a, b) => Number(sexOk(b)) - Number(sexOk(a))
      || Number(sleeveOk(b)) - Number(sleeveOk(a)) || Number(!!b.inner) - Number(!!a.inner))[0];
  };
  const shown = layer ?? inner;
  const exact = best(shown);
  const viaInner = best(inner);
  const any = figures.find(sexOk) ?? figures[0];
  const figure = exact ?? viaInner ?? any;
  const showsTop = figure ? (figure.garments.top === shown?.type ? shown : figure.garments.top === inner?.type ? inner : shown) : shown;
  return { figure, layer, inner, showsTop, exact: !!exact };
}

export default function OutfitFigure({ items, wear, view, owner, interactive = false }: {
  items: OutfitItem[]; wear: Wear; view: View; owner?: Pick<UserProfile, 'sex' | 'bodyShape'> | null; interactive?: boolean;
}) {
  const [figures, setFigures] = useState<FigureEntry[] | null>(null);
  const [figure, setFigure] = useState<Figure | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { figuresList().then(setFigures).catch(() => setError('The 3D model is not available.')); }, []);

  const userSex = owner?.sex ? sexFromApi(owner.sex) : undefined;
  const pick = useMemo(() => (figures ? pickFigure(figures, items, wear, userSex) : null), [figures, items, wear, userSex]);
  const figureSex: FigureSex = pick?.figure?.sex ?? 'male';
  const shape = useMemo(() => normalizeShape(owner?.bodyShape, figureSex), [owner?.bodyShape, figureSex]);
  const weights = useMemo(() => (figure ? shownWeights(shape, figureSex, figure.range, { freeWeight: true }) : ZERO), [shape, figureSex, figure]);
  useEffect(() => {
    if (!pick?.figure) return;
    let active = true;
    loadFigure(pick.figure.url).then((f) => { if (active) setFigure(f); }).catch(() => { if (active) setError('The 3D model is not available.'); });
    return () => { active = false; };
  }, [pick?.figure]);

  const bottom = items.find((i) => BOTTOMS.includes(i.type));
  const shoes = items.find((i) => i.type === 'SHOES');
  const top = pick?.showsTop;
  const palette = useMemo<Palette>(() => ({
    skin: SKIN,
    top: top?.garment3d && top.garment3d.category !== 'pants' ? top.garment3d.baseColor : hex(top, '#8d9097'),
    bottom: bottom?.garment3d && bottom.garment3d.category === 'pants' ? bottom.garment3d.baseColor : hex(bottom, '#1f2f5c'),
    shoes: hex(shoes, '#2a2b30'),
    inner: pick?.layer && pick.inner ? hex(pick.inner, '#f3f2ee') : undefined,
  }), [top, bottom, shoes, pick?.layer, pick?.inner]);

  const prints = useMemo<Print[]>(() => {
    const out: Print[] = [];
    const entry = pick?.figure;
    if (top?.garment3d && top.textureUrl && top.garment3d.category !== 'pants' && entry?.garments.top === top.type) {
      out.push({ kind: 'tshirt', textureUrl: mediaUrl(top.textureUrl), anchors: top.garment3d.anchors as PhotoAnchors });
    }
    if (bottom?.garment3d && bottom.textureUrl && bottom.garment3d.category === 'pants' && (bottom.type === 'PANTS' || bottom.type === 'JEANS')) {
      out.push({ kind: 'pants', textureUrl: mediaUrl(bottom.textureUrl), anchors: bottom.garment3d.anchors as PantsAnchors });
    }
    return out;
  }, [top, bottom, pick?.figure]);

  if (error) return <div className="fit-canvas fit-loading">{error}</div>;
  if (!figure) return <div className="fit-canvas fit-loading">Loading model…</div>;
  return <div className="looks-figure">
    <FigureViewer figure={figure} weights={weights} heightCm={shape.heightCm} palette={palette}
      view={view} viewNonce={0} prints={prints} zoom={false} interactive={interactive} />
    {bottom && !['PANTS', 'JEANS'].includes(bottom.type) && <span className="looks-figure-note">The {bottom.type === 'SKIRT' ? 'skirt' : 'shorts'} is shown in its colour on trousers</span>}
    {pick && !pick.exact && top && <span className="looks-figure-note">No 3D {top.type.toLowerCase()} yet: shown on the closest model</span>}
  </div>;
}
