'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, GarmentType, UserProfile, WardrobeItem, getProfile, getToken, getWardrobe, mediaUrl } from '../../lib/api';
import { COLORS, GARMENT_LABELS, itemColorLabel, itemHex } from '../../lib/labels';
import ItemPicture from '../components/GarmentPicture';
import { listFigures, loadFigure, type Figure, type FigureEntry } from '../../lib/figure/figure';
import { defaultHeight, defaultShape, normalizeShape, sexFromApi, shownWeights, type BodyShape, type FigureSex } from '../../lib/figure/bodyShape';
import type { Palette, Print, View } from './FigureViewer';
import FigureControls from './FigureControls';
import type { PantsAnchors, PhotoAnchors } from '../../lib/figure/photoMap';
import { sleeveFromAnchors } from '../../lib/garment/look';
import ReportProblem from '../components/ReportProblem';

interface SampleGarment { id: string; category: 'tshirt' | 'pants'; type: string; url: string; textureUrl: string; baseColor: string; needsReview: boolean }

const FigureViewer = dynamic(() => import('./FigureViewer'), { ssr: false, loading: () => <div className="fit-canvas fit-loading">Loading model…</div> });

const TOPS: GarmentType[] = ['TSHIRT', 'SHIRT', 'SWEATER', 'HOODIE', 'CARDIGAN', 'BLAZER', 'JACKET', 'COAT', 'DRESS'];
const BOTTOMS: GarmentType[] = ['PANTS', 'JEANS', 'SHORTS', 'SKIRT'];
const wears = (figureType: string | undefined, itemType: string) => figureType === itemType || (itemType === 'JEANS' && figureType === 'PANTS');

const VIEWS: { id: View; label: string }[] = [
  { id: 'front', label: 'Front' }, { id: 'threequarter', label: '3/4' }, { id: 'side', label: 'Side' }, { id: 'back', label: 'Back' },
];


const DEFAULT_PALETTE: Palette = { skin: '#d3d4d8', top: '#8d9097', bottom: '#1f2f5c', shoes: '#2a2b30' };
const QUICK_TOPS = ['white', 'gray', 'black', 'red', 'blue', 'green', 'beige', 'pink'];
const QUICK_BOTTOMS = ['navy', 'black', 'blue', 'gray', 'beige', 'brown'];

