'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiError, FitTag, GarmentType, ItemAttributes, OutfitItem, UserProfile, WardrobeItem, addWardrobeItem, deleteWardrobeItem, getWardrobe,
  updateWardrobeItem,
} from '../../lib/api';
import { COLORS, FIT_LABELS, GARMENT_LABELS, colorById, itemColorLabel, itemHex, nearestPaletteColor, suggestColor } from '../../lib/labels';
import ItemPicture, { GarmentTemplate } from '../components/GarmentPicture';
import type { Analysis } from '../../lib/garment/analyze';
import type { TypeSuggestion } from '../../lib/garment/garmentType';
import type { PhotoAnchors, PhotoPointName } from '../../lib/figure/photoMap';
import { sleeveFromAnchors } from '../../lib/garment/look';
import OutfitFigure from '../looks/OutfitFigure';

const MAX_BYTES = 8 * 1024 * 1024;
const ANALYSABLE: GarmentType[] = ['TSHIRT', 'SHIRT', 'HOODIE', 'SWEATER', 'CARDIGAN', 'BLAZER', 'JACKET', 'COAT', 'PANTS', 'JEANS'];
const LONG_TOPS: GarmentType[] = ['SHIRT', 'HOODIE', 'SWEATER', 'CARDIGAN', 'BLAZER', 'JACKET', 'COAT'];
const ANALYSING_LABEL: Partial<Record<GarmentType, string>> = { TSHIRT: 'T-shirt', SHIRT: 'shirt', HOODIE: 'hoodie', SWEATER: 'sweater', CARDIGAN: 'cardigan', BLAZER: 'blazer', JACKET: 'jacket', COAT: 'coat', PANTS: 'pants', JEANS: 'jeans' };
const ACCEPT = 'image/jpeg,image/png,image/webp';

type Filter = 'ALL' | GarmentType;

type Owner = Pick<UserProfile, 'sex' | 'bodyShape'> | null;

