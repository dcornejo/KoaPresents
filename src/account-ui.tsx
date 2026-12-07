/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState, type ReactNode } from 'react';
import { Clapperboard, LogOut, Plus, Users } from 'lucide-react';
import type { Permission, User } from './accounts.js';

const rights: { key: Permission; label: string; description: string }[] = [
  { key: 'admin', label: 'Admin', description: 'Manage accounts and permissions.' },
  { key: 'edit', label: 'Edit', description: 'Create presentations and playlists, and upload media.' },
  { key: 'run', label: 'Run', description: 'Operate the live show and open the stage monitor.' }
];

async function json<T>(url: string, method = 'GET', value?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: value === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: value === undefined ? undefined : JSON.stringify(value)
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The request failed.');
  return data;
}

function SignIn({ onLogin }: { onLogin: (user: User) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return <main className="account-screen"><section className="account-card sign-in">
    <span className="brand-mark"><Clapperboard size={19} /></span>
    <h1>Sign in to KoaPresents</h1>
    <form onSubmit={async event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget));
      setBusy(true);
      setError('');
      try { onLogin((await json<{ user: User }>('/api/login', 'POST', values)).user); }
      catch (cause) { setError((cause as Error).message); }
      finally { setBusy(false); }
    }}>
      <label>Username<input name="username" required autoComplete="username" autoFocus /></label>
      <label>Password<input name="password" required type="password" autoComplete="current-password" /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>Sign in</button>
    </form>
    <a className="account-link" href="/audience">Open audience display</a>
  </section></main>;
}

export function AuthGate({ view, requiredArea, children }: {
  view: 'operator' | 'stage' | 'users';
  requiredArea?: string;
  children: (user: User, signOut: () => void, refresh: () => void) => ReactNode;
}) {
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState('');
  const refresh = () => void json<{ user: User | null }>('/api/session').then(result => {
    setUser(result.user);
    setError('');
  }).catch(() => setError('The server is unavailable.'));
  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    const interval = setInterval(refresh, 15000);
    return () => { window.removeEventListener('focus', refresh); clearInterval(interval); };
  }, []);
  const signOut = () => void json('/api/logout', 'POST').then(() => setUser(null)).catch(() => setError('Sign-out failed. Try again.'));
  if (error) return <main className="account-screen"><section className="account-card">
    <p role="alert">{error}</p><button onClick={refresh}>Retry</button>
  </section></main>;
  if (user === undefined) return <main className="loading">Checking sign-in…</main>;
  if (!user) return <SignIn onLogin={setUser} />;
  const allowed = view === 'users' ? user.permissions.includes('admin')
    : view === 'stage' ? user.permissions.includes('run') : user.permissions.some(right => right === 'edit' || right === 'run');
  if (allowed) return children(user, signOut, refresh);
  return <main className="account-screen"><section className="account-card">
    <h1>Access required</h1>
    <p>{view === 'users' ? 'User management requires Admin.' : view === 'stage' ? `${requiredArea ?? 'The stage monitor'} requires Run.` : 'The console requires Edit or Run.'}</p>
    <div className="account-actions">
      {user.permissions.includes('admin') && <a className="account-link" href="/users">Manage users</a>}
      {view === 'users' && <a className="account-link" href="/operator">Operator console</a>}
      <button onClick={signOut}>Sign out</button>
    </div>
  </section></main>;
}

type Draft = { id?: string; username: string; permissions: Permission[]; active: boolean; password: string };
const blank = (): Draft => ({ username: '', password: '', permissions: [], active: true });

export function UserConsole({ current, signOut, refresh }: { current: User; signOut: () => void; refresh: () => void }) {
  const [users, setUsers] = useState<User[]>([]);
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => setUsers((await json<{ users: User[] }>('/api/users')).users);
  useEffect(() => { void load().catch(cause => setError(cause.message)); }, []);
  const select = (value: Draft) => { setError(''); setDraft(value); };

  return <main className="accounts">
    <header className="topbar">
      <a className="brand" href="/operator"><span className="brand-mark"><Clapperboard size={19} /></span>KoaPresents</a>
      <div className="top-actions"><a href="/operator">Operator console</a><button onClick={signOut}><LogOut size={15} /> Sign out</button></div>
    </header>
    <div className="accounts-content">
      <div className="accounts-heading"><div><p className="eyebrow">Administration</p><h1>User management</h1></div>
        <button className="primary" onClick={() => select(blank())}><Plus size={16} /> Add user</button></div>
      {error && <p className="form-error account-error" role="alert">{error}</p>}
      <div className="accounts-grid">
        <section className="account-card">
          <h2><Users size={18} /> Accounts</h2>
          <ul className="accounts-list">{users.map(user => <li key={user.id}>
            <div><strong>{user.username}{user.id === current.id && ' (you)'}</strong>
              <p>{user.permissions.map(key => rights.find(right => right.key === key)?.label).join(' · ')} · {user.active ? 'Active' : 'Disabled'}</p></div>
            <button aria-label={`Edit user ${user.username}`} onClick={() => select({ ...user, password: '' })}>Edit</button>
          </li>)}</ul>
        </section>
        <section className="account-card">
          {draft ? <>
            <h2>{draft.id ? `Edit ${draft.username}` : 'New user'}</h2>
            <form onSubmit={async event => {
              event.preventDefault();
              const { id, username, password, permissions, active } = draft;
              setBusy(true); setError('');
              try {
                if (id) await json('/api/users/' + id, 'PATCH', { permissions, active, password: password || undefined });
                else await json('/api/users', 'POST', { username, password, permissions });
                setDraft(undefined);
                if (id === current.id) refresh();
                else await load();
              } catch (cause) { setError((cause as Error).message); }
              finally { setBusy(false); }
            }}>
              {!draft.id && <label>Username<input required minLength={3} maxLength={40} value={draft.username} onChange={e => setDraft({ ...draft, username: e.target.value })} /></label>}
              <label>{draft.id ? 'New password' : 'Password'}<input type="password" autoComplete="new-password" required={!draft.id}
                minLength={12} maxLength={128} placeholder={draft.id ? 'Leave blank to keep current password' : 'At least 12 characters'}
                value={draft.password} onChange={e => setDraft({ ...draft, password: e.target.value })} /></label>
              <fieldset><legend>Permissions</legend>{rights.map(right => <label key={right.key} className="permission-choice">
                <input type="checkbox" checked={draft.permissions.includes(right.key)} onChange={e => setDraft({
                  ...draft, permissions: e.target.checked ? [...draft.permissions, right.key] : draft.permissions.filter(item => item !== right.key)
                })} /><span><strong>{right.label}</strong><small>{right.description}</small></span>
              </label>)}</fieldset>
              {draft.id && <label className="permission-choice"><input type="checkbox" checked={draft.active}
                onChange={e => setDraft({ ...draft, active: e.target.checked })} /> Account active</label>}
              <div className="account-actions"><button type="button" onClick={() => setDraft(undefined)}>Cancel</button>
                <button className="primary" disabled={busy || !draft.permissions.length}>Save user</button></div>
            </form>
          </> : <><h2>Permissions</h2><dl className="permissions-guide">{rights.map(right => <React.Fragment key={right.key}>
            <dt>{right.label}</dt><dd>{right.description}</dd>
          </React.Fragment>)}</dl></>}
        </section>
      </div>
    </div>
  </main>;
}
