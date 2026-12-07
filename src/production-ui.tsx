/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { Download, Upload } from 'lucide-react';

export function ProductionPage({ canEdit, canRun, restore }: {
  canEdit: boolean; canRun: boolean; restore: (file: File) => Promise<void>;
}) {
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  return <main className="library-view production-view">
    <h1>Production</h1>
    <div className="production-actions">
      <section className="account-card">
        <h2>Save production</h2>
        <p>Download your presentations, playlists, uploaded media, imported fonts, and stage settings in one production file. Linked videos keep their URLs.</p>
        {canEdit ? <a className="production-download" href="/api/production" download><Download size={16} /> Download production</a>
          : <p>Saving requires Edit permission.</p>}
      </section>
      <section className="account-card">
        <h2>Restore production</h2>
        <p>Restoring replaces the current production and clears the live outputs. Download the current production first if you want to keep it.</p>
        {canEdit && canRun ? <form onSubmit={async event => {
          event.preventDefault();
          if (!file || busy || !confirm('Replace the current production and clear its live outputs?')) return;
          const form = event.currentTarget;
          setBusy(true); setError(''); setStatus('');
          try {
            await restore(file);
            setFile(undefined);
            form.reset();
            setStatus('Production restored.');
          } catch (cause) { setError((cause as Error).message); }
          finally { setBusy(false); }
        }}>
          <label>Production file<input type="file" accept=".koaprod,application/vnd.sqlite3" disabled={busy}
            onChange={e => setFile(e.target.files?.[0])} /></label>
          <button className="primary" disabled={!file || busy}><Upload size={16} />{busy ? 'Restoring…' : 'Restore production'}</button>
          {status && <p role="status">{status}</p>}
          {error && <p role="alert" className="form-error">{error}</p>}
        </form> : <p>Restoring requires Edit and Run permissions.</p>}
      </section>
    </div>
  </main>;
}
