'use client';

import { useState } from 'react';
import type { EventType, GarmentType, RecommendationStats, Split } from '../../lib/api';
import { EVENT_LABELS, GARMENT_LABELS } from '../../lib/labels';

const FEW = 5;
const PRECIPITATION_LABELS: Record<string, string> = { NONE: 'Dry', RAIN: 'Rain', SNOW: 'Snow', MIXED: 'Rain and snow' };

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const weekLabel = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function Legend() {
  return <div className="dash-legend" aria-hidden><span><i className="is-like" />Liked</span><span><i className="is-dislike" />Skipped</span></div>;
}

function SplitTable({ title, hint, rows, name, empty }: { title: string; hint: string; rows: Split[]; name: (key: string) => string; empty?: string }) {
  const shown = rows.filter((r) => r.likes + r.dislikes > 0 || !empty);
  return <section className="dash-panel dash-chart">
    <div className="dash-panel-heading"><div><h2>{title}</h2><p>{hint}</p></div><Legend /></div>
    {shown.length ? <table className="dash-split">
      <caption className="dash-sr-only">{title}: liked and skipped outfits</caption>
      <thead><tr><th scope="col">{title.split(' by ')[1] ?? 'Group'}</th><th scope="col"><span className="dash-sr-only">Share</span></th><th scope="col">Liked</th><th scope="col">Swipes</th></tr></thead>
      <tbody>{shown.map((r) => {
        const n = r.likes + r.dislikes;
        const thin = n < FEW;
        return <tr key={r.key} className={thin ? 'is-thin' : ''} title={`${name(r.key)}: ${r.likes} liked, ${r.dislikes} skipped`}>
          <th scope="row">{name(r.key)}</th>
          <td className="dash-split-bar">{n ? <span className="dash-bar" aria-hidden>
            {r.likes > 0 && <i className="is-like" style={{ flexGrow: r.likes }} />}
            {r.dislikes > 0 && <i className="is-dislike" style={{ flexGrow: r.dislikes }} />}
          </span> : <span className="dash-bar is-empty" aria-hidden />}</td>
          <td>{n === 0 ? '—' : thin ? <span className="dash-few">few swipes</span> : `${pct(r.likes, n)}%`}</td>
          <td>{n ? `${r.likes} / ${n}` : '0'}</td>
        </tr>;
      })}</tbody>
    </table> : <p className="dash-chart-empty">{empty}</p>}
  </section>;
}

function Weekly({ weeks }: { weeks: RecommendationStats['weekly'] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...weeks.map((w) => w.likes + w.dislikes));
  const current = active === null ? null : weeks[active];
  return <section className="dash-panel dash-chart">
    <div className="dash-panel-heading"><div><h2>Swipes per week</h2><p>The last 12 weeks, Monday to Sunday (UTC)</p></div><Legend /></div>
    <div className="dash-weekly">
      <div className="dash-weekly-tip" aria-live="polite">{current
        ? <><b>Week of {weekLabel(current.weekStart)}</b> · {current.likes} liked · {current.dislikes} skipped{current.likes + current.dislikes >= FEW ? ` · ${pct(current.likes, current.likes + current.dislikes)}% liked` : ''}</>
        : <span>Point at a week to see its numbers · peak {max} swipes</span>}</div>
      <div className="dash-weekly-plot" onMouseLeave={() => setActive(null)}>
        {weeks.map((w, i) => {
          const n = w.likes + w.dislikes;
          return <button key={w.weekStart} type="button" className={`dash-weekly-col${active === i ? ' is-active' : ''}`}
            aria-label={`Week of ${weekLabel(w.weekStart)}: ${w.likes} liked, ${w.dislikes} skipped`}
            onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}>
            <span className="dash-weekly-stack" style={{ height: `${(n / max) * 100}%` }}>
              {w.dislikes > 0 && <i className="is-dislike" style={{ flexGrow: w.dislikes }} />}
              {w.likes > 0 && <i className="is-like" style={{ flexGrow: w.likes }} />}
            </span>
            <small>{i % 2 === weeks.length % 2 ? '' : weekLabel(w.weekStart)}</small>
          </button>;
        })}
      </div>
    </div>
  </section>;
}

