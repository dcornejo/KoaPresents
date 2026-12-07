/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, ArrowDown, ArrowRight, ArrowUp, ChevronLeft, ChevronRight, CirclePlay,
  Clapperboard, ExternalLink, Layers, ListMusic, Maximize, MessageSquare, Monitor,
  Pencil, Plus, Presentation, Radio, Trash2, X, FolderOpen, Users, LogOut
} from 'lucide-react';
import { adjacent, defaultProgramStyle, defaultSlideTransition, findSlide, layers, programLabels, programLive, programs, transitionEffects, type Action, type Asset, type Deck, type Live,
  type Font, type LiveInput, type Playlist, type Program, type Slide, type SlideTransition, type SlideLayer, type State } from './model.js';
import type { User } from './accounts.js';
import { AuthGate, UserConsole } from './account-ui.js';
import { Artwork, VideoAsset, FontStyles } from './slide-art.js';
import { SlideDesign } from './slide-design.js';
import { FontLibrary, MediaLibrary } from './libraries.js';
import { layoutLayers, layoutNames } from './slides-insert.js';
import { ProductionPage } from './production-ui.js';
import { LiveProgramVideo, ProgramMixer, VideoInputs } from './live-video.js';
import { DemoGallery } from './demo.js';
import { TransitioningSlide } from './slide-transition.js';
import './style.css';

type Role = 'operator' | 'audience' | 'stage' | Program;
type Output = { revision: number; serverTime: number; live: Live; assets: Asset[]; fontLibrary: Font[]; next?: Slide | null; stageClock?: boolean };
const layerNames = { background: 'Background', media: 'Media', slides: 'Slides', message: 'Message' };
const initialSlide = (): Slide => ({
  id: newId(), name: '', notes: '', layers: []
});
// Browsers on a trusted LAN may open the console over plain HTTP.
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(........)(....)(....)(....)/, '$1-$2-$3-$4-');
}

