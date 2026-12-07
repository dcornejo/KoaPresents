/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Camera, Clapperboard, MonitorUp, X } from 'lucide-react';
import { defaultProgramStyle, programLabels, programs, type Action, type Live, type LiveInput, type Program, type State } from './model.js';

type Offer = { kind: 'offer' | 'answer'; sdp: string };
type Signal = Offer | { kind: 'ice'; candidate: RTCIceCandidateInit };
type Wire = { type: 'ready' } | { type: 'open'; peer: string; source?: LiveInput } |
  { type: 'stop'; peer: string } | { type: 'signal'; peer: string; data: Signal };
type Peer = {
  connection: RTCPeerConnection; candidates: RTCIceCandidateInit[];
  queue: Promise<void>;
};

const rtcUrl = (endpoint: string) =>
  `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/rtc/${endpoint}`;

function signaling(endpoint: string, options: {
  opened?: (socket: WebSocket) => void; message: (socket: WebSocket, payload: Wire) => void;
  disconnected: (event?: CloseEvent) => void;
}) {
  let socket: WebSocket;
  let retry: ReturnType<typeof setTimeout>;
  let stopped = false;
  let delay = 300;
  function open() {
    socket = new WebSocket(rtcUrl(endpoint));
    socket.onopen = () => options.opened?.(socket);
    socket.onmessage = event => {
      if (stopped) return;
      delay = 300;
      options.message(socket, JSON.parse(event.data) as Wire);
    };
    socket.onclose = event => {
      if (stopped) return;
      options.disconnected(event);
      if (event.code === 4001) return;
      retry = setTimeout(open, delay);
      delay = Math.min(delay * 2, 5000);
    };
    socket.onerror = () => socket.close();
  }
  open();
  return () => {
    stopped = true;
    clearTimeout(retry);
    socket.close();
    options.disconnected();
  };
}

function send(socket: WebSocket, peer: string, data: Signal) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'signal', peer, data }));
}

function createPeer(socket: WebSocket, id: string): Peer {
  const connection = new RTCPeerConnection();
  connection.onicecandidate = event => {
    if (event.candidate) send(socket, id, { kind: 'ice', candidate: event.candidate.toJSON() });
  };
  return { connection, candidates: [], queue: Promise.resolve() };
}

function receiveSignal(socket: WebSocket, id: string, peer: Peer, data: Signal) {
  const { connection } = peer;
  peer.queue = peer.queue.then(async () => {
    if (connection.signalingState === 'closed') return;
    if (data.kind === 'ice') {
      if (connection.remoteDescription) await connection.addIceCandidate(data.candidate);
      else peer.candidates.push(data.candidate);
      return;
    }
    await connection.setRemoteDescription({ type: data.kind, sdp: data.sdp });
    for (const candidate of peer.candidates.splice(0)) await connection.addIceCandidate(candidate);
    if (data.kind === 'offer') {
      const answer = await connection.createAnswer();
      await connection.setLocalDescription(answer);
      if (answer.sdp) send(socket, id, { kind: 'answer', sdp: answer.sdp });
    }
  }).catch(() => {
    if (connection.signalingState !== 'closed') {
      connection.close();
      socket.close(4002, 'Video negotiation failed');
    }
  });
}

export function LiveProgramVideo({ program }: { program: Program }) {
  const [source, setSource] = useState<LiveInput>();
  const player = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let active: { id: string; peer: Peer } | undefined;
    function clear() {
      active?.peer.connection.close();
      active = undefined;
      if (player.current) player.current.srcObject = null;
      setSource(undefined);
    }
    return signaling(program, {
      disconnected: clear,
      message(socket, message) {
        if (message.type === 'open') {
          clear();
          const peer = createPeer(socket, message.peer);
          active = { id: message.peer, peer };
          peer.connection.ontrack = event => {
            if (active?.peer !== peer || !player.current) return;
            player.current.srcObject = event.streams[0] ?? new MediaStream([event.track]);
            setSource(message.source);
            void player.current.play().catch(() => {});
          };
          peer.connection.onconnectionstatechange = () => {
            if (active?.peer === peer && peer.connection.connectionState === 'failed') socket.close(4002, 'Video connection failed');
          };
        } else if (message.type === 'stop' && active?.id === message.peer) clear();
        else if (message.type === 'signal' && active?.id === message.peer) receiveSignal(socket, message.peer, active.peer, message.data);
      }
    });
  }, [program]);
  return <video ref={player} className="layer-media live-program-video" aria-label={source?.name ?? 'Live video'}
    data-input={source?.id} muted autoPlay playsInline />;
}