export default function Wardrobe({ onCountChange, onAuthExpired, owner = null }: {
  onCountChange?: (count: number) => void;
  onAuthExpired: () => void;
  owner?: Owner;
}) {
  const [items, setItems] = useState<WardrobeItem[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState('');

  useEffect(() => {
    let active = true;
    setLoadError('');
    getWardrobe().then((list) => { if (active) setItems(list); }).catch((err: unknown) => {
      if (!active) return;
      if (err instanceof ApiError && err.status === 401) { onAuthExpired(); return; }
      setLoadError(err instanceof Error ? err.message : 'Could not load your wardrobe.');
    });
    return () => { active = false; };
  }, [attempt, onAuthExpired]);

  useEffect(() => { if (items) onCountChange?.(items.length); }, [items, onCountChange]);

  function fail(err: unknown) {
    if (err instanceof ApiError && err.status === 401) { onAuthExpired(); return; }
    setRowError(err instanceof Error ? err.message : 'Could not complete the action.');
  }

  async function changeFit(item: WardrobeItem, fitTag: FitTag) {
    setBusyId(item.id); setRowError('');
    try {
      const updated = await updateWardrobeItem(item.id, { fitTag });
      setItems((list) => list?.map((x) => (x.id === item.id ? updated : x)) ?? null);
    } catch (err) { fail(err); } finally { setBusyId(null); }
  }

  async function remove(item: WardrobeItem) {
    if (!window.confirm(`Remove "${GARMENT_LABELS[item.type]}" from your wardrobe?${item.imageUrl ? ' The photo will be deleted too.' : ''}`)) return;
    setBusyId(item.id); setRowError('');
    try {
      await deleteWardrobeItem(item.id);
      setItems((list) => list?.filter((x) => x.id !== item.id) ?? null);
    } catch (err) { fail(err); } finally { setBusyId(null); }
  }

  const types = items ? Array.from(new Set(items.map((i) => i.type))) : [];
  const visible = items?.filter((i) => filter === 'ALL' || i.type === filter) ?? [];

  return (
    <section className="profile-panel wardrobe" aria-labelledby="wardrobe-title">
      <div className="wardrobe-head">
        <div>
          <span className="profile-kicker">WARDROBE</span>
          <h2 id="wardrobe-title">My items</h2>
          <p>One item per photo, or just its type and color: then it is drawn from a template in that color.</p>
        </div>
        {!adding && !!items?.length && <button type="button" className="wardrobe-add-btn" onClick={() => setAdding(true)}>+ Add item</button>}
      </div>

      {adding && (
        <AddItemForm
          owner={owner}
          onCancel={() => setAdding(false)}
          onAdded={(item) => { setItems((list) => [item, ...(list ?? [])]); setAdding(false); setFilter('ALL'); }}
          onAuthExpired={onAuthExpired}
        />
      )}

      {loadError ? (
        <div className="wardrobe-empty" role="alert"><p>{loadError}</p><button className="secondary" onClick={() => setAttempt((v) => v + 1)}>Try again</button></div>
      ) : !items ? (
        <p className="profile-loading" role="status">Loading wardrobe…</p>
      ) : items.length === 0 ? (
        !adding && (
          <div className="wardrobe-empty">
            <strong>Your wardrobe is empty</strong>
            <p>Start with what you wear most often, like a T-shirt or jeans.</p>
            <button type="button" className="wardrobe-add-btn" onClick={() => setAdding(true)}>+ Add your first item</button>
          </div>
        )
      ) : (
        <>
          {types.length > 1 && (
            <div className="wardrobe-filters" role="group" aria-label="Filter by type">
              <button type="button" className={filter === 'ALL' ? 'is-active' : ''} aria-pressed={filter === 'ALL'} onClick={() => setFilter('ALL')}>All · {items.length}</button>
              {types.map((t) => (
                <button key={t} type="button" className={filter === t ? 'is-active' : ''} aria-pressed={filter === t} onClick={() => setFilter(t)}>
                  {GARMENT_LABELS[t]} · {items.filter((i) => i.type === t).length}
                </button>
              ))}
            </div>
          )}
          {rowError && <p className="error" role="alert">{rowError}</p>}
          <ul className="wardrobe-grid">
            {visible.map((item) => {
              const colorLabel = itemColorLabel(item);
              return (
                <li key={item.id} className={`wardrobe-card${busyId === item.id ? ' is-busy' : ''}`}>
                  <div className="wardrobe-photo">
                    <ItemPicture item={item} alt={`${GARMENT_LABELS[item.type]}, ${colorLabel.toLowerCase()}${item.imageUrl ? '' : ', drawn from a template'}`} lazy />
                    <span className={`wardrobe-fit fit-${item.fitTag.toLowerCase()}`}>{FIT_LABELS[item.fitTag]}</span>
                    {item.garment3d && <span className={`wardrobe-3d${item.garment3d.needsReview ? ' is-review' : ''}`} title={item.garment3d.needsReview ? 'Transferred to 3D, but the points need checking' : 'Photo transferred to the 3D model'}>3D</span>}
                  </div>
                  <div className="wardrobe-info">
                    <strong>{GARMENT_LABELS[item.type]}</strong>
                    <span className="wardrobe-color"><i style={{ background: itemHex(item) }} aria-hidden />{colorLabel}</span>
                    {!item.imageUrl && <small className="wardrobe-no-photo">No photo · drawn from a template</small>}
                    {item.attributes && (item.attributes.pattern === 'pattern' || item.attributes.sleeve) && <span className="wardrobe-attr-line">
                      {[item.attributes.pattern === 'pattern' && `pattern${item.attributes.secondaryColor ? ` with ${colorById(item.attributes.secondaryColor)?.label.toLowerCase() ?? item.attributes.secondaryColor}` : ''}`,
                        item.attributes.sleeve && `${item.attributes.sleeve} sleeve`].filter(Boolean).join(' · ')}
                    </span>}
                    <Link className="wardrobe-try" href={`/fitting?item=${encodeURIComponent(item.id)}`}>Try on in 3D →</Link>
                  </div>
                  <div className="wardrobe-actions">
                    <label className="wardrobe-sr" htmlFor={`fit-${item.id}`}>Fit</label>
                    <select id={`fit-${item.id}`} value={item.fitTag} disabled={busyId === item.id} onChange={(e) => changeFit(item, e.target.value as FitTag)}>
                      {(Object.keys(FIT_LABELS) as FitTag[]).map((f) => <option key={f} value={f}>{FIT_LABELS[f]}</option>)}
                    </select>
                    <button type="button" className="wardrobe-remove" disabled={busyId === item.id} onClick={() => remove(item)} aria-label={`Remove: ${GARMENT_LABELS[item.type]}`}>Remove</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

type Pt = { x: number; y: number };
const POINT_LABELS: Record<PhotoPointName, string> = {
  neck_left: 'Collar, left', neck_right: 'Collar, right', neck_bottom: 'Neckline bottom', shoulder_left: 'Shoulder, left', shoulder_right: 'Shoulder, right',
  armpit_left: 'Armpit, left', armpit_right: 'Armpit, right', cuff_left_top: 'Cuff left, top', cuff_left_bottom: 'Cuff left, bottom',
  cuff_right_top: 'Cuff right, top', cuff_right_bottom: 'Cuff right, bottom', hem_left: 'Hem, left', hem_right: 'Hem, right',
};

function PointEditor({ analysis, onDone, onCancel }: { analysis: Analysis; onDone: (points: Record<PhotoPointName, Pt>) => void; onCancel: () => void }) {
  const edit = analysis.edit!;
  const [points, setPoints] = useState(edit.points);
  const [drag, setDrag] = useState<PhotoPointName | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const r = Math.max(6, Math.min(edit.width, edit.height) * 0.018);
  function toImage(e: React.PointerEvent): Pt | null {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: Math.max(0, Math.min(edit.width, p.x)), y: Math.max(0, Math.min(edit.height, p.y)) };
  }
  const line = (a: PhotoPointName, b: PhotoPointName) => <line key={a + b} x1={points[a].x} y1={points[a].y} x2={points[b].x} y2={points[b].y} />;
  return (
    <div className="point-editor">
      <p><b>Adjust the points.</b> Drag each point into place: collar, shoulders, armpits, cuff edges, hem corners. "Left" and "right" are as seen in the photo.</p>
      <svg
        ref={svg} viewBox={`0 0 ${edit.width} ${edit.height}`} role="img" aria-label="Garment photo with points"
        onPointerMove={(e) => { if (!drag) return; const p = toImage(e); if (p) setPoints((ps) => ({ ...ps, [drag]: p })); }}
        onPointerUp={() => setDrag(null)} onPointerLeave={() => setDrag(null)}
      >
        <image href={edit.backdrop} width={edit.width} height={edit.height} />
        <g className="point-editor-lines">
          {line('neck_left', 'shoulder_left')}{line('shoulder_left', 'cuff_left_top')}{line('cuff_left_top', 'cuff_left_bottom')}
          {line('cuff_left_bottom', 'armpit_left')}{line('armpit_left', 'hem_left')}{line('hem_left', 'hem_right')}
          {line('hem_right', 'armpit_right')}{line('armpit_right', 'cuff_right_bottom')}{line('cuff_right_bottom', 'cuff_right_top')}
          {line('cuff_right_top', 'shoulder_right')}{line('shoulder_right', 'neck_right')}{line('neck_right', 'neck_bottom')}{line('neck_bottom', 'neck_left')}
        </g>
        {(Object.keys(POINT_LABELS) as PhotoPointName[]).map((k) => (
          <circle
            key={k} cx={points[k].x} cy={points[k].y} r={drag === k ? r * 1.4 : r} className={drag === k ? 'is-drag' : ''}
            onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); setDrag(k); }}
          ><title>{POINT_LABELS[k]}</title></circle>
        ))}
      </svg>
      <div className="profile-save-row">
        <button type="button" className="primary" onClick={() => onDone(points)}>Points look good</button>
        <button type="button" className="profile-reset" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function AddItemForm({ owner, onCancel, onAdded, onAuthExpired }: {
  owner: Owner;
  onCancel: () => void;
  onAdded: (item: WardrobeItem) => void;
  onAuthExpired: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [type, setType] = useState<GarmentType>('TSHIRT');
  const [color, setColor] = useState('black');
  const [customHex, setCustomHex] = useState<string | null>(null);
  const [colorHint, setColorHint] = useState<string | null>(null);
  const colorByUser = useRef(false);
  const [fitTag, setFitTag] = useState<FitTag>('GOOD');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [analysing, setAnalysing] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const [editing, setEditing] = useState(false);
  const [typeHint, setTypeHint] = useState<TypeSuggestion | null>(null);
  const [typeSource, setTypeSource] = useState<'photo' | 'user' | null>(null);
  const [classifying, setClassifying] = useState(false);
  const [attrs, setAttrs] = useState<ItemAttributes | null>(null);
  const runId = useRef(0);
  const pickId = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const id = ++runId.current;
    setAnalysis(null); setAnalysisError(''); setEditing(false);
    if (!file || classifying || !ANALYSABLE.includes(type)) { setAnalysing(false); return; }
    setAnalysing(true);
    import('../../lib/garment/analyze').then((m) => (type === 'TSHIRT' ? m.analyzeTShirtPhoto(file) : LONG_TOPS.includes(type) ? m.analyzeTShirtPhoto(file, 'top') : m.analyzePantsPhoto(file))).then((a) => {
      if (id !== runId.current) return;
      setAnalysis(a);
      suggest(nearestPaletteColor(a.pkg.baseColor));
    }).catch((e: unknown) => {
      if (id === runId.current) setAnalysisError(e instanceof Error ? e.message : 'Could not analyze the photo.');
    }).finally(() => { if (id === runId.current) setAnalysing(false); });
  }, [file, type, classifying]);

  useEffect(() => {
    if (!file || analysing || classifying) { if (!file) setAttrs(null); return; }
    let active = true;
    import('../../lib/garment/attributes').then((m) => m.describePhoto(file, analysis ? { blob: analysis.texture, baseColor: analysis.pkg.baseColor } : undefined)).then((a) => {
      if (!active || !a) return;
      const sleeve = analysis && analysis.pkg.category !== 'pants' && !['BLAZER', 'JACKET', 'COAT'].includes(type) ? sleeveFromAnchors(analysis.pkg.anchors as PhotoAnchors) ?? undefined : undefined;
      setAttrs({ pattern: a.pattern, tone: a.tone, ...(a.secondaryColor ? { secondaryColor: a.secondaryColor } : {}), ...(sleeve ? { sleeve } : {}) });
    }).catch(() => { if (active) setAttrs(null); });
    return () => { active = false; };
  }, [file, analysis, analysing, classifying, type]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const model = file && analysis && ANALYSABLE.includes(type) ? analysis : null;
  const [textureUrl, setTextureUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!model) { setTextureUrl(null); return; }
    const url = URL.createObjectURL(model.texture);
    setTextureUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [model]);

  function suggest(c: string) {
    setColorHint(c);
    if (colorByUser.current) return;
    setColor(c); setCustomHex(null);
  }
  function chooseSwatch(id: string) { colorByUser.current = true; setColor(id); setCustomHex(null); }
  function chooseCustom(value: string) {
    const hex = value.toLowerCase();
    colorByUser.current = true;
    const swatch = COLORS.find((c) => c.hex === hex);
    if (swatch) { setColor(swatch.id); setCustomHex(null); return; }
    setColor(nearestPaletteColor(hex)); setCustomHex(hex);
  }
  function clearPhoto() {
    pickId.current++;
    setFile(null); setPreview(null); setError('');
    setTypeHint(null); setClassifying(false); setColorHint(null);
    if (typeSource === 'photo') setTypeSource(null);
    if (input.current) input.current.value = '';
  }

  async function pick(next: File | undefined) {
    setError('');
    if (!next) return;
    if (!ACCEPT.split(',').includes(next.type)) { setError('Please use a JPEG, PNG or WebP file.'); return; }
    if (next.size > MAX_BYTES) { setError('The photo is larger than 8 MB. Make it smaller and try again.'); return; }
    const id = ++pickId.current;
    colorByUser.current = false;
    setFile(next);
    setPreview(URL.createObjectURL(next));
    setTypeHint(null); setTypeSource(null); setClassifying(true);
    const [suggested] = await Promise.all([
      suggestColor(next),
      import('../../lib/garment/category').then((m) => m.suggestTypeFromPhoto(next)).then((s) => {
        if (id !== pickId.current) return;
        setTypeHint(s);
        if (s.type) { setType(s.type); setTypeSource('photo'); }
      }).catch(() => { })
        .finally(() => { if (id === pickId.current) setClassifying(false); }),
    ]);
    if (suggested && id === pickId.current) suggest(suggested);
  }

  function chooseType(t: GarmentType) { setType(t); setTypeSource('user'); }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true); setError('');
    try {
      const pkg = model ? { pkg: model.pkg, texture: model.texture } : undefined;
      onAdded(await addWardrobeItem(file, { type, dominantColor: color, colorHex: customHex, fitTag }, pkg, (file && attrs) || undefined));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) { onAuthExpired(); return; }
      setError(err instanceof Error ? err.message : 'Could not add the item.');
    } finally { setSaving(false); }
  }

  const shownHex = itemHex({ dominantColor: color, colorHex: customHex }, '#1b1b1f');
  const colorName = itemColorLabel({ dominantColor: color, colorHex: customHex });

  const draft = useMemo<OutfitItem[]>(() => [{
    id: 'new-item', type, dominantColor: color, colorHex: customHex, fitTag, imageUrl: null,
    garment3d: model && textureUrl ? model.pkg : null, textureUrl: model ? textureUrl : null,
  }], [type, color, customHex, fitTag, model, textureUrl]);
  const previewNote = type === 'ACCESSORY' ? 'Accessories are not shown on the 3D model.'
    : file && ANALYSABLE.includes(type) && analysing ? 'Analyzing the photo: its print appears here when it is done.'
      : model ? 'The front from your photo, the back and sides in its main color. Drag to turn.'
        : file ? 'In its color: the photo is not transferred to 3D for this item. Drag to turn.'
          : 'In its color, as the fitting room shows it. Drag to turn.';

  return (
    <form className="wardrobe-form" onSubmit={submit}>
      <fieldset disabled={saving}>
        <legend>New item</legend>
        <div className="wardrobe-form-grid has-preview">
          <div className="wardrobe-drop-col">
            <button
              type="button"
              className={`wardrobe-drop${preview ? ' has-image' : ' is-template'}`}
              onClick={() => input.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
            >
              {preview ? <img src={preview} alt="Selected photo" /> : (
                <>
                  <GarmentTemplate type={type} hex={shownHex} label={`${GARMENT_LABELS[type]} template, ${colorName.toLowerCase()}`} />
                  <span><b>Add a photo</b><small>Optional: without one, the item is drawn like this. JPEG, PNG or WebP up to 8 MB.</small></span>
                </>
              )}
            </button>
            {file && <button type="button" className="wardrobe-photo-remove" onClick={clearPhoto}>Remove photo</button>}
          </div>
          <input ref={input} type="file" accept={ACCEPT} capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} />

          <div className="wardrobe-form-fields">
            <div className="field">
              <label htmlFor="new-type">Item type</label>
              <select id="new-type" value={type} onChange={(e) => chooseType(e.target.value as GarmentType)} aria-describedby="new-type-hint">
                {(Object.keys(GARMENT_LABELS) as GarmentType[]).map((t) => <option key={t} value={t}>{GARMENT_LABELS[t]}</option>)}
              </select>
              <small id="new-type-hint" className="wardrobe-type-hint" role="status" aria-live="polite">
                {classifying && 'Recognizing the item in the photo…'}
                {!classifying && typeSource === 'photo' && typeHint?.type && (
                  <>
                    {typeHint.confident ? 'Recognized from the photo, please check.' : 'Best guess from the photo, not sure. Please check.'}
                    {typeHint.alternatives.length > 0 && <span className="wardrobe-type-alts"> Or:{typeHint.alternatives.map((t) => (
                      <button key={t} type="button" onClick={() => chooseType(t)}>{GARMENT_LABELS[t]}</button>
                    ))}</span>}
                  </>
                )}
                {!classifying && file && typeHint && !typeHint.type && 'Could not recognize the item. Please choose the type.'}
                {!classifying && typeSource === 'user' && 'Chosen by you.'}
              </small>
            </div>
            <div className="field">
              <span className="wardrobe-label" id="new-color-label">Main color</span>
              <div className="wardrobe-swatches" role="radiogroup" aria-labelledby="new-color-label">
                {COLORS.map((c) => (
                  <button
                    key={c.id} type="button" role="radio" aria-checked={!customHex && color === c.id} title={c.label} aria-label={c.label}
                    className={!customHex && color === c.id ? 'is-active' : ''} style={{ background: c.hex }} onClick={() => chooseSwatch(c.id)}
                  />
                ))}
                <label className={`wardrobe-swatch-custom${customHex ? ' is-active' : ''}`} title="Any color" style={customHex ? { background: customHex } : undefined}>
                  <input type="color" value={shownHex} onChange={(e) => chooseCustom(e.target.value)} aria-label="Any color" />
                  {!customHex && <b aria-hidden>+</b>}
                </label>
              </div>
              <small>
                {customHex
                  ? <>Your color {customHex} · counts as {colorById(color)?.label.toLowerCase()} when outfits are matched</>
                  : <>{colorName}{colorHint && colorHint === color ? ' (suggested from the photo, please check)' : ''}</>}
              </small>
            </div>
            {attrs && <div className="field wardrobe-attrs">
              <span className="wardrobe-label" id="new-attrs-label">Also from the photo</span>
              <div className="wardrobe-segment" role="radiogroup" aria-labelledby="new-attrs-label">
                {(['solid', 'pattern'] as const).map((p) => <button type="button" key={p} role="radio" aria-checked={attrs.pattern === p}
                  className={attrs.pattern === p ? 'is-active' : ''} onClick={() => setAttrs({ ...attrs, pattern: p, ...(p === 'solid' ? { secondaryColor: undefined } : {}) })}>
                  {p === 'solid' ? 'One color' : 'Pattern / print'}</button>)}
              </div>
              <small>
                {[attrs.pattern === 'pattern' && attrs.secondaryColor && `with ${colorById(attrs.secondaryColor)?.label.toLowerCase()}`,
                  attrs.sleeve && `${attrs.sleeve} sleeve`, attrs.tone && `${attrs.tone} tone`].filter(Boolean).join(' · ')}
                {' '}— used to match outfits; please check.
              </small>
            </div>}
            <div className="field">
              <span className="wardrobe-label" id="new-fit-label">How it fits</span>
              <div className="wardrobe-segment" role="radiogroup" aria-labelledby="new-fit-label">
                {(Object.keys(FIT_LABELS) as FitTag[]).map((f) => (
                  <button key={f} type="button" role="radio" aria-checked={fitTag === f} className={fitTag === f ? 'is-active' : ''} onClick={() => setFitTag(f)}>{FIT_LABELS[f]}</button>
                ))}
              </div>
            </div>
          </div>

          <div className="wardrobe-preview" role="group" aria-labelledby="new-preview-label">
            <span className="wardrobe-label" id="new-preview-label">On your 3D model</span>
            <OutfitFigure items={draft} wear="all" view="threequarter" owner={owner} interactive />
            <small role="status" aria-live="polite">{previewNote}</small>
          </div>
        </div>
        {ANALYSABLE.includes(type) && file && (
          <div className={`wardrobe-analysis${analysis?.pkg.needsReview ? ' is-review' : analysis ? ' is-ok' : ''}`} role="status" aria-live="polite">
            {analysing && <p><b>Detecting the {ANALYSING_LABEL[type]} in the photo…</b> The mask, points and color are computed right on this device. The photo isn't sent anywhere.</p>}
            {analysisError && <p><b>Could not analyze the photo.</b> The item will be saved without a 3D print. {analysisError}</p>}
            {analysis && editing && (
              <PointEditor
                analysis={analysis} onCancel={() => setEditing(false)}
                onDone={(points) => { import('../../lib/garment/analyze').then((m) => { setAnalysis(m.withUserPoints(analysis, points)); setEditing(false); }); }}
              />
            )}
            {analysis && !editing && (
              <div className="wardrobe-analysis-row">
                <img src={analysis.preview} alt="Garment mask and detected points" />
                <div>
                  {analysis.pkg.needsReview
                    ? <p><b>The print will be transferred to 3D, but the points need checking.</b> {[analysis.pkg.landmarkStatus !== 'ok' && 'Points detected with low confidence.', analysis.pkg.maskQuality !== 'ok' && 'The mask looks questionable.', ...analysis.pkg.anchorIssues].filter(Boolean).join(' ')}</p>
                    : <p><b>Done: the photo will be transferred to the 3D model.</b> The front comes from the photo; the back and sides use the main color.</p>}
                  <small>
                    {analysis.pkg.pointsSource === 'user' ? 'Points placed by hand' : `Analyzed in ${(analysis.ms / 1000).toFixed(1)} s`} · main color {analysis.pkg.baseColor}
                  </small>
                  {analysis.edit && <button type="button" className="wardrobe-edit-points" onClick={() => setEditing(true)}>{analysis.pkg.needsReview ? 'Adjust points' : 'Check points'}</button>}
                </div>
              </div>
            )}
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="profile-save-row">
          <button className="primary" type="submit" disabled={analysing || editing || classifying}>{saving ? 'Saving…' : classifying ? 'Recognizing…' : analysing ? 'Analyzing…' : 'Add to wardrobe'}</button>
          <button type="button" className="profile-reset" onClick={onCancel}>Cancel</button>
        </div>
      </fieldset>
    </form>
  );
}
