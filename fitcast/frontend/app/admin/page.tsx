'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AdminOverview, AdminUser, AdminGarment, ApiError, RecommendationStats, clearToken, getProfile, getAdminOverview, getAdminRecommendationStats, getAdminUsers, getAdminWardrobe } from '../../lib/api';
import { FIT_LABELS, GARMENT_LABELS, itemColorLabel, itemHex } from '../../lib/labels';
import ItemPicture from '../components/GarmentPicture';
import type { FitTag, GarmentType } from '../../lib/api';
import Garments3D from './Garments3D';
import RecommendationQuality from './RecommendationQuality';
import ProblemReports from './ProblemReports';
import './admin.css';

type Section = 'overview' | 'users' | 'wardrobe' | 'quality' | 'reports' | 'garments3d';
const SECTIONS: { id: Section; label: string; description: string }[] = [
  { id: 'overview', label: 'Overview', description: 'Key metrics and recent sign-ups' },
  { id: 'users', label: 'Users', description: 'Accounts, roles and user activity' },
  { id: 'wardrobe', label: 'Wardrobe', description: 'Items added by FitCast users' },
  { id: 'quality', label: 'Suggestion quality', description: 'How users swipe the suggested outfits, and what ends up in saved outfits' },
  { id: 'reports', label: 'Problem reports', description: 'What users reported from the looks feed and the fitting room' },
  { id: 'garments3d', label: '3D garments', description: 'Ready 3D outfits on the mannequin and the garment catalog' },
];

const date = (value: string) => new Date(value).toLocaleDateString('en-US');
const label = (value: string) => value.replaceAll('_', ' ').toLowerCase();

