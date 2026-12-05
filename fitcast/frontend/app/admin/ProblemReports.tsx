'use client';

import { useEffect, useState } from 'react';
import { AdminReports, ApiError, ProblemKind, ProblemStatus, getAdminReports, setAdminReportStatus } from '../../lib/api';
import { GARMENT_LABELS } from '../../lib/labels';
import ItemPicture from '../components/GarmentPicture';

const KIND_LABELS: Record<ProblemKind, string> = { FITTING_3D: '3D model', RECOMMENDATION: 'Outfit suggestion', WARDROBE: 'Item recognition', OTHER: 'Other' };
const STATUS_LABELS: Record<ProblemStatus, string> = { OPEN: 'Open', IN_PROGRESS: 'In progress', RESOLVED: 'Resolved', DISMISSED: 'Dismissed' };
const STATUSES = Object.keys(STATUS_LABELS) as ProblemStatus[];
const when = (value: string) => new Date(value).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

export default function ProblemReports({ onChanged }: { onChanged?: () => void }) {
  const [filter, setFilter] = useState<ProblemStatus | 'ALL'>('OPEN');
  const [data, setData] = useState<AdminReports | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError('');
    getAdminReports(filter === 'ALL' ? undefined : filter, controller.signal).then(setData).catch((err: unknown) => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load the reports.');
    });
    return () => controller.abort();
  }, [filter, attempt]);

  async function change(id: string, status: ProblemStatus) {
    setSaving(id); setError('');
    try {
      await setAdminReportStatus(id, status);
      setAttempt((n) => n + 1);
      onChanged?.();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 403 ? 'Administrator access required.' : err instanceof Error ? err.message : 'Could not change the status.');
    } finally { setSaving(null); }
  }

  const total = data ? STATUSES.reduce((n, s) => n + data.counts[s], 0) : 0;
  return <section className="dash-panel">
    <div className="dash-panel-heading"><div><h2>Reports from users</h2><p>Sent with “Report a problem” on the looks feed and in the fitting room · the latest 200</p></div>
      <div className="dash-filter" role="tablist" aria-label="Status">
        {(['ALL', ...STATUSES] as const).map((s) => <button key={s} role="tab" aria-selected={filter === s} className={filter === s ? 'is-active' : ''} onClick={() => setFilter(s)}>
          {s === 'ALL' ? 'All' : STATUS_LABELS[s]}{data && <span>{s === 'ALL' ? total : data.counts[s]}</span>}
        </button>)}
      </div>
    </div>
    {error && <p className="dash-inline-error" role="alert">{error}</p>}
    {!data ? !error && <div className="dash-loading" role="status">Loading reports…</div>
      : !data.reports.length ? <div className="dash-empty"><strong>No reports here</strong><span>{filter === 'OPEN' ? 'Nothing is waiting for a look.' : 'Try another status.'}</span></div>
      : <ul className="dash-reports">{data.reports.map((r) => <li key={r.id} className="dash-report">
        <div className="dash-report-head">
          <span className={`dash-badge is-kind-${r.kind.toLowerCase()}`}>{KIND_LABELS[r.kind]}</span>
          <span className="dash-report-meta">{r.user.email} · {r.page} · {when(r.createdAt)}</span>
          <label className="dash-report-status"><span className="dash-sr-only">Status</span>
            <select value={r.status} disabled={saving === r.id} onChange={(e) => void change(r.id, e.target.value as ProblemStatus)}>
              {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
            </select>
          </label>
        </div>
        <p className="dash-report-message">{r.message}</p>
        {(r.items.length > 0 || r.missingItems > 0 || r.context) && <div className="dash-report-details">
          {r.items.map((i) => <span key={i.id} className="dash-person" title={i.id}>
            <ItemPicture item={i} className="dash-thumb" lazy />{GARMENT_LABELS[i.type] ?? i.type}
          </span>)}
          {r.missingItems > 0 && <span className="dash-badge">{r.missingItems} item{r.missingItems === 1 ? '' : 's'} deleted since</span>}
          {r.context && Object.entries(r.context).map(([k, v]) => <span key={k} className="dash-badge"><b>{k}</b> {String(v)}</span>)}
        </div>}
        {r.statusChangedBy && r.statusChangedAt && <p className="dash-report-audit">{STATUS_LABELS[r.status]} by {r.statusChangedBy.email} · {when(r.statusChangedAt)}</p>}
      </li>)}</ul>}
  </section>;
}