function InputTile({ source, remove }: { source: CapturedInput; remove: () => void }) {
  const player = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState('Connecting');
  useEffect(() => {
    if (player.current) player.current.srcObject = source.stream;
    const peers = new Map<string, Peer>();
    return signaling('input', {
      opened(socket) { socket.send(JSON.stringify({ type: 'publish', id: source.id, name: source.name })); },
      disconnected(event) {
        for (const peer of peers.values()) peer.connection.close();
        peers.clear();
        if (event) setStatus(event.code === 4001 ? 'Sign in again' : 'Reconnecting');
      },
      message(socket, message) {
        if (message.type === 'ready') setStatus('Available to route');
        else if (message.type === 'open') {
          const peer = createPeer(socket, message.peer);
          peers.set(message.peer, peer);
          for (const track of source.stream.getVideoTracks()) peer.connection.addTrack(track, source.stream);
          peer.queue = (async () => {
            const offer = await peer.connection.createOffer();
            await peer.connection.setLocalDescription(offer);
            if (offer.sdp) send(socket, message.peer, { kind: 'offer', sdp: offer.sdp });
          })().catch(() => {
            if (peer.connection.signalingState !== 'closed') socket.close(4002, 'Video negotiation failed');
          });
        } else if (message.type === 'stop') {
          peers.get(message.peer)?.connection.close();
          peers.delete(message.peer);
        } else if (message.type === 'signal') {
          const peer = peers.get(message.peer);
          if (peer) receiveSignal(socket, message.peer, peer, message.data);
        }
      }
    });
  }, [source]);
  return <article className="input-tile">
    <video ref={player} muted autoPlay playsInline aria-label={source.name} />
    <div><span><strong>{source.name}</strong><small>{status}</small></span>
      <button onClick={remove} aria-label={`Stop ${source.name}`}><X size={16} /> Stop</button></div>
  </article>;
}

type CapturedInput = LiveInput & { stream: MediaStream };