export default function FittingRoom() {
  const [figures, setFigures] = useState<FigureEntry[]>([]);
  const [figureId, setFigureId] = useState('figure-01');
  const [figure, setFigure] = useState<Figure | null>(null);
  const [figureError, setFigureError] = useState('');
  const [demoShape, setDemoShape] = useState<BodyShape>(() => defaultShape('male'));
  const [view, setView] = useState<View>('threequarter');
  const [viewNonce, setViewNonce] = useState(0);
  const [wardrobe, setWardrobe] = useState<WardrobeItem[] | null>(null);
  const [mode, setMode] = useState<'pending' | 'demo' | 'user'>('pending');
  const signedIn = mode === 'user';
  const [account, setAccount] = useState<UserProfile | null | undefined>(undefined);
  const [topId, setTopId] = useState<string | null>(null);
  const [bottomId, setBottomId] = useState<string | null>(null);
  const [topColor, setTopColor] = useState(DEFAULT_PALETTE.top);
  const [bottomColor, setBottomColor] = useState(DEFAULT_PALETTE.bottom);
  const [samples, setSamples] = useState<SampleGarment[]>([]);
  const [printId, setPrintId] = useState<string | null>(null);
  const [samplePrint, setPrint] = useState<Print | null>(null);
  const [ownPrint, setOwnPrint] = useState<(Print & { needsReview: boolean; type: string }) | null>(null);
  const [ownBottomPrint, setOwnBottomPrint] = useState<(Print & { needsReview: boolean; type: string }) | null>(null);
  const [bottomSampleId, setBottomSampleId] = useState<string | null>(null);
  const [bottomSamplePrint, setBottomSamplePrint] = useState<(Print & { type: string }) | null>(null);
  const cur = figures.find((f) => f.id === figureId) ?? null;
  const sexOf = (f: FigureEntry): FigureSex => f.sex ?? 'male';
  const sex: FigureSex = cur ? sexOf(cur) : 'male';
  const userSex = sexFromApi(account?.sex);
  const userShape = useMemo(() => normalizeShape(account?.bodyShape, userSex), [account, userSex]);
  const shape = signedIn ? userShape : demoShape;
  const wantSex = signedIn ? userSex : sex;
  const sameSex = (f: FigureEntry) => sexOf(f) === wantSex;
  const sexFigure = (to: FigureSex) => figures.find((f) => sexOf(f) === to && f.garments.top === cur?.garments.top && f.garments.bottom === cur?.garments.bottom) ?? figures.find((f) => sexOf(f) === to);
  function switchSex(to: FigureSex) {
    if (to === sex) return;
    const next = sexFigure(to);
    if (next) setFigureId(next.id);
  }
  useEffect(() => { if (mode !== 'user') setDemoShape((s) => ({ ...s, heightCm: defaultHeight(sex) })); }, [sex, mode]);
  const askedFigure = useRef(false);
  useEffect(() => {
    if (!signedIn || account === undefined || !cur || askedFigure.current || sexOf(cur) === userSex) return;
    const next = sexFigure(userSex);
    if (next) setFigureId(next.id);
  }, [signedIn, account, figures, userSex]);
  const topPrint = ownPrint && cur?.garments.top === ownPrint.type ? ownPrint : cur?.garments.top === 'TSHIRT' && !ownPrint ? samplePrint : null;
  const bottomCandidate = ownBottomPrint ?? bottomSamplePrint;
  const bottomPrint = bottomCandidate && wears(cur?.garments.bottom, bottomCandidate.type) ? bottomCandidate : null;
  const prints = useMemo(() => [topPrint, bottomPrint].filter((p): p is Print => !!p), [topPrint, bottomPrint]);
  const [notice, setNotice] = useState('');
  const figureFor = (slot: 'top' | 'bottom', type: string, item?: WardrobeItem) => {
    const sleeve = slot === 'top' && item?.garment3d && item.garment3d.category !== 'pants' ? sleeveFromAnchors(item.garment3d.anchors as PhotoAnchors) : null;
    const fits = (f: FigureEntry | null | undefined) => !!f && wears(f.garments[slot], type) && (!sleeve || !f.look?.sleeve || f.look.sleeve === sleeve);
    if (cur && fits(cur) && sameSex(cur)) return cur;
    return figures.find((f) => sameSex(f) && fits(f)) ?? figures.find((f) => sameSex(f) && wears(f.garments[slot], type))
      ?? (signedIn ? null : figures.find((f) => wears(f.garments[slot], type)) ?? null);
  };
  const ownFigures = useMemo(() => figures.filter(sameSex),
    [figures, wantSex]);
  const availableTypes = (slot: 'top' | 'bottom') => Array.from(new Set(ownFigures.map((f) => f.garments[slot]))).map((t) => GARMENT_LABELS[t as GarmentType]?.toLowerCase() ?? t).join(', ');

  useEffect(() => {
    if (mode !== 'demo') return;
    fetch('/garments/index.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).then(setSamples).catch(() => setSamples([]));
  }, [mode]);
  useEffect(() => {
    const g = samples.find((x) => x.id === printId);
    if (!g) { setPrint(null); return; }
    const tee = figures.find((f) => sameSex(f) && f.garments.top === 'TSHIRT') ?? figures.find((f) => f.garments.top === 'TSHIRT');
    if (tee && tee.id !== figureId) setFigureId(tee.id);
    let active = true;
    fetch(g.url).then((r) => r.json()).then((pkg: { anchors: PhotoAnchors; textureUrl: string; baseColor: string }) => {
      if (!active) return;
      setPrint({ kind: 'tshirt', textureUrl: pkg.textureUrl, anchors: pkg.anchors });
      setTopColor(pkg.baseColor);
    }).catch(() => { if (active) setPrint(null); });
    return () => { active = false; };
  }, [printId, samples]);

  useEffect(() => {
    const g = samples.find((x) => x.id === bottomSampleId);
    if (!g) { setBottomSamplePrint(null); return; }
    const fit = figures.find((f) => sameSex(f) && wears(f.garments.bottom, g.type)) ?? figures.find((f) => wears(f.garments.bottom, g.type));
    if (fit && !wears(cur?.garments.bottom, g.type)) setFigureId(fit.id);
    let active = true;
    fetch(g.url).then((r) => r.json()).then((pkg: { anchors: PantsAnchors; textureUrl: string; baseColor: string }) => {
      if (!active) return;
      setBottomSamplePrint({ kind: 'pants', type: g.type, textureUrl: pkg.textureUrl, anchors: pkg.anchors });
      setBottomColor(pkg.baseColor);
    }).catch(() => { if (active) setBottomSamplePrint(null); });
    return () => { active = false; };
  }, [bottomSampleId, samples]);

  useEffect(() => {
    if (!cur || !wardrobe) return;
    const top = wardrobe.find((i) => i.id === topId);
    if (top && top.type !== cur.garments.top) { setTopId(null); setOwnPrint(null); setTopColor(DEFAULT_PALETTE.top); }
    const bottom = wardrobe.find((i) => i.id === bottomId);
    if (bottom && !wears(cur.garments.bottom, bottom.type)) { setBottomId(null); setOwnBottomPrint(null); setBottomColor(DEFAULT_PALETTE.bottom); }
    if (cur.garments.top !== 'TSHIRT') setPrintId(null);
  }, [figureId]);

  useEffect(() => {
    listFigures().then((list) => {
      setFigures(list);
      const asked = new URLSearchParams(window.location.search).get('figure');
      if (asked && list.some((f) => f.id === asked)) { askedFigure.current = true; setFigureId(asked); }
      else if (list.length && !list.some((f) => f.id === 'figure-01')) setFigureId(list[0].id);
    })
      .catch((e: unknown) => setFigureError(e instanceof Error ? e.message : 'Could not load the model list.'));
  }, []);

  useEffect(() => {
    const entry = figures.find((f) => f.id === figureId);
    if (!entry) return;
    let active = true;
    loadFigure(entry.url).then((f) => {
      if (active) setFigure(f);
    }).catch((e: unknown) => { if (active) setFigureError(e instanceof Error ? e.message : 'Could not load the model.'); });
    return () => { active = false; };
  }, [figures, figureId]);

  useEffect(() => {
    if (!getToken()) { setMode('demo'); return; }
    setMode('user');
    const expired = (e: unknown) => e instanceof ApiError && e.status === 401;
    getProfile().then(setAccount).catch((e: unknown) => {
      if (expired(e)) setMode('demo');
      setAccount(null);
    });
    getWardrobe().then(setWardrobe).catch((e: unknown) => {
      if (expired(e)) setMode('demo');
      setWardrobe([]);
    });
  }, []);

  const tops = useMemo(() => wardrobe?.filter((i) => TOPS.includes(i.type)) ?? [], [wardrobe]);
  const bottoms = useMemo(() => wardrobe?.filter((i) => BOTTOMS.includes(i.type)) ?? [], [wardrobe]);

  const palette = useMemo<Palette>(() => ({ ...DEFAULT_PALETTE, top: topColor, bottom: bottomColor }), [topColor, bottomColor]);

  const shown = useMemo(() => shownWeights(shape, sex, figure?.range, { freeWeight: signedIn }), [shape, sex, figure, signedIn]);
  function pickItem(item: WardrobeItem, slot: 'top' | 'bottom') {
    const hex = itemHex(item, '#888888');
    const target = figureFor(slot, item.type, item);
    if (!target) {
      setNotice(`There's no 3D model for "${GARMENT_LABELS[item.type].toLowerCase()}" ${signedIn ? `on the ${wantSex === 'female' ? "women's" : "men's"} figure ` : ''}yet, so it can't be dressed. Available ${slot === 'top' ? 'tops' : 'bottoms'}: ${availableTypes(slot)}.`);
      return;
    }
    setNotice('');
    if (target.id !== figureId) setFigureId(target.id);
    if (slot === 'top') {
      setTopId(item.id);
      if ((item.garment3d?.category === 'tshirt' || item.garment3d?.category === 'top') && item.textureUrl) {
        setPrintId(null);
        setOwnPrint({ kind: 'tshirt', type: item.type, textureUrl: mediaUrl(item.textureUrl), anchors: item.garment3d.anchors, needsReview: item.garment3d.needsReview });
        setTopColor(item.garment3d.baseColor);
      } else { setOwnPrint(null); setTopColor(hex); }
    } else {
      setBottomId(item.id);
      setBottomSampleId(null);
      if (item.garment3d?.category === 'pants' && item.textureUrl) {
        setOwnBottomPrint({ kind: 'pants', type: item.type, textureUrl: mediaUrl(item.textureUrl), anchors: item.garment3d.anchors, needsReview: item.garment3d.needsReview });
        setBottomColor(item.garment3d.baseColor);
      } else { setOwnBottomPrint(null); setBottomColor(hex); }
    }
  }
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current || !wardrobe || !figures.length || account === undefined) return;
    deepLinked.current = true;
    const params = new URLSearchParams(window.location.search);
    const topId = params.get('top'), bottomId = params.get('bottom');
    if (topId || bottomId) {
      const top = topId ? wardrobe.find((i) => i.id === topId) : undefined;
      const bottom = bottomId ? wardrobe.find((i) => i.id === bottomId) : undefined;
      if ((topId && !top) || (bottomId && !bottom)) setNotice('Some items of this outfit were not found in your wardrobe.');
      if (top && TOPS.includes(top.type)) pickItem(top, 'top');
      if (bottom && BOTTOMS.includes(bottom.type)) pickItem(bottom, 'bottom');
      const both = top && bottom && figures.find((f) => sameSex(f) && f.garments.top === top.type && wears(f.garments.bottom, bottom.type));
      if (both) setFigureId(both.id);
      return;
    }
    const id = params.get('item');
    const item = id ? wardrobe.find((i) => i.id === id) : undefined;
    if (!item) { if (id) setNotice('This item was not found in your wardrobe.'); return; }
    if (TOPS.includes(item.type)) pickItem(item, 'top');
    else if (BOTTOMS.includes(item.type)) pickItem(item, 'bottom');
    else setNotice(`There's no 3D model for "${GARMENT_LABELS[item.type].toLowerCase()}" yet.`);
  }, [wardrobe, figures, account]);
  const shapeReady = mode === 'demo' || (mode === 'user' && account !== undefined);
  const figureSet = !!account && (account.sex != null || account.bodyShape != null);

  return (
    <main className="fit-main">
      <div className="profile-heading fit-heading">
        <div>
          <span className="profile-kicker">FITTING ROOM</span>
          <h1>3D model</h1>
          <p>{signedIn
            ? 'Your clothes on your figure. Rotate the model with your mouse or finger.'
            : 'A demo: adjust the figure and see clothes on the mannequin. Rotate the model with your mouse or finger.'}</p>
        </div>
      </div>

      <div className="fit-layout">
        <section className="fit-stage" aria-label="Mannequin">
          {figureError ? <div className="fit-canvas fit-loading" role="alert">{figureError}</div>
            : figure && shapeReady ? <FigureViewer figure={figure} weights={shown} heightCm={shape.heightCm} palette={palette} view={view} viewNonce={viewNonce} prints={prints} />
              : <div className="fit-canvas fit-loading">Loading model…</div>}
          {((topPrint && ownPrint?.needsReview) || (bottomPrint && ownBottomPrint?.needsReview)) && <p className="fit-warning" role="status">The points on this item's photo were detected with low confidence, so the print may be slightly off.</p>}
          <div className="fit-views" role="group" aria-label="View">
            {VIEWS.map((v) => (
              <button key={v.id} type="button" className={view === v.id ? 'is-active' : ''} aria-pressed={view === v.id} onClick={() => { setView(v.id); setViewNonce((n) => n + 1); }}>{v.label}</button>
            ))}
            <ReportProblem kind="FITTING_3D" page="/fitting" label="Report" title="Report a problem with the model" className="fit-views-report"
              itemIds={[topId, bottomId].filter((id): id is string => !!id && !!wardrobe?.some((i) => i.id === id))}
              context={{ figureId, view, heightCm: Math.round(shape.heightCm),...(printId ? { topSample: printId } : {}), ...(bottomSampleId ? { bottomSample: bottomSampleId } : {}) }} />
          </div>
        </section>

        <aside className="fit-panel">
          {(mode === 'demo' ? figures.length : mode === 'user' ? ownFigures.length : 0) > 1 && (
            <section className="profile-panel">
              <h2>Outfit</h2>
              {mode === 'demo' && figures.some((f) => f.sex === 'female') && (
                <div className="fit-sex" role="group" aria-label="Mannequin">
                  {([['male', 'Men'], ['female', 'Women']] as const).map(([v, l]) => <button key={v} type="button" className={sex === v ? 'is-active' : ''} aria-pressed={sex === v} onClick={() => switchSex(v)}>{l}</button>)}
                </div>
              )}
              <div className="fit-presets" role="group" aria-label="Outfit">
                {figures.filter(sameSex).map((f) => (
                  <button key={f.id} type="button" className={figureId === f.id ? 'is-active' : ''} aria-pressed={figureId === f.id} onClick={() => setFigureId(f.id)}>{f.label}</button>
                ))}
              </div>
            </section>
          )}

          {mode === 'demo' && samples.some((g) => !g.needsReview && g.category === 'tshirt') && (
            <section className="profile-panel">
              <div className="fit-panel-head">
                <h2>Photo on T-shirt</h2>
                {printId && <button type="button" className="profile-reset" onClick={() => setPrintId(null)}>Remove</button>}
              </div>
              <div className="fit-items">
                <ul>
                  {samples.filter((g) => !g.needsReview && g.category === 'tshirt').map((g) => (
                    <li key={g.id}>
                      <button type="button" className={printId === g.id ? 'is-active' : ''} aria-pressed={printId === g.id} onClick={() => { setOwnPrint(null); setTopId(null); setPrintId(g.id); }} title="Photo from an open dataset (CC0)">
                        <img src={g.textureUrl} alt="T-shirt photo" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="fit-note">The T-shirt front comes from the photo, using the mask and landmarks. The back and sides aren't visible in the shot, so they use the garment's main color. Samples come from an open photo dataset (CC0); shots whose points need manual confirmation are not shown here.</p>
            </section>
          )}

          {mode === 'demo' && samples.some((g) => !g.needsReview && g.category === 'pants' && figures.some((f) => wears(f.garments.bottom, g.type))) && (
            <section className="profile-panel">
              <div className="fit-panel-head">
                <h2>Photo on pants</h2>
                {bottomSampleId && <button type="button" className="profile-reset" onClick={() => setBottomSampleId(null)}>Remove</button>}
              </div>
              <div className="fit-items">
                <ul>
                  {samples.filter((g) => !g.needsReview && g.category === 'pants' && figures.some((f) => wears(f.garments.bottom, g.type))).map((g) => (
                    <li key={g.id}>
                      <button type="button" className={bottomSampleId === g.id ? 'is-active' : ''} aria-pressed={bottomSampleId === g.id} onClick={() => { setOwnBottomPrint(null); setBottomId(null); setBottomSampleId(g.id); }} title="Photo from an open dataset (CC0)">
                        <img src={g.textureUrl} alt="Pants photo" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="fit-note">The pants front comes from the photo, using the mask and landmarks: waistband, crotch and leg hems. The back and sides use the main color. Jeans go onto the trousers.</p>
            </section>
          )}

          {mode !== 'pending' && <section className="profile-panel">
            <h2>Clothes</h2>
            {signedIn ? (
              wardrobe === null ? <p className="fit-hint">Loading wardrobe…</p> : (
                <>
                  <ItemRow title="Top" items={tops} selected={topId} onPick={(i) => pickItem(i, 'top')} hasModel={(t) => ownFigures.some((f) => f.garments.top === t)} empty="No tops in your wardrobe: T-shirts, sweaters, jackets." />
                  <ItemRow title="Bottom" items={bottoms} selected={bottomId} onPick={(i) => pickItem(i, 'bottom')} hasModel={(t) => ownFigures.some((f) => wears(f.garments.bottom, t))} empty="No bottoms in your wardrobe: pants, jeans, skirts." />
                  {notice && <p className="fit-notice" role="status">{notice}</p>}
                  {(!tops.length || !bottoms.length) && <Link className="fit-link" href="/profile">Add items to your wardrobe →</Link>}
                </>
              )
            ) : (
              <>
                <Swatches title="Top color" ids={QUICK_TOPS} value={topColor} onPick={setTopColor} />
                <Swatches title="Bottom color" ids={QUICK_BOTTOMS} value={bottomColor} onPick={setBottomColor} />
                <p className="fit-hint"><Link href="/login">Sign in</Link> to try on clothes from your wardrobe.</p>
              </>
            )}
            <p className="fit-note">An item only goes on the matching garment of the model: T-shirt on T-shirt, pants on pants. A T-shirt marked 3D carries the print from its own photo; the others carry over their color.</p>
          </section>}

          {mode === 'demo' && (
            <section className="profile-panel">
              <div className="fit-panel-head">
                <h2>Figure</h2>
                <button type="button" className="profile-reset" onClick={() => setDemoShape(defaultShape(sex))}>Reset</button>
              </div>
              <FigureControls shape={demoShape} onChange={setDemoShape} sex={sex} range={figure?.range} disabled={!figure} />
            </section>
          )}

          {mode === 'user' && account !== undefined && (
            <section className="profile-panel">
              <h2>Figure</h2>
              {account === null
                ? <p className="fit-hint" role="status">Could not load your figure from the profile, so the standard one is shown.</p>
                : <p className="fit-hint">{userSex === 'female' ? "Women's" : "Men's"} figure, {shape.heightCm} cm.{figureSet ? '' : " You haven't set up your figure yet, so the standard one is shown."}</p>}
              <p className="fit-note">Gender and body shape belong to your profile and are changed only in the settings.</p>
              <Link className="fit-link" href="/profile/settings">{figureSet ? 'Change in settings →' : 'Set up in settings →'}</Link>
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}

function ItemRow({ title, items, selected, onPick, empty, hasModel }: {
  title: string; items: WardrobeItem[]; selected: string | null; onPick: (i: WardrobeItem) => void; empty: string;
  hasModel: (type: string) => boolean;
}) {
  return (
    <div className="fit-items">
      <span className="wardrobe-label">{title}</span>
      {items.length ? (
        <ul>
          {items.map((i) => (
            <li key={i.id}>
              <button type="button" className={`${selected === i.id ? 'is-active' : ''}${hasModel(i.type) ? '' : ' no-model'}`} aria-pressed={selected === i.id} onClick={() => onPick(i)} title={`${GARMENT_LABELS[i.type]}, ${itemColorLabel(i).toLowerCase()}${hasModel(i.type) ? '' : ' (no 3D model for this item yet)'}`}>
                <ItemPicture item={i} alt={`${GARMENT_LABELS[i.type]}, ${itemColorLabel(i).toLowerCase()}`} />
                <i style={{ background: itemHex(i) }} aria-hidden />
                {!hasModel(i.type) && <em className="fit-nomodel">no model</em>}
                {i.garment3d && <b className="fit-3d">3D</b>}
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="fit-hint">{empty}</p>}
    </div>
  );
}

function Swatches({ title, ids, value, onPick }: { title: string; ids: string[]; value: string; onPick: (hex: string) => void }) {
  return (
    <div className="fit-items">
      <span className="wardrobe-label">{title}</span>
      <div className="wardrobe-swatches" role="radiogroup" aria-label={title}>
        {ids.map((id) => {
          const c = COLORS.find((x) => x.id === id)!;
          return <button key={id} type="button" role="radio" aria-checked={value === c.hex} aria-label={c.label} title={c.label} className={value === c.hex ? 'is-active' : ''} style={{ background: c.hex }} onClick={() => onPick(c.hex)} />;
        })}
      </div>
    </div>
  );
}