export default function AdminPage() {
  const router = useRouter();
  const [section, setSection] = useState<Section>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [wardrobe, setWardrobe] = useState<AdminGarment[]>([]);
  const [stats, setStats] = useState<RecommendationStats | null>(null);
  const [email, setEmail] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const current = SECTIONS.find((item) => item.id === section)!;

  useEffect(() => {
    let active = true;
    getProfile().then((profile) => { if (active) setEmail(profile.email); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setOverview(null);
    setUsers([]); setWardrobe([]); setStats(null);
    async function load() {
      if (section === 'overview') {
        const [summary, accounts] = await Promise.all([getAdminOverview(controller.signal), getAdminUsers(controller.signal)]);
        if (!controller.signal.aborted) { setOverview(summary); setUsers(accounts); }
      } else if (section === 'users') {
        const accounts = await getAdminUsers(controller.signal);
        if (!controller.signal.aborted) setUsers(accounts);
      } else if (section === 'quality') {
        const result = await getAdminRecommendationStats(controller.signal);
        if (!controller.signal.aborted) setStats(result);
      } else if (section === 'reports') {
      } else if (section === 'garments3d') {
      } else {
        const items = await getAdminWardrobe(controller.signal);
        if (!controller.signal.aborted) setWardrobe(items);
      }
    }
    load().catch((err: unknown) => {
      if (!controller.signal.aborted) setError({ message: err instanceof Error ? err.message : 'Could not load data.', status: err instanceof ApiError ? err.status : undefined });
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [section, attempt]);

  function changeSection(next: Section) { setSection(next); setQuery(''); }
  function logout() { clearToken(); router.push('/login'); }
  const search = query.trim().toLowerCase();
  const filteredUsers = users.filter((user) => user.email.toLowerCase().includes(search));
  const filteredWardrobe = wardrobe.filter((item) => `${item.user.email} ${item.type} ${item.dominantColor} ${item.fitTag}`.toLowerCase().includes(search));

  function userTable(rows: AdminUser[]) {
    return <div className="dash-table-scroll"><table><caption className="dash-sr-only">FitCast users</caption>
      <thead><tr><th scope="col">User</th><th scope="col">Role</th><th scope="col">Joined</th><th scope="col">Items</th><th scope="col">Outfits</th></tr></thead>
      <tbody>{rows.length ? rows.map((user) => <tr key={user.id}>
        <td><div className="dash-person"><span className="dash-avatar">{user.email.slice(0, 1).toUpperCase()}</span><span>{user.email}</span></div></td>
        <td><span className={`dash-badge ${user.isAdmin ? 'is-admin' : ''}`}>{user.isAdmin ? 'Admin' : 'User'}</span></td>
        <td>{date(user.createdAt)}</td><td>{user._count.wardrobeItems}</td><td>{user._count.savedOutfits}</td>
      </tr>) : <tr><td colSpan={5} className="dash-empty">{search ? 'Nothing matches your search.' : 'No users yet.'}</td></tr>}</tbody>
    </table></div>;
  }

  return <main className="dash-shell">
    <div className="dash-kicker"><span>ADMIN PANEL</span><span className="dash-account">{email}<button type="button" onClick={logout}>[ Sign out ]</button></span></div>
    <nav className="dash-nav" aria-label="Admin sections">{SECTIONS.map((item, i) => <button key={item.id} type="button" className={section === item.id ? 'is-active' : ''} aria-current={section === item.id ? 'page' : undefined} onClick={() => changeSection(item.id)}><span aria-hidden>{String(i + 1).padStart(2, '0')}</span>{item.label}</button>)}</nav>
    <div className="dash-title-row"><h1>{current.label}</h1><span className="dash-rule" aria-hidden />
      <button type="button" className="dash-refresh" onClick={() => setAttempt((value) => value + 1)} disabled={loading}>[ Refresh ]</button></div>
    <p className="dash-lead">{current.description}</p>
    <div className="dash-content">
        {loading && <div className="dash-loading" role="status">Loading data…</div>}
        {error && <section className="dash-panel dash-error" role="alert"><h2>{error.status === 403 ? 'Access denied' : error.status === 401 ? 'Please sign in' : 'Could not load data'}</h2><p>{error.message}</p>{error.status === 401 && <Link href="/login">Go to sign in →</Link>}{error.status !== 401 && error.status !== 403 && <button className="dash-refresh" onClick={() => setAttempt((value) => value + 1)}>Try again</button>}</section>}
        {!loading && !error && <>
          {section === 'overview' && overview && <section className="dash-stats is-four" aria-label="Statistics">{([
            ['users', 'users', 'Users', overview.users, 'Registered accounts'],
            ['wardrobe', 'wardrobe', 'Wardrobe items', overview.wardrobeItems, 'Added by users'],
            ['outfits', 'quality', 'Saved outfits', overview.savedOutfits, 'What they contain: in suggestion quality'],
            ['reports', 'reports', 'Open reports', overview.openReports, 'Problems users reported, not closed yet'],
          ] as const).map(([id, target, title, count, hint]) => <button key={id} className="dash-stat" onClick={() => changeSection(target)}><span className="dash-stat-top">{title}</span><strong>{count.toLocaleString('en-US')}</strong><span className="dash-stat-hint">{hint}</span></button>)}</section>}
          {section === 'garments3d' && <Garments3D />}
          {section === 'quality' && stats && <RecommendationQuality stats={stats} />}
          {section === 'reports' && <ProblemReports key={attempt} />}
          {section !== 'garments3d' && section !== 'quality' && section !== 'reports' && <section className="dash-panel">
            <div className="dash-panel-heading"><div><h2>{section === 'overview' ? 'Recent users' : current.label}</h2><p>{section === 'overview' ? 'The 5 most recently registered accounts' : 'Latest 100 records · Read-only'}</p></div>
              {section === 'overview' ? <button className="dash-text-button" onClick={() => changeSection('users')}>All users →</button> : <label className="dash-search"><input aria-label="Search the current list" placeholder="Search list…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>}
            </div>
            {(section === 'overview' || section === 'users') && userTable(section === 'overview' ? users.slice(0, 5) : filteredUsers)}
            {section === 'wardrobe' && <div className="dash-table-scroll"><table><caption className="dash-sr-only">User items</caption><thead><tr><th scope="col">Type</th><th scope="col">Owner</th><th scope="col">Color</th><th scope="col">Fit</th><th scope="col">Added</th></tr></thead><tbody>{filteredWardrobe.length ? filteredWardrobe.map((item) => <tr key={item.id}><td><div className="dash-person"><ItemPicture item={item} className="dash-thumb" lazy /><span>{GARMENT_LABELS[item.type as GarmentType] ?? label(item.type)}</span></div></td><td>{item.user.email}</td><td><span className="dash-color"><i style={{ background: itemHex(item) }} aria-hidden />{itemColorLabel(item)}</span></td><td>{FIT_LABELS[item.fitTag as FitTag] ?? label(item.fitTag)}</td><td>{date(item.createdAt)}</td></tr>) : <tr><td colSpan={5} className="dash-empty"><strong>{search ? 'Nothing found' : 'The wardrobe is empty'}</strong><span>{search ? 'Try a different search.' : 'Items added by users will show up here.'}</span></td></tr>}</tbody></table></div>}
          </section>}
          <p className="dash-footnote">FitCast data · Admins only</p>
        </>}
    </div>
  </main>;
}