export function VideoInputs({ signOut, newId }: { signOut: () => void; newId: () => string }) {
  const [inputs, setInputs] = useState<CapturedInput[]>([]);
  const opened = useRef(new Map<string, CapturedInput>());
  const mounted = useRef(true);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function listDevices() {
    try { setDevices((await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'videoinput')); }
    catch { /* Some browsers only expose devices after approval. */ }
  }
  useEffect(() => {
    mounted.current = true;
    void listDevices();
    const active = opened.current;
    navigator.mediaDevices?.addEventListener('devicechange', listDevices);
    return () => {
      mounted.current = false;
      navigator.mediaDevices?.removeEventListener('devicechange', listDevices);
      for (const source of active.values()) source.stream.getTracks().forEach(track => track.stop());
      active.clear();
    };
  }, []);

  function stop(id: string) {
    const source = opened.current.get(id);
    if (!source) return;
    opened.current.delete(id);
    source.stream.getTracks().forEach(track => track.stop());
    setInputs(previous => previous.filter(input => input.id !== id));
  }

  async function capture(event: FormEvent, kind: 'camera' | 'window') {
    event.preventDefault();
    if (busy || inputs.length >= 8) return;
    setBusy(true); setError('');
    try {
      if (!navigator.mediaDevices) throw new Error('Open Video Inputs on localhost or through HTTPS to capture video.');
      const stream = kind === 'camera'
        ? await navigator.mediaDevices.getUserMedia({ video: { ...(device ? { deviceId: { exact: device } } : {}),
          width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
        : await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
      const id = newId();
      const label = name.trim() || stream.getVideoTracks()[0]?.label.slice(0, 80) || (kind === 'camera' ? 'Camera' : 'Window');
      const source = { id, name: label, stream };
      for (const track of stream.getVideoTracks()) track.addEventListener('ended', () => stop(id), { once: true });
      opened.current.set(id, source);
      setInputs(previous => [...previous, source]);
      setName('');
      void listDevices();
    } catch (cause) {
      if (mounted.current) setError((cause as Error).message || 'The video source could not be opened.');
    } finally { if (mounted.current) setBusy(false); }
  }

  return <div className="console">
    <header className="topbar">
      <a className="brand" href="/operator"><span className="brand-mark"><Clapperboard size={19} /></span>KoaPresents</a>
      <div className="top-actions"><a href="/operator">Operator console</a><button onClick={signOut}>Sign out</button></div>
    </header>
    <main className="library-view">
      <h1>Video inputs</h1>
      <p className="input-explainer">Capture a camera or share a window. Keep this page open while the source is in use.</p>
      <form className="library-filters" onSubmit={event => { void capture(event, 'camera'); }}>
        <label>Source name<input maxLength={80} value={name} placeholder="e.g. Song leader" onChange={event => setName(event.target.value)} /></label>
        <label>Camera<select value={device} onChange={event => setDevice(event.target.value)}>
          <option value="">Default camera</option>
          {devices.filter(device => device.deviceId).map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Camera ${index + 1}`}</option>)}
        </select></label>
        <button className="primary" disabled={busy || inputs.length >= 8}><Camera size={16} /> Add camera</button>
        <button type="button" disabled={busy || inputs.length >= 8} onClick={event => { void capture(event, 'window'); }}><MonitorUp size={16} /> Share window or screen</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="input-grid">{inputs.map(source => <InputTile key={source.id} source={source} remove={() => stop(source.id)} />)}</div>
    </main>
  </div>;
}

export function ProgramMixer({ live, settings, inputs, act, connected }: {
  live: Live; settings: State['settings']; inputs: LiveInput[]; act: (action: Action) => void; connected: boolean;
}) {
  return <section className="program-mixer">
    <h2>Program mixes</h2>
    {programs.map(program => {
      const sourceId = live.videoRoutes?.[program] ?? '';
      const style = settings.programs?.[program] ?? defaultProgramStyle;
      return <fieldset key={program} disabled={!connected}>
        <legend>{programLabels[program]}</legend>
        <label>Video source<select value={sourceId} onChange={event => act({ type: 'routeVideo', program, sourceId: event.target.value || null })}>
          <option value="">No live video</option>
          {sourceId && !inputs.some(input => input.id === sourceId) && <option value={sourceId}>Selected source offline</option>}
          {inputs.map(input => <option key={input.id} value={input.id}>{input.name}</option>)}
        </select></label>
        <label>Slide overlay<select value={style.slides} onChange={event => act({
          type: 'programStyle', program, style: { ...style, slides: event.target.value as typeof style.slides }
        })}>
          <option value="all">All slide layers</option><option value="text">Text layers only</option><option value="hidden">Hide slides</option>
        </select></label>
        <div className="mix-layers">{(['background', 'media', 'message'] as const).map(key => <label key={key}>
          <input type="checkbox" checked={style[key]} onChange={event => act({
            type: 'programStyle', program, style: { ...style, [key]: event.target.checked }
          })} />{key[0].toUpperCase() + key.slice(1)}
        </label>)}</div>
        <a className="account-link" href={`/${program}`} target="_blank" rel="noreferrer">Open {programLabels[program]}</a>
      </fieldset>;
    })}
  </section>;
}
