'use client';

import { GAIN, WEIGHT_NAMES, ZERO, type Weights } from '../../lib/figure/deform';
import { BODY_TYPES, describeZ, pinFromSlider, solveShape, type Girth } from '../../lib/figure/proportions';
import {
  FREE_WEIGHT_LIMIT, HEIGHT_MAX, HEIGHT_MIN, WEIGHT_Z_MAX, WEIGHT_Z_MIN, isLinked, shownWeights, weightAtSameHeight, withoutWeight,
  type BodyShape, type FigureSex,
} from '../../lib/figure/bodyShape';

const SLIDERS: { key: keyof Weights; label: string }[] = [
  { key: 'chest', label: 'Chest' }, { key: 'waist', label: 'Waist' }, { key: 'hip', label: 'Hips' },
  { key: 'shoulders', label: 'Shoulders' }, { key: 'arms', label: 'Arms' }, { key: 'thighs', label: 'Legs' },
];

const PRESETS: { id: string; label: string; w: Partial<Weights> }[] = [
  { id: 'base', label: 'Regular', w: {} },
  { id: 'slim', label: 'Slim', w: { chest: -0.6, waist: -0.8, hip: -0.5, shoulders: -0.5, arms: -0.6, thighs: -0.6 } },
  { id: 'athletic', label: 'Athletic', w: { chest: 0.8, waist: -0.6, hip: -0.2, shoulders: 1, arms: 0.7, thighs: 0.4 } },
  { id: 'round', label: 'Full', w: { chest: 0.4, waist: 1, hip: 0.8, shoulders: -0.3, arms: 0.2, thighs: 0.6 } },
];

export const signed = (v: number) => (Math.abs(v) < 0.005 ? '0' : `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}%`);

export default function FigureControls({ shape, onChange, sex, range, disabled = false, variant = 'demo' }: {
  shape: BodyShape; onChange: (next: BodyShape) => void; sex: FigureSex;
  range?: Record<keyof Weights, number>; disabled?: boolean; variant?: 'demo' | 'profile';
}) {
  const profile = variant === 'profile';
  const linked = isLinked(shape, sex);
  const freeWeight = profile && !linked;
  const solved = solveShape(shape);
  const shown = shownWeights(shape, sex, range, { freeWeight: profile });
  const clampTo = (k: keyof Weights, v: number) => { const r = range?.[k] ?? 1; return Math.max(-r, Math.min(r, v)); };
  const set = (patch: Partial<BodyShape>) => onChange({ ...shape, ...patch });

  function toggleLinked(on: boolean) {
    if (!on) set({ linked: false, weights: shown, weightZ: 0 }); else set({ linked: true, pins: {}, weightZ: 0 });
  }
  function applyPreset(w: Partial<Weights>) {
    const next = { ...ZERO };
    for (const k of WEIGHT_NAMES) next[k] = clampTo(k, w[k] ?? 0);
    set({ weights: next });
  }
  const presetActive = (w: Partial<Weights>) => WEIGHT_NAMES.every((k) => Math.abs(clampTo(k, shape.weights[k]) - clampTo(k, w[k] ?? 0)) < 1e-6);
  const typeActive = (t: (typeof BODY_TYPES)[number]) => Math.abs(t.weightZ - shape.weightZ) < 1e-9
    && WEIGHT_NAMES.every((k) => (t.pins[k] ?? null) === (shape.pins[k] ?? null));

  const linkedToggle = (
    <label className="fit-linked">
      <input type="checkbox" checked={linked} disabled={disabled || sex === 'female'} onChange={(e) => toggleLinked(e.target.checked)} />
      <span>Realistic proportions</span>
    </label>
  );
  const femaleNote = sex === 'female' && (
    <p className="fit-note">
      Linked proportions are built from men&apos;s measurements, so the women&apos;s figure is shaped with the sliders directly.
      {profile && ' Weight makes all girths fuller or slimmer together.'}
    </p>
  );
  const presets = (
    <div className="fit-presets" role="group" aria-label="Body type">
      {linked
        ? BODY_TYPES.map((t) => (
          <button key={t.id} type="button" disabled={disabled} className={typeActive(t) ? 'is-active' : ''} aria-pressed={typeActive(t)} onClick={() => set({ weightZ: t.weightZ, pins: t.pins })}>{t.label}</button>
        ))
        : PRESETS.map((p) => (
          <button key={p.id} type="button" disabled={disabled} className={presetActive(p.w) ? 'is-active' : ''} aria-pressed={presetActive(p.w)} onClick={() => applyPreset(p.w)}>{p.label}</button>
        ))}
    </div>
  );
  const height = (
    <label className="fit-slider">
      <span>Height <b>{shape.heightCm} cm</b></span>
      <input type="range" min={HEIGHT_MIN} max={HEIGHT_MAX} step={1} value={shape.heightCm} disabled={disabled} onChange={(e) => set({ heightCm: Number(e.target.value) })} />
    </label>
  );
  const weight = (linked || profile) && (
    <label className="fit-slider">
      <span>Weight <b>{signed(linked ? solved.weightRatio : weightAtSameHeight(shape.weightZ).weightRatio)}</b></span>
      <input type="range" min={WEIGHT_Z_MIN} max={WEIGHT_Z_MAX} step={0.05} value={shape.weightZ} disabled={disabled} onChange={(e) => set({ weightZ: Number(e.target.value) })} />
      <small className="fit-z">{describeZ(shape.weightZ)} for this height</small>
    </label>
  );
  const girths = SLIDERS.map(({ key, label }) => {
    const r = range?.[key] ?? 1;
    const v = shown[key];
    const atLimit = linked && Math.abs(solved.weights[key]) > r + 1e-6;
    return (
      <label key={key} className="fit-slider">
        <span>{label} <b>{signed(GAIN[key] * v)}</b></span>
        <input
          type="range" min={-r} max={r} step={r / 50} value={v} disabled={disabled}
          onChange={(e) => {
            const nv = Number(e.target.value);
            if (linked) set({ pins: { ...shape.pins, [key]: pinFromSlider(shape, key as Girth, nv) } });
            else if (freeWeight) set({ weights: { ...shape.weights, [key]: Math.max(-FREE_WEIGHT_LIMIT, Math.min(FREE_WEIGHT_LIMIT, withoutWeight(key, nv, shape.weightZ))) } });
            else set({ weights: { ...shape.weights, [key]: nv } });
          }}
        />
        {linked && (
          <small className="fit-z">
            {describeZ(solved.z[key as Girth])}{shape.pins[key as Girth] === undefined ? ' · auto' : ''}{atLimit ? ' · model limit' : ''}
          </small>
        )}
      </label>
    );
  });
  const notes = (
    <>
      {linked && <p className="fit-note">Height and weight change the whole figure, the sliders change the shape at the same weight; the rest follows the measurements of 4,000 men (ANSUR II). “Typical” means typical for this height and weight. Percentages are relative to the base figure, not centimeters.</p>}
      <p className="fit-note">The sliders are limited to the range where the model stays correct. They are proportions, not measurements in centimeters.</p>
    </>
  );

  if (!profile) return <>{linkedToggle}{femaleNote}{presets}{height}{weight}{girths}{notes}</>;
  return (
    <>
      {height}
      {weight}
      <details className="fit-advanced">
        <summary>Advanced settings<small>body type, proportions, chest, waist, hips…</small></summary>
        <div className="fit-advanced-body">{linkedToggle}{femaleNote}{presets}{girths}{notes}</div>
      </details>
    </>
  );
}
