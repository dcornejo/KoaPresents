/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { useRef, useState } from 'react';
import { Image, Link2, Upload, Video } from 'lucide-react';
import { fonts, fontLabels, type Asset, type Font } from './model.js';
import { fontFamily, VideoAsset } from './slide-art.js';

const accept = 'image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm';

export function MediaLibrary({ assets, upload, addLink, take, connected, full = false }: {
  assets: Asset[]; upload?: (file: File) => Promise<Asset>; addLink?: (name: string, url: string) => Promise<void>; take?: (asset: Asset, layer: 'media' | 'background') => void;
  connected: boolean; full?: boolean;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [failures, setFailures] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('all');
  const [linkForm, setLinkForm] = useState(false);
  const [savingLink, setSavingLink] = useState(false);
  const [linkError, setLinkError] = useState('');
  const [preview, setPreview] = useState<string>();
  const visible = assets.filter(asset => asset.name.toLowerCase().includes(search.trim().toLowerCase()) &&
    (kind === 'all' || asset.mime.startsWith(kind + '/')));
  return <section className="media-section">
    <div className="media-header"><div><Image size={17} /><h2>Media library</h2><span>{assets.length}</span></div>
      <div className="media-actions">
      {addLink && <button disabled={!connected} aria-expanded={linkForm} onClick={() => setLinkForm(!linkForm)}><Link2 size={15} /> Add video link</button>}
      {upload && <button disabled={uploading || !connected} onClick={() => fileInput.current?.click()}>
        <Upload size={15} />{uploading ? 'Uploading…' : 'Upload media'}</button>}
      </div>
      {upload && <input ref={fileInput} type="file" hidden multiple accept={accept} onChange={async event => {
        const files = [...(event.target.files ?? [])];
        event.target.value = '';
        const errors: string[] = [];
        setUploading(true); setFailures([]);
        for (const file of files) {
          try { await upload(file); } catch (cause) { errors.push(`${file.name} — ${(cause as Error).message}`); }
        }
        setFailures(errors); setUploading(false);
      }} />}
    </div>
    {linkForm && addLink && <form className="library-filters video-link-form" onSubmit={async event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      setSavingLink(true); setLinkError('');
      try {
        await addLink(String(data.get('name')).trim(), String(data.get('url')).trim());
        setLinkForm(false);
      } catch (cause) { setLinkError((cause as Error).message); }
      finally { setSavingLink(false); }
    }}>
      <label>Video name<input name="name" required maxLength={120} /></label>
      <label>Video URL<input name="url" type="url" required maxLength={4000} placeholder="HTTPS MP4, WebM, YouTube, or Vimeo" /></label>
      <button className="primary" disabled={savingLink}>Save video link</button>
      {linkError && <p role="alert" className="form-error">{linkError}</p>}
    </form>}
    {full && <div className="library-filters">
      <label>Search media<input type="search" value={search} onChange={e => setSearch(e.target.value)} /></label>
      <label>Media type<select value={kind} onChange={e => setKind(e.target.value)}>
        <option value="all">All media</option><option value="image">Images</option><option value="video">Video</option>
      </select></label>
    </div>}
    {failures.length > 0 && <p className="form-error" role="alert">{failures.join(' · ')}</p>}
    {visible.length ? <div className="media-grid">{visible.map(asset => <article key={asset.id} className="media-card">
      {asset.mime.startsWith('image/') ? <img src={`/media/${asset.id}`} alt="" /> :
        full && (!asset.source || preview === asset.id) ?
          <VideoAsset assetId={asset.id} asset={asset} controls loop={false} /> :
          <div className="video-icon">{asset.source ? <Link2 size={24} /> : <Video size={24} />}</div>}
      <strong title={asset.name}>{asset.name}</strong>
      {full && asset.source && <div><button onClick={() => setPreview(preview === asset.id ? undefined : asset.id)}>
        {preview === asset.id ? 'Close preview' : 'Preview linked video'}</button></div>}
      {take && <div><button disabled={!connected} onClick={() => take(asset, 'media')}>Take live</button>
        {asset.mime.startsWith('image/') && <button disabled={!connected} onClick={() => take(asset, 'background')}>Background</button>}</div>}
    </article>)}</div> : <div className="media-empty"><Image size={25} /><strong>{assets.length ? 'No matching media' : 'No media yet'}</strong></div>}
  </section>;
}

export function FontLibrary({ imported, importFont }: { imported: Font[]; importFont?: (name: string) => Promise<void> }) {
  const [family, setFamily] = useState('');
  const [sample, setSample] = useState('Welcome to the show');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const library = [...fonts.map(key => ({ id: key, family: fontLabels[key], source: 'Included' })),
    ...imported.map(font => ({ ...font, source: 'Google Fonts' }))];
  return <section className="media-section">
    <div className="media-header"><h2>Font library</h2><a className="account-link" href="https://fonts.google.com/" target="_blank" rel="noreferrer">Browse Google Fonts</a></div>
    {importFont && <form className="library-filters" onSubmit={async event => {
      event.preventDefault(); setBusy(true); setError('');
      try { await importFont(family.trim()); setFamily(''); }
      catch (cause) { setError((cause as Error).message); }
      finally { setBusy(false); }
    }}><label>Google Fonts family<input maxLength={100} value={family} onChange={e => setFamily(e.target.value)} placeholder="e.g. Oswald" /></label>
      <button className="primary" disabled={busy || !family.trim()}>{busy ? 'Importing…' : 'Import font'}</button>
    </form>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <label className="font-sample-input">Sample text<input value={sample} maxLength={120} onChange={e => setSample(e.target.value)} /></label>
    <div className="font-grid">{library.map(font => <article className="font-card" key={font.id}>
      <strong>{font.family}</strong><small>{font.source}</small><p style={{ fontFamily: fontFamily(font.id) }}>{sample}</p>
    </article>)}</div>
  </section>;
}
