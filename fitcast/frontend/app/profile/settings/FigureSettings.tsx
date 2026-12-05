'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { listFigures, loadFigure, type Figure, type FigureEntry } from '../../../lib/figure/figure';
import { defaultShape, sexFromApi, shownWeights, type ApiSex, type BodyShape } from '../../../lib/figure/bodyShape';
import FigureControls from '../../fitting/FigureControls';
import type { Palette, View } from '../../fitting/FigureViewer';

const FigureViewer = dynamic(() => import('../../fitting/FigureViewer'), { ssr: false, loading: () => <div className="fit-canvas fit-loading">Loading model…</div> });

const PALETTE: Palette = { skin: '#d3d4d8', top: '#8d9097', bottom: '#1f2f5c', shoes: '#2a2b30' };
const VIEWS: { id: View; label: string }[] = [
  { id: 'front', label: 'Front' }, { id: 'threequarter', label: '3/4' }, { id: 'side', label: 'Side' }, { id: 'back', label: 'Back' },
];
const SEXES: [ApiSex, string][] = [['MALE', 'Men'], ['FEMALE', 'Women']];

export default function FigureSettings({ sex, shape, onSex, onShape, mode = 'settings' }: {
  sex: ApiSex | null; shape: BodyShape; onSex: (sex: ApiSex) => void; onShape: (shape: BodyShape) => void;
  mode?: 'settings' | 'signup';
}) {
  const signup = mode === 'signup';
  const waiting = signup && !sex;
  const figureSex = sexFromApi(sex);
  const [figures, setFigures] = useState<FigureEntry[]>([]);
  const [loaded, setLoaded] = useState<{ id: string; figure: Figure } | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>('threequarter');
  const [viewNonce, setViewNonce] = useState(0);
  useEffect(() => {
    listFigures().then(setFigures).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load the model list.'));
  }, []);
  const entry = useMemo(() => {
    if (waiting) return null;
    const own = figures.filter((f) => (f.sex ?? 'male') === figureSex);
    return own.find((f) => f.garments.top === 'TSHIRT' && !f.inner) ?? own[0] ?? null;
  }, [figures, figureSex, waiting]);
  useEffect(() => {
    if (!entry) return;
    let active = true;
    loadFigure(entry.url).then((f) => { if (active) setLoaded({ id: entry.id, figure: f }); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : 'Could not load the model.'); });
    return () => { active = false; };
  }, [entry]);
  const figure = loaded && loaded.id === entry?.id ? loaded.figure : null;
  const shown = useMemo(() => shownWeights(shape, figureSex, figure?.range, { freeWeight: true }), [shape, figureSex, figure]);

  return (
    <div className="settings-figure-block">
      <div className="settings-figure-title">
        <h3>{signup ? 'Your 3D figure' : '3D model'}</h3>
        <p>{signup
          ? 'The fitting room puts your clothes on this mannequin, so it needs your gender and figure. Height and weight start at the average: set yours. You can change them later in Settings.'
          : 'Your mannequin in the fitting room. Gender and figure are kept with your profile and are only changed here.'}</p>
      </div>
      <div className="settings-figure-sex">
        <span className="settings-label" id="settings-sex-label">Gender</span>
        <div className="fit-sex" role="group" aria-labelledby="settings-sex-label">
          {SEXES.map(([v, l]) => <button key={v} type="button" className={sex === v ? 'is-active' : ''} aria-pressed={sex === v} onClick={() => onSex(v)}>{l}</button>)}
        </div>
        <small>{sex ? "Chooses the men's or women's mannequin and its garments."
          : signup ? "Required: chooses the men's or women's mannequin and its garments."
            : "Not chosen yet: the men's mannequin is shown."}</small>
      </div>
      <div className="settings-figure">
        <div className="fit-stage settings-figure-stage" aria-label="Figure preview">
          {waiting ? <div className="fit-canvas fit-loading">Choose a gender to see your figure.</div>
            : error ? <div className="fit-canvas fit-loading" role="alert">{error}</div>
            : figure
              ? <FigureViewer figure={figure} weights={shown} heightCm={shape.heightCm} palette={PALETTE} view={view} viewNonce={viewNonce} zoom={false} />
              : <div className="fit-canvas fit-loading">Loading model…</div>}
          {!waiting && (
            <div className="fit-views" role="group" aria-label="View">
              {VIEWS.map((v) => (
                <button key={v.id} type="button" className={view === v.id ? 'is-active' : ''} aria-pressed={view === v.id} aria-label={`${v.label} view`} onClick={() => { setView(v.id); setViewNonce((n) => n + 1); }}>{v.label}</button>
              ))}
            </div>
          )}
        </div>
        <div className="settings-figure-controls">
          <div className="fit-panel-head">
            <span className="settings-label">Figure</span>
            <button type="button" className="profile-reset" disabled={waiting} onClick={() => onShape(defaultShape(figureSex))}>Reset</button>
          </div>
          <FigureControls shape={shape} onChange={onShape} sex={figureSex} range={figure?.range} disabled={!figure} variant="profile" />
        </div>
      </div>
    </div>
  );
}
