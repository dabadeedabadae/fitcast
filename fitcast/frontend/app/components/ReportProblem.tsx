'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, ProblemKind, ReportContext, getToken, sendProblemReport } from '../../lib/api';

const KINDS: { id: ProblemKind; label: string }[] = [
  { id: 'FITTING_3D', label: 'The 3D model looks wrong' },
  { id: 'RECOMMENDATION', label: 'The outfit suggestion is off' },
  { id: 'WARDROBE', label: 'An item was recognized wrong' },
  { id: 'OTHER', label: 'Something else' },
];
const MAX = 1000;

export default function ReportProblem({ kind, page, itemIds = [], context = {}, label = 'Report a problem', title, className = 'report-trigger' }: {
  kind: ProblemKind; page: string; itemIds?: string[]; context?: ReportContext; label?: string;
  title?: string; className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [chosen, setChosen] = useState<ProblemKind>(kind);
  const [message, setMessage] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  const [snapshot, setSnapshot] = useState<{ itemIds: string[]; context: ReportContext }>({ itemIds: [], context: {} });

  useEffect(() => { setSignedIn(!!getToken()); }, []);
  if (!signedIn) return null;

  function open() {
    setChosen(kind); setMessage(''); setState('idle'); setError('');
    setSnapshot({ itemIds: [...itemIds], context: { ...context } });
    dialog.current?.showModal();
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (message.trim().length < 3 || state === 'sending') return;
    setState('sending'); setError('');
    try {
      await sendProblemReport({ kind: chosen, message: message.trim(), page, itemIds: snapshot.itemIds,
        context: Object.keys(snapshot.context).length ? snapshot.context : undefined });
      setState('sent');
    } catch (err) {
      setState('idle');
      setError(err instanceof ApiError && err.status === 401 ? 'Your session has expired. Please sign in again.'
        : err instanceof Error ? err.message : 'Could not send the report.');
    }
  }

  const attached = [`page ${page}`,
    ...(snapshot.itemIds.length ? [`${snapshot.itemIds.length} of your item${snapshot.itemIds.length === 1 ? '' : 's'} on screen`] : []),
    ...Object.entries(snapshot.context).map(([k, v]) => `${k}: ${v}`)];

  return <>
    <button type="button" className={className} onClick={open} title={title} aria-label={title}>{label}</button>
    {createPortal(<dialog ref={dialog} className="report-dialog" aria-labelledby="report-title" onClose={() => setState((s) => (s === 'sending' ? s : 'idle'))}>
      {state === 'sent' ? <div className="report-body">
        <h2 id="report-title">Thanks, it's sent</h2>
        <p>The team sees your report together with what was on screen. Nothing else from your account goes with it.</p>
        <div className="report-actions"><button type="button" className="primary" onClick={() => dialog.current?.close()}>Close</button></div>
      </div> : <form className="report-body" onSubmit={submit}>
        <h2 id="report-title">Report a problem</h2>
        <label className="report-field"><span>What's wrong</span>
          <select value={chosen} onChange={(e) => setChosen(e.target.value as ProblemKind)}>
            {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </label>
        <label className="report-field"><span>Describe it</span>
          <textarea value={message} maxLength={MAX} rows={5} required minLength={3} autoFocus
            placeholder="For example: the sleeve goes through the arm in the back view."
            onChange={(e) => setMessage(e.target.value)} />
          <small>{message.length} / {MAX}</small>
        </label>
        <div className="report-attached"><span>Sent with the report</span><ul>{attached.map((a) => <li key={a}>{a}</li>)}</ul></div>
        {error && <p role="alert" className="report-error">{error}</p>}
        <div className="report-actions">
          <button type="button" className="secondary" onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="submit" className="primary" disabled={state === 'sending' || message.trim().length < 3}>{state === 'sending' ? 'Sending…' : 'Send'}</button>
        </div>
      </form>}
    </dialog>, document.body)}
  </>;
}