export default function RecommendationQuality({ stats }: { stats: RecommendationStats }) {
  const t = stats.totals;
  const scored = stats.byScore.reduce((n, r) => n + r.likes + r.dislikes, 0);
  return <>
    <section className="dash-stats is-four" aria-label="Recommendation totals">
      <div className="dash-stat"><span className="dash-stat-top">Swipes</span><strong>{t.swipes.toLocaleString('en-US')}</strong>
        <span className="dash-stat-hint">{t.likes} liked · {t.dislikes} skipped</span></div>
      <div className="dash-stat"><span className="dash-stat-top">Liked</span><strong>{t.swipes >= FEW ? `${pct(t.likes, t.swipes)}%` : '—'}</strong>
        <span className="dash-stat-hint">{t.swipes >= FEW ? 'Share of swipes to the right' : 'Too few swipes for a share'}</span></div>
      <div className="dash-stat"><span className="dash-stat-top">Users swiping</span><strong>{t.users}</strong>
        <span className="dash-stat-hint">{t.usersWithModel} with a trained taste model</span></div>
      <div className="dash-stat"><span className="dash-stat-top">Saved from suggestions</span><strong>{t.savedFromRecommendations}</strong>
        <span className="dash-stat-hint">of {t.savedOutfits} saved outfits</span></div>
    </section>
    <p className="dash-caveat">These are shares of what users chose on their own wardrobe, not an accuracy measure. Rows with fewer than {FEW} swipes are muted.</p>
    <Weekly weeks={stats.weekly} />
    <div className="dash-chart-grid">
      <SplitTable title="Liked by occasion" hint="Where suggestions are skipped most" rows={stats.byOccasion}
        name={(k) => EVENT_LABELS[k as EventType] ?? k} empty="No swipes yet." />
      <SplitTable title="Liked by engine score" hint={`If the score works, the share rises from top to bottom${stats.unscored ? ` · ${stats.unscored} without a score` : ''}`}
        rows={scored ? stats.byScore : []} name={(k) => k} empty="No scored swipes yet." />
      <SplitTable title="Liked by temperature" hint="The forecast the outfit was suggested for" rows={stats.byTemperature} name={(k) => k} />
      <SplitTable title="Liked by precipitation" hint="The forecast the outfit was suggested for" rows={stats.byPrecipitation} name={(k) => PRECIPITATION_LABELS[k] ?? k} />
    </div>
    <SplitTable title="Liked by garment type" hint="Each outfit counts once for every type in it · items deleted since are left out"
      rows={stats.byGarmentType} name={(k) => GARMENT_LABELS[k as GarmentType] ?? k} empty="No swipes on items that still exist." />
    <section className="dash-panel dash-chart">
      <div className="dash-panel-heading"><div><h2>Saved outfits by garment type</h2>
        <p>{t.savedOutfits} saved · {t.savedFromRecommendations} from a suggestion, {t.savedOutfits - t.savedFromRecommendations} put together by hand · each outfit counts once for every type in it</p></div></div>
      {stats.savedByGarmentType.length ? <table className="dash-split is-counts">
        <caption className="dash-sr-only">Garment types in saved outfits</caption>
        <thead><tr><th scope="col">garment type</th><th scope="col">From a suggestion</th><th scope="col">By hand</th></tr></thead>
        <tbody>{stats.savedByGarmentType.map((r) => <tr key={r.key}>
          <th scope="row">{GARMENT_LABELS[r.key as GarmentType] ?? r.key}</th>
          <td className="dash-num">{r.fromRecommendation}</td><td className="dash-num">{r.manual}</td>
        </tr>)}</tbody>
      </table> : <p className="dash-chart-empty">No saved outfits yet.</p>}
    </section>
  </>;
}