function useShow<T>(role: Role, authChanged?: () => void) {
  const [state, setState] = useState<T>();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    let socket: WebSocket;
    let retry: ReturnType<typeof setTimeout>;
    let stopped = false;
    let delay = 250;
    function open() {
      socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws/${role}`);
      socket.onmessage = ({ data }) => {
        if (stopped) return;
        setState(JSON.parse(data) as T);
        setConnected(true);
        delay = 250;
      };
      socket.onerror = () => socket.close();
      socket.onclose = event => {
        if (event.code === 4001 && !stopped) {
          setState(undefined);
          authChanged?.();
        }
        if (stopped) return;
        setConnected(false);
        retry = setTimeout(open, delay);
        delay = Math.min(delay * 2, 4000);
      };
    }
    open();
    return () => { stopped = true; clearTimeout(retry); socket.close(); };
  }, [role]);
  return { state, connected };
}

function SlideContent({ slide }: { slide: Slide }) {
  const text = slide.layers.filter(layer => layer.kind === 'text' && layer.visible && layer.opacity > 0 && layer.text);
  return <div className="slide-copy">
    {text.length ? text.map(layer => layer.kind === 'text' && <span key={layer.id}>{layer.text}</span>) : <span>{slide.name || '—'}</span>}
  </div>;
}

function Audience({ live, assets, serverTime, placeholder, program }: Pick<Output, 'live' | 'assets' | 'serverTime'> & {
  placeholder?: boolean; program?: Program;
}) {
  const background = assets.find(asset => asset.id === live.background);
  const media = assets.find(asset => asset.id === live.media);
  return <div className="audience-frame" data-blackout={live.blackout}>
    {program && <LiveProgramVideo program={program} />}
    {background && <img className="layer-media" src={`/media/${background.id}`} alt="" />}
    {media && (media.mime.startsWith('video/')
      ? <VideoAsset className="layer-media" assetId={media.id} asset={media} startedAt={live.mediaStartedAt} />
      : <img className="layer-media foreground" src={`/media/${media.id}`} alt="" />)}
    <TransitioningSlide live={live} serverTime={serverTime} assets={assets} />
    {live.message && <div className="message-layer">{live.message}</div>}
    {placeholder && !program && !live.blackout && !live.slides && !live.message && !media && !background &&
      <div className="off-air"><Monitor size={24} /><span>No active layers</span></div>}
    {live.blackout && <div className="blackout-layer">{placeholder && 'Blackout'}</div>}
  </div>;
}

function StageClock() {
  const [time, setTime] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <time>{time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</time>;
}

function Stage({ state }: { state: Output }) {
  return <div className="stage-layout">
    <header><span><Activity size={16} /> Stage monitor</span>{state.stageClock && <StageClock />}</header>
    <div className="stage-cues">
      <section><h2>Current</h2>{state.live.slides ? <SlideContent slide={state.live.slides} /> : <p>—</p>}</section>
      <section><h2>Up next</h2>{state.next ? <SlideContent slide={state.next} /> : <p>—</p>}</section>
    </div>
    <section className="stage-notes"><h2>Speaker notes</h2><p>{state.live.slides?.notes || '—'}</p></section>
  </div>;
}

function Display({ role, authChanged }: { role: Exclude<Role, 'operator'>; authChanged?: () => void }) {
  const { state, connected } = useShow<Output>(role, authChanged);
  const program = role === 'local' || role === 'remote' ? role : undefined;
  return <main className={`display ${role === 'stage' ? 'stage' : 'audience'}`}>
    {state && <FontStyles fonts={state.fontLibrary} />}
    {state && (role === 'stage' ? <Stage state={state} /> : <Audience {...state} program={program} />)}
    {role !== 'audience' && !connected && <span className="output-status">Reconnecting…</span>}
    <button className="fullscreen" onClick={() => {
      const request = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      void request.catch(() => {});
    }} aria-label="Toggle fullscreen" title="Toggle fullscreen"><Maximize size={18} /></button>
  </main>;
}

const move = <T,>(items: T[], from: number, to: number) => {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
};

function Modal({ title, children, close, wide }: { title: string; children: React.ReactNode; close: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className={wide ? 'wide-dialog' : undefined} onCancel={event => { event.preventDefault(); close(); }}>
    <header><h2>{title}</h2><button className="icon" aria-label="Close" onClick={close}><X size={19} /></button></header>
    {children}
  </dialog>;
}

type SlideDrag = { layer: SlideLayer; clientX: number; clientY: number; frame: DOMRect; resize: boolean };
function SlideEditor({ original, assets, fontLibrary, upload, save, close }: {
  original: Slide; assets: Asset[]; fontLibrary: Font[]; upload: (file: File) => Promise<Asset>;
  save: (slide: Slide) => Promise<void>; close: () => void;
}) {
  const [slide, setSlide] = useState(original);
  const [selected, select] = useState(original.layers.at(-1)?.id);
  const [busy, setBusy] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [saveError, setSaveError] = useState('');
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<SlideDrag>(null);
  const effect = slide.transition ?? defaultSlideTransition;
  const effectNames: Record<SlideTransition['effect'], string> = {
    cut: 'Cut', fade: 'Fade', 'push-left': 'Push left', 'push-right': 'Push right'
  };
  const selectedLayer = slide.layers.find(layer => layer.id === selected);
  const change = <K extends keyof Slide,>(key: K, value: Slide[K]) => setSlide(previous => ({ ...previous, [key]: value }));
  async function uploadMedia(file: File) {
    setUploadingMedia(true);
    try { return await upload(file); }
    finally { setUploadingMedia(false); }
  }

  function startDrag(event: React.PointerEvent, resize: boolean) {
    if (!selectedLayer || !frame.current || event.button !== 0 || uploadingMedia) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { layer: selectedLayer, clientX: event.clientX, clientY: event.clientY, frame: frame.current.getBoundingClientRect(), resize };
  }
  function moveDrag(event: React.PointerEvent) {
    if (!drag.current) return;
    const { layer, frame, clientX, clientY, resize } = drag.current;
    const clamp = (n: number, min: number, max: number) => Math.round(Math.max(min, Math.min(max, n)) * 10) / 10;
    const dx = 100 * (event.clientX - clientX) / frame.width;
    const dy = 100 * (event.clientY - clientY) / frame.height;
    const geometry = resize
      ? { width: clamp(layer.width + dx, 1, 100), height: clamp(layer.height + dy, 1, 100) }
      : { x: clamp(layer.x + dx, 0, 99), y: clamp(layer.y + dy, 0, 99) };
    setSlide(previous => ({ ...previous, layers: previous.layers.map(item => item.id === layer.id ? { ...item, ...geometry } : item) }));
  }
  function selectAt(event: React.PointerEvent<HTMLDivElement>) {
    const rect = frame.current?.getBoundingClientRect();
    if (!rect) return;
    const x = 100 * (event.clientX - rect.left) / rect.width;
    const y = 100 * (event.clientY - rect.top) / rect.height;
    select(slide.layers.findLast(layer => layer.visible && x >= layer.x && x <= layer.x + layer.width &&
      y >= layer.y && y <= layer.y + layer.height)?.id);
  }

  return <Modal title="Slide editor" close={close} wide>
    <form onSubmit={async event => {
      event.preventDefault();
      if (uploadingMedia || busy) return;
      setBusy(true); setSaveError('');
      try { await save(slide); close(); }
      catch (cause) { setSaveError((cause as Error).message); setBusy(false); }
    }}>
      <div className="slide-editor-grid">
        <section className="slide-editor-preview" aria-label="Slide preview">
          <div className="slide-editor-surface" ref={frame} onPointerDown={selectAt} onPointerMove={moveDrag}
            onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
            <Artwork slide={slide} assets={assets} />
            {selectedLayer && <div className="selection-box" aria-hidden="true"
              style={{ left: `${selectedLayer.x}%`, top: `${selectedLayer.y}%`, width: `${selectedLayer.width}%`, height: `${selectedLayer.height}%` }}
              onPointerDown={event => startDrag(event, false)}>
              <div className="resize-handle" onPointerDown={event => startDrag(event, true)} />
            </div>}
          </div>
          <label>Starter layout<select value="" onChange={event => {
            const layout = event.target.value as typeof layoutNames[number];
            if (slide.layers.length && !confirm('Replace the current layers with this layout?')) return;
            const layers = layoutLayers(layout, newId);
            change('layers', layers);
            select(layers.find(layer => layer.kind === 'text')?.id);
          }}><option value="" disabled>Choose a layout</option>
            {layoutNames.map(layout => <option key={layout}>{layout}</option>)}
          </select></label>
          <label>Slide name<input autoFocus value={slide.name} maxLength={300} onChange={e => change('name', e.target.value)} /></label>
          <fieldset className="cue-transition-settings"><legend>Transition into this slide</legend>
            <div className="design-fields">
              <label>Effect<select value={effect.effect} onChange={event => change('transition', {
                ...effect, effect: event.target.value as SlideTransition['effect']
              })}>{transitionEffects.map(key => <option key={key} value={key}>{effectNames[key]}</option>)}</select></label>
              {effect.effect !== 'cut' && <label>Duration (ms)<input type="number" required min={100} max={3000} step={1}
                defaultValue={effect.durationMs} onChange={event => change('transition', {
                  ...effect, durationMs: Math.max(100, Math.min(3000, Math.round(event.target.valueAsNumber || 300)))
                })} /></label>}
            </div>
          </fieldset>
          <label>Speaker notes<textarea rows={3} value={slide.notes} maxLength={5000} onChange={e => change('notes', e.target.value)} /></label>
        </section>
        <SlideDesign slide={slide} assets={assets} fontLibrary={fontLibrary} selected={selected} select={select}
          setLayers={layers => change('layers', layers)} newId={newId} upload={uploadMedia} />
      </div>
      {saveError && <p className="form-error" role="alert">{saveError}</p>}
      <footer><button type="button" onClick={close}>Cancel</button>
        <button className="primary" disabled={busy || uploadingMedia}>{uploadingMedia ? 'Uploading media…' : 'Save slide'}</button></footer>
    </form>
  </Modal>;
}

function PlaylistEditor({ original, decks, save, close }: {
  original: Playlist; decks: Deck[]; save: (playlist: Playlist) => Promise<void>; close: () => void;
}) {
  const [list, setList] = useState(original);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const available = decks.filter(deck => !list.decks.includes(deck.id));
  return <Modal title="Playlist editor" close={close}>
    <form onSubmit={async event => {
      event.preventDefault(); setBusy(true); setSaveError('');
      try { await save(list); close(); } catch (cause) { setSaveError((cause as Error).message); setBusy(false); }
    }}>
      <label>Playlist name<input autoFocus required maxLength={120} value={list.name} onChange={e => setList({ ...list, name: e.target.value })} /></label>
      <ol className="playlist-edit">
        {list.decks.map((id, index) => <li key={id}>
          <span>{decks.find(deck => deck.id === id)?.name}</span>
          <button type="button" aria-label="Move up" disabled={!index} onClick={() => setList({ ...list, decks: move(list.decks, index, index - 1) })}><ArrowUp size={15} /></button>
          <button type="button" aria-label="Move down" disabled={index === list.decks.length - 1} onClick={() => setList({ ...list, decks: move(list.decks, index, index + 1) })}><ArrowDown size={15} /></button>
          <button type="button" aria-label="Remove from playlist" onClick={() => setList({ ...list, decks: list.decks.filter(deck => deck !== id) })}><X size={15} /></button>
        </li>)}
      </ol>
      <label>Add presentation<select value="" onChange={e => setList({ ...list, decks: [...list.decks, e.target.value] })}>
        <option value="" disabled>{available.length ? 'Choose a presentation' : 'All presentations are included'}</option>
        {available.map(deck => <option key={deck.id} value={deck.id}>{deck.name}</option>)}
      </select></label>
      {saveError && <p className="form-error" role="alert">{saveError}</p>}
      <footer><button type="button" onClick={close}>Cancel</button><button className="primary" disabled={busy}>Save playlist</button></footer>
    </form>
  </Modal>;
}

function NameEditor({ original, save, close }: { original: string; save: (name: string) => Promise<void>; close: () => void }) {
  const [name, setName] = useState(original);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  return <Modal title={original ? 'Rename presentation' : 'New presentation'} close={close}>
    <form onSubmit={async event => {
      event.preventDefault(); setBusy(true); setSaveError('');
      try { await save(name.trim()); close(); } catch (cause) { setSaveError((cause as Error).message); setBusy(false); }
    }}>
      <label>Presentation name<input autoFocus required maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
      {saveError && <p className="form-error" role="alert">{saveError}</p>}
      <footer><button type="button" onClick={close}>Cancel</button><button className="primary" disabled={busy || !name.trim()}>Save presentation</button></footer>
    </form>
  </Modal>;
}

function PresentationEditor({ original, save, close }: { original: Deck; save: (deck: Deck) => Promise<void>; close: () => void }) {
  const [draft, setDraft] = useState(original);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <Modal title="Edit presentation" close={close}>
    <form onSubmit={async event => {
      event.preventDefault(); setBusy(true); setError('');
      try { await save({ ...draft, name: draft.name.trim() }); close(); }
      catch (cause) { setError((cause as Error).message); setBusy(false); }
    }}>
      <label>Presentation name<input autoFocus required maxLength={120} value={draft.name}
        onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
      <ol className="playlist-edit">{draft.slides.map((slide, index) => <li key={slide.id}>
        <span>{index + 1}. {slide.name || 'Untitled slide'}</span>
        <button type="button" aria-label={`Move slide ${index + 1} up`} disabled={index === 0}
          onClick={() => setDraft({ ...draft, slides: move(draft.slides, index, index - 1) })}><ArrowUp size={15} /></button>
        <button type="button" aria-label={`Move slide ${index + 1} down`} disabled={index === draft.slides.length - 1}
          onClick={() => setDraft({ ...draft, slides: move(draft.slides, index, index + 1) })}><ArrowDown size={15} /></button>
      </li>)}</ol>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer><button type="button" onClick={close}>Cancel</button>
        <button className="primary" disabled={busy || !draft.name.trim()}>Save presentation</button></footer>
    </form>
  </Modal>;
}

function Operator({ user, signOut, refresh, page }: {
  user: User; signOut: () => void; refresh: () => void; page: 'operator' | 'library' | 'production';
}) {
  const { state, connected } = useShow<State & { serverTime: number; inputs: LiveInput[] }>('operator', refresh);
  const canEdit = user.permissions.includes('edit');
  const canRun = user.permissions.includes('run');
  const canAdmin = user.permissions.includes('admin');
  const [organizing, setOrganizing] = useState(false);
  const [selection, select] = useState<{ deckId: string; playlistId: string | null }>();
  const [slideDraft, setSlideDraft] = useState<{ deck: Deck; slide: Slide }>();
  const [playlistDraft, setPlaylistDraft] = useState<Playlist>();
  const [deckDraft, setDeckDraft] = useState<Deck>();
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<'audience' | 'stage' | Program>('audience');
  const [error, setError] = useState('');
  const [libraryTab, setLibraryTab] = useState<'media' | 'fonts'>('media');
  const deck = state?.decks.find(item => item.id === selection?.deckId) ?? state?.decks[0];
  const playlist = state?.playlists.find(item => item.id === selection?.playlistId)
    ?? (!selection ? state?.playlists.find(item => deck && item.decks.includes(deck.id)) : undefined);

  async function request(url: string, options: RequestInit) {
    setError('');
    try {
      const headers = new Headers(options.headers);
      if (state?.productionId) headers.set('X-Production-Id', state.productionId);
      const response = await fetch(url, { ...options, headers });
      if (response.status === 401 || response.status === 403) refresh();
      if (!response.ok) throw new Error((await response.json()).error ?? 'Request failed.');
      return response;
    } catch (cause) {
      const message = (cause as Error).message;
      setError(message);
      throw cause;
    }
  }
  const send = async (action: Action) => { await request('/api/action', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action)
  }); };
  const uploadAsset = async (file: File): Promise<Asset> => (await request(`/api/media?name=${encodeURIComponent(file.name)}`, {
    method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file
  })).json();
  const addLink = async (name: string, url: string) => {
    await request('/api/media/link', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, url })
    });
  };
  const act = (action: Action) => { void send(action).catch(() => {}); };
  useEffect(() => {
    select(undefined);
    setSlideDraft(undefined);
    setDeckDraft(undefined);
    setPlaylistDraft(undefined);
    setOrganizing(false);
    setMessage('');
  }, [state?.productionId]);

  useEffect(() => {
    if (!connected || !canRun || page !== 'operator') return;
    function keyboard(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (event.target instanceof HTMLElement && event.target.closest('button, input, textarea, select, a, [contenteditable]')) ||
        document.querySelector('dialog[open]')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        act({ type: 'step', direction: event.key === 'ArrowRight' ? 1 : -1 });
      }
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [connected, canRun, page, state?.productionId]);

  if (!state) return <div className="loading"><Radio /> Connecting to KoaPresents…</div>;
  const stage: Output = {
    ...state, stageClock: state.settings.stageClock, next: findSlide(state, adjacent(state, 1))
  };
  const onAir = !state.live.blackout && Boolean(state.live.slides || state.live.background || state.live.media || state.live.message ||
    state.inputs?.some(source => Object.values(state.live.videoRoutes ?? {}).includes(source.id)));
  const saveDeck = (deck: Deck) => send({ type: 'saveDeck', deck });
  const take = (slide: Slide) => {
    if (deck) act({ type: 'take', deckId: deck.id, slideId: slide.id, playlistId: playlist?.id ?? null });
  };
  const openMessage = (event: FormEvent) => {
    event.preventDefault();
    act({ type: 'message', text: message.trim() });
  };

  if (page === 'production') return <div className="console">
    <header className="topbar">
      <a className="brand" href="/operator"><span className="brand-mark"><Clapperboard size={19} /></span>KoaPresents</a>
      <div className="top-actions"><a href="/operator">Operator console</a><button onClick={signOut}><LogOut size={15} /> Sign out</button></div>
    </header>
    <ProductionPage canEdit={canEdit} canRun={canRun} restore={async file => {
      await request('/api/production', {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Production-Revision': String(state.revision) }, body: file
      });
    }} />
  </div>;
  if (page === 'library') return <div className="console">
    <FontStyles fonts={state.fontLibrary} />
    <header className="topbar">
      <a className="brand" href="/operator"><span className="brand-mark"><Clapperboard size={19} /></span>KoaPresents</a>
      <div className="top-actions"><a href="/demo">Slide demos</a><a href="/operator">Operator console</a><button onClick={signOut}><LogOut size={15} /> Sign out</button></div>
    </header>
    <main className="library-view">
      <h1>Libraries</h1>
      <div className="segmented library-tabs" aria-label="Library type">
        <button aria-pressed={libraryTab === 'media'} onClick={() => setLibraryTab('media')}>Media</button>
        <button aria-pressed={libraryTab === 'fonts'} onClick={() => setLibraryTab('fonts')}>Fonts</button>
      </div>
      {libraryTab === 'media'
        ? <MediaLibrary assets={state.assets} connected={connected} full upload={canEdit ? uploadAsset : undefined} addLink={canEdit ? addLink : undefined} />
        : <FontLibrary imported={state.fontLibrary} importFont={canEdit ? async family => {
          await request('/api/fonts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ family }) });
        } : undefined} />}
    </main>
  </div>;

  return <div className="console">
    <FontStyles fonts={state.fontLibrary} />
    <header className="topbar">
      <a className="brand" href="/"><span className="brand-mark"><Clapperboard size={19} /></span>KoaPresents</a>
      <span className="top-divider" /><span className="workspace-label">Show control</span>
      <div className="top-actions">
        <span className={`connection ${connected ? 'online' : ''}`}><i />{connected ? 'Connected' : 'Reconnecting'}</span>
        <a href="/audience" target="_blank" rel="noreferrer"><Monitor size={15} /> Audience <ExternalLink size={12} /></a>
        {canRun && <a href="/inputs" target="_blank" rel="noreferrer">Video inputs</a>}
        {canRun && <a href="/stage" target="_blank" rel="noreferrer"><Activity size={15} /> Stage <ExternalLink size={12} /></a>}
        <a href="/guide.html">User guide</a>
        <a href="/demo">Slide demos</a>
        {canEdit && <a href="/production">Production</a>}
        <a href="/library"><FolderOpen size={15} /> Libraries</a>
        {canAdmin && <a href="/users"><Users size={15} /> Users</a>}
        <button title={`Signed in as ${user.username}`} onClick={signOut}><LogOut size={15} /> Sign out</button>
      </div>
    </header>
    <div className="workspace">
      <aside className="sidebar">
        <div className="section-title"><h2>Playlists</h2>{canEdit && <button className="icon" aria-label="New playlist" onClick={() => setPlaylistDraft({ id: newId(), name: '', decks: [] })}><Plus size={17} /></button>}</div>
        {state.playlists.map(list => <div className="playlist-group" key={list.id}>
          <div className={`playlist-heading ${playlist?.id === list.id ? 'selected' : ''}`}>
            <button onClick={() => list.decks.length ? select({ playlistId: list.id, deckId: list.decks[0] }) : canEdit && setPlaylistDraft(list)}><ListMusic size={16} />{list.name}</button>
            {canEdit && <button className="icon" aria-label={`Edit playlist ${list.name}`} onClick={() => setPlaylistDraft(list)}><Pencil size={13} /></button>}
          </div>
          {list.decks.map(id => {
            const item = state.decks.find(d => d.id === id);
            return item && <button key={id} className={`nav-deck ${playlist?.id === list.id && deck?.id === id ? 'selected' : ''}`}
              onClick={() => select({ deckId: id, playlistId: list.id })}><Presentation size={15} /><span>{item.name}</span><small>{item.slides.length}</small></button>;
          })}
        </div>)}
        <div className="section-title library-title"><h2>Presentations</h2>{canEdit && <button className="icon" aria-label="New presentation" onClick={() => setDeckDraft({ id: newId(), name: '', slides: [] })}><Plus size={17} /></button>}</div>
        {state.decks.map(item => <button key={item.id} className={`nav-deck ${!playlist && deck?.id === item.id ? 'selected' : ''}`}
          onClick={() => select({ deckId: item.id, playlistId: null })}><Presentation size={15} /><span>{item.name}</span><small>{item.slides.length}</small></button>)}
      </aside>

      <main className="cue-workspace">
        <section className="deck-section">
          <div className="deck-header">
            <div><p className="eyebrow">{playlist?.name ?? 'Presentation library'}</p><h1>{deck?.name ?? 'Presentations'}</h1><p className="deck-meta">{deck?.slides.length ?? 0} slides{canRun && ' · Click a slide to take it live'}</p></div>
            {deck && canEdit && <div className="deck-actions">
              <button className="icon bordered" aria-label="Rename presentation" onClick={() => setDeckDraft(deck)}><Pencil size={16} /></button>
              <button onClick={() => setOrganizing(true)}>Edit presentation</button>
              <button className="primary" onClick={() => setSlideDraft({ deck, slide: initialSlide() })}><Plus size={16} /> Add slide</button>
            </div>}
          </div>
          <div className="slides-grid">
            {deck?.slides.map((slide, index) => {
              const active = state.live.slides?.id === slide.id && state.live.cue?.deckId === deck.id;
              return <article className={`slide-card ${active ? 'active' : ''}`} key={slide.id}>
                <button className="slide-take" disabled={!connected || !canRun} aria-label={`Take ${slide.name || 'untitled slide'} live`} onClick={() => take(slide)}><Artwork slide={slide} assets={state.assets} /></button>
                <div className="slide-label"><span className="slide-num">{String(index + 1).padStart(2, '0')}</span><span>{slide.name || 'Untitled slide'}</span>
                  {canEdit && <><button className="icon" aria-label={`Edit ${slide.name || 'untitled slide'}`} onClick={() => setSlideDraft({ deck, slide })}><Pencil size={13} /></button>
                  <button className="icon" aria-label={`Delete ${slide.name || 'untitled slide'}`} onClick={() => {
                    if (confirm('Delete this slide from the presentation?')) void saveDeck({ ...deck, slides: deck.slides.filter(item => item.id !== slide.id) }).catch(() => {});
                  }}><Trash2 size={13} /></button></>}
                </div>
              </article>;
            })}
            {deck && canEdit && <button className="add-card" onClick={() => setSlideDraft({ deck, slide: initialSlide() })}><Plus size={22} /> Add slide</button>}
          </div>
        </section>

        <MediaLibrary assets={state.assets} connected={connected}
          upload={canEdit ? uploadAsset : undefined} addLink={canEdit ? addLink : undefined}
          take={canRun ? (asset, layer) => act({ type: 'media', layer, mediaId: asset.id }) : undefined} />
      </main>

      <aside className="control-panel">
        <div className="monitor-heading"><h2><Monitor size={16} /> Output monitor</h2><span className={`air-status ${onAir ? 'on' : ''}`}><i />{state.live.blackout ? 'BLACKOUT' : onAir ? 'ON AIR' : 'OFF AIR'}</span></div>
        <div className="segmented" aria-label="Preview output">
          <button aria-pressed={preview === 'audience'} onClick={() => setPreview('audience')}>Audience</button>
          <button aria-pressed={preview === 'stage'} onClick={() => setPreview('stage')}>Stage</button>
          {canRun && programs.map(program => <button key={program}
            aria-pressed={preview === program} onClick={() => setPreview(program)}>{programLabels[program]}</button>)}
        </div>
        <div className="monitor-preview">{preview === 'audience' ? <Audience {...state} placeholder /> : preview === 'stage' ? <Stage state={stage} />
          : canRun && <Audience {...state} live={programLive(state.live, state.settings.programs?.[preview] ?? defaultProgramStyle)}
            program={preview} placeholder />}</div>
        {canRun && <><div className="transport">
          <button disabled={!connected || !adjacent(state, -1)} onClick={() => act({ type: 'step', direction: -1 })}><ChevronLeft size={16} /> Previous</button>
          <button disabled={!connected || !adjacent(state, 1)} onClick={() => act({ type: 'step', direction: 1 })}>Next <ChevronRight size={16} /></button>
        </div>
        <button className="blackout-button" disabled={!connected} aria-pressed={state.live.blackout}
          onClick={() => act({ type: 'blackout', enabled: !state.live.blackout })}><span />{state.live.blackout ? 'Restore audience output' : 'Blackout'}</button>

        <section className="live-controls">
          <h2><Layers size={16} /> Live layers</h2>
          {[...layers].reverse().map(layer => <div className="layer-row" key={layer}>
            <i className={state.live[layer] ? 'lit' : ''} /><span>{layerNames[layer]}</span>
            <button disabled={!connected || !state.live[layer]} onClick={() => act({ type: 'clear', layer })} aria-label={`Clear ${layerNames[layer].toLowerCase()}`}>Clear</button>
          </div>)}
          <form className="message-form" onSubmit={openMessage}>
            <label htmlFor="live-message"><MessageSquare size={15} /> Audience message</label>
            <div><input id="live-message" placeholder="Type a message" value={message} onChange={e => setMessage(e.target.value)} maxLength={300} />
              <button className="icon bordered" disabled={!connected || !message.trim()} aria-label="Send audience message"><ArrowRight size={16} /></button></div>
          </form>
          <label className="clock-setting"><input type="checkbox" checked={state.settings.stageClock} disabled={!connected} onChange={e => act({ type: 'settings', stageClock: e.target.checked })} /> Show stage clock</label>
        </section></>}
        {canRun && <ProgramMixer live={state.live} settings={state.settings} inputs={state.inputs ?? []} act={act} connected={connected} />}
      </aside>
    </div>
    <footer className="statusbar"><span><CirclePlay size={14} /> {state.live.slides?.name || 'No slide live'}</span><span>{connected ? 'Server connected' : 'Waiting for server'}</span></footer>
    {error && !slideDraft && !playlistDraft && !deckDraft && <div className="error-toast" role="alert">{error}<button className="icon" aria-label="Dismiss error" onClick={() => setError('')}><X size={16} /></button></div>}
    {organizing && canEdit && deck && <PresentationEditor original={deck} close={() => setOrganizing(false)} save={saveDeck} />}
    {slideDraft && canEdit && <SlideEditor original={slideDraft.slide} assets={state.assets} fontLibrary={state.fontLibrary} upload={uploadAsset} close={() => { setSlideDraft(undefined); setError(''); }} save={async slide => {
      const current = state.decks.find(item => item.id === slideDraft.deck.id) ?? slideDraft.deck;
      const slides = current.slides.some(item => item.id === slide.id)
        ? current.slides.map(item => item.id === slide.id ? slide : item) : [...current.slides, slide];
      await saveDeck({ ...current, slides });
    }} />}
    {playlistDraft && canEdit && <PlaylistEditor original={playlistDraft} decks={state.decks} close={() => { setPlaylistDraft(undefined); setError(''); }} save={list => send({ type: 'savePlaylist', playlist: list })} />}
    {deckDraft && canEdit && <NameEditor original={deckDraft.name} close={() => { setDeckDraft(undefined); setError(''); }} save={async name => {
      const current = state.decks.find(item => item.id === deckDraft.id) ?? deckDraft;
      await saveDeck({ ...current, name });
      if (!deckDraft.name) select({ deckId: current.id, playlistId: null });
    }} />}
  </div>;
}

const path = location.pathname;
const program = path === '/local' ? 'local' : path === '/remote' ? 'remote' : undefined;
const inputs = path === '/inputs';
const view = path === '/audience' ? 'audience' : path === '/stage' || program || inputs ? 'stage'
  : path === '/users' ? 'users' : 'operator';
const demo = path === '/demo';
const pageTitle = demo ? 'Slide demos' : program ? programLabels[program] : inputs ? 'Video inputs' :
  view !== 'operator' ? view[0].toUpperCase() + view.slice(1) : '';
document.title = pageTitle ? `${pageTitle} · KoaPresents` : 'KoaPresents';
createRoot(document.getElementById('root')!).render(demo ? <DemoGallery /> : view === 'audience' ? <Display role="audience" />
  : <AuthGate view={view} requiredArea={program || inputs ? 'Live video' : undefined}>{(user, signOut, refresh) => view === 'users'
    ? <UserConsole current={user} signOut={signOut} refresh={refresh} />
    : inputs ? <VideoInputs signOut={signOut} newId={newId} />
    : view === 'stage' ? <Display role={program ?? 'stage'} authChanged={refresh} />
    : <Operator user={user} signOut={signOut} refresh={refresh} page={path === '/library' ? 'library' : path === '/production' ? 'production' : 'operator'} />}</AuthGate>);
