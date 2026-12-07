/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import express from 'express';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket, WebSocketServer } from 'ws';
import { accounts, credentials, newUser, updateUser, sessionSeconds, type Permission } from './accounts.js';
import { actionSchema, adjacent, currentSlideTransition, defaultProgramStyle, findSlide, programLive, productionSettingsSchema, fontAlias, migrateSlide, seed, slideAssets, slideFonts, transition, type Asset, type Program, type State } from './model.js';

import { maxMediaBytes, validMediaBytes } from './media-files.js';
import { maxProductionBytes, restoreProduction, writeProduction } from './production.js';
import { videoHub } from './video-hub.js';
import { parseVideoUrl } from './media-source.js';
import { downloadGoogleFont, familySchema } from './google-fonts.js';

const dataDir = resolve(process.env.DATA_DIR ?? 'data');
mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(resolve(dataDir, 'livepresenter.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS show_state (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, mime TEXT NOT NULL, bytes BLOB NOT NULL);
  CREATE TABLE IF NOT EXISTS font_faces (
    font_id TEXT NOT NULL, position INTEGER NOT NULL, style TEXT NOT NULL, weight TEXT NOT NULL,
    unicode_range TEXT NOT NULL, bytes BLOB NOT NULL, PRIMARY KEY (font_id, position)
  );
`);
const users = accounts(db);
const read = db.prepare('SELECT json FROM show_state WHERE id = 1');
const save = db.prepare('INSERT INTO show_state VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json');
const persisted = read.get();
let state: State = persisted ? JSON.parse(String(persisted.json)) : seed();
if (!persisted || !state.productionId || !state.fontLibrary || state.decks.some(deck => deck.slides.some(slide => !('name' in slide)))) {
  state = {
    ...state, productionId: state.productionId ?? randomUUID(), fontLibrary: state.fontLibrary ?? [],
    decks: state.decks.map(deck => ({ ...deck, slides: deck.slides.map(migrateSlide) })),
    live: { ...state.live, slideStartedAt: state.live.slideStartedAt ?? Date.now(),
      slides: state.live.slides && migrateSlide(state.live.slides) }
  };
  save.run(JSON.stringify(state));
}

if (Object.hasOwn(state.settings.programs ?? {}, 'sanctuary')) {
  state.settings = productionSettingsSchema.parse(state.settings);
  save.run(JSON.stringify(state));
}
// Restart with video routes open-circuit until an operator selects a connected source again.
if (state.live.videoRoutes) {
  state.live.videoRoutes = undefined;
  save.run(JSON.stringify(state));
}

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  next();
});
const server = createServer(app);
const ws = new WebSocketServer({ noServer: true, maxPayload: 1024 });
type Role = 'operator' | 'audience' | 'stage' | Program;
const rtc = new WebSocketServer({ noServer: true, maxPayload: 96 * 1024 });
const canRun = (cookie: string | undefined) => Boolean(users.session(cookie)?.user.permissions.includes('run'));
const video = videoHub(program => state.live.blackout ? null : state.live.videoRoutes?.[program], broadcast);
const clients = new Map<WebSocket, { role: Role; alive: boolean; cookie?: string }>();
const canView = (cookie: string | undefined, role: Role) => {
  if (role === 'audience') return true;
  const rights = users.session(cookie)?.user.permissions;
  return role === 'operator' ? Boolean(rights?.some(right => right === 'edit' || right === 'run')) : Boolean(rights?.includes('run'));
};

function disconnectRevoked() {
  video.revoke();
  for (const [socket, client] of clients) {
    if (!canView(client.cookie, client.role)) socket.close(4001, 'Sign-in required');
  }
}

function snapshot(role: Role) {
  const serverTime = Date.now();
  const active = currentSlideTransition(state.live, serverTime);
  if (role === 'operator') return { ...state, serverTime, inputs: video.inputs(), live: { ...state.live, slideTransition: active } };
  const style = role === 'local' || role === 'remote' ? state.settings.programs?.[role] ?? defaultProgramStyle : undefined;
  const display = style ? programLive({ ...state.live, slideTransition: active }, style) : { ...state.live, slideTransition: active };
  const { background, media, mediaStartedAt, slideStartedAt, message, blackout, slides } = display;
  const visibleSlide = (slide: typeof slides) => slide && {
    ...slide, notes: '', layers: slide.layers.filter(layer => layer.visible && layer.opacity > 0)
  };
  const slideTransition = role !== 'stage' && display.slideTransition
    ? { ...display.slideTransition, outgoing: visibleSlide(display.slideTransition.outgoing)! } : undefined;
  const live = { background, media, mediaStartedAt, slideStartedAt, message, blackout, slides: role === 'stage' ? slides : visibleSlide(slides), slideTransition };
  const outgoing = slideTransition?.outgoing ?? null;
  const activeAssets = new Set([background, media, ...slideAssets(slides), ...slideAssets(outgoing)]);
  const fonts = new Set([...slideFonts(slides), ...slideFonts(outgoing)]);
  const assets = state.assets.filter(asset => activeAssets.has(asset.id));
  const common = { revision: state.revision, serverTime, live, assets, fontLibrary: state.fontLibrary.filter(font => fonts.has(font.id)) };
  if (role !== 'stage') return common;
  return { ...common, next: findSlide(state, adjacent(state, 1)), stageClock: state.settings.stageClock };
}

function broadcast() {
  const messages = new Map<Role, string>();
  for (const [socket, { role }] of clients) {
    if (socket.readyState !== WebSocket.OPEN || !canView(clients.get(socket)?.cookie, role)) continue;
    if (socket.bufferedAmount > 4 * 1024 * 1024) {
      socket.terminate();
      continue;
    }
    if (!messages.has(role)) messages.set(role, JSON.stringify(snapshot(role)));
    socket.send(messages.get(role)!);
  }
}

function commit(next: State) {
  if (next === state) return;
  save.run(JSON.stringify(next));
  state = next;
  video.refresh();
  broadcast();
}

function sameOrigin(origin: string | undefined, host: string | undefined) {
  if (!origin) return true;
  try { return new URL(origin).host === host; }
  catch { return false; }
}

app.use('/api', (req, res, next) => {
  if (!sameOrigin(req.get('origin'), req.get('host'))) {
    res.status(403).json({ error: 'Open the console on this server to make changes.' });
    return;
  }
  res.set('Cache-Control', 'no-store');
  next();
});
const requirePermission = (permission: Permission): express.RequestHandler => (req, res, next) => {
  const auth = users.session(req.headers.cookie);
  if (!auth) { res.status(401).json({ error: 'Sign in to continue.' }); return; }
  if (!auth.user.permissions.includes(permission)) {
    res.status(403).json({ error: `This action requires the ${permission} permission.` });
    return;
  }
  res.locals.auth = auth;
  next();
};
const accountJson = express.json({ limit: '8kb' });
const currentProduction: express.RequestHandler = (req, res, next) => {
  const id = req.get('x-production-id');
  if (id && id !== state.productionId) {
    res.status(409).json({ error: 'The production changed. Reopen your editor and try again.' });
    return;
  }
  next();
};
let attempts = 0;
let windowStart = Date.now();
const cookieOptions = { httpOnly: true, sameSite: 'strict' as const, path: '/' };
app.get('/api/session', (req, res) => {
  res.json({ user: users.session(req.headers.cookie)?.user ?? null });
});
app.post('/api/login', accountJson, (req, res) => {
  const result = credentials.safeParse(req.body);
  if (!result.success) { res.status(401).json({ error: 'Invalid username or password.' }); return; }
  if (Date.now() - windowStart >= 60000) {
    windowStart = Date.now();
    attempts = 0;
  }
  if (attempts >= 30) {
    res.status(429).json({ error: 'Too many sign-in attempts. Try again in a minute.' });
    return;
  }
  attempts += 1;
  const auth = users.login(result.data);
  if (!auth) { res.status(401).json({ error: 'Invalid username or password.' }); return; }
  const previous = users.session(req.headers.cookie);
  if (previous) users.logout(previous.hash);
  disconnectRevoked();
  res.cookie('lp_session', auth.token, {
    ...cookieOptions, secure: req.secure || process.env.SECURE_COOKIES === '1', maxAge: sessionSeconds * 1000
  }).json({ user: auth.user });
});
app.post('/api/logout', (req, res) => {
  const auth = users.session(req.headers.cookie);
  if (auth) users.logout(auth.hash);
  disconnectRevoked();
  res.clearCookie('lp_session', { ...cookieOptions, secure: req.secure || process.env.SECURE_COOKIES === '1' }).sendStatus(204);
});
app.get('/api/users', requirePermission('admin'), (_req, res) => res.json({ users: users.list() }));
app.post('/api/users', requirePermission('admin'), accountJson, (req, res) => {
  const parsed = newUser.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Use a valid username, a password of 12–128 characters, and at least one permission.' });
    return;
  }
  try { res.status(201).json({ user: users.add(parsed.data) }); }
  catch (error) { res.status(409).json({ error: (error as Error).message }); }
});
app.patch('/api/users/:id', requirePermission('admin'), accountJson, (req, res) => {
  const parsed = updateUser.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select at least one permission and enter a password of 12–128 characters if resetting it.' });
    return;
  }
  try {
    const user = users.update(String(req.params.id), parsed.data, res.locals.auth.user);
    disconnectRevoked();
    res.json({ user });
  } catch (error) { res.status(409).json({ error: (error as Error).message }); }
});

app.post('/api/action', express.json({ limit: '8mb' }), currentProduction, (req, res) => {
  const result = actionSchema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({ error: 'Invalid command. Check the required fields and length limits.' });
    return;
  }
  const permission = ['saveDeck', 'savePlaylist'].includes(result.data.type) ? 'edit' : 'run';
  const auth = users.session(req.headers.cookie);
  if (!auth) { res.status(401).json({ error: 'Sign in to continue.' }); return; }
  if (!auth.user.permissions.includes(permission)) {
    res.status(403).json({ error: `This action requires the ${permission} permission.` });
    return;
  }
  const action = result.data;
  if (action.type === 'routeVideo' && action.sourceId && !video.inputs().some(input => input.id === action.sourceId)) {
    res.status(409).json({ error: 'That video input is offline.' });
    return;
  }
  let next: State;
  try { next = transition(state, result.data); }
  catch (error) {
    res.status(409).json({ error: (error as Error).message });
    return;
  }
  commit(next);
  res.json({ revision: state.revision });
});

app.post('/api/media', requirePermission('edit'), express.raw({ type: () => true, limit: maxMediaBytes }), currentProduction, (req, res) => {
  const mime = req.get('content-type') ?? '';
  if (!Buffer.isBuffer(req.body) || !validMediaBytes(mime, req.body)) {
    res.status(415).json({ error: 'Upload a valid JPEG, PNG, GIF, WebP, MP4 or WebM file.' });
    return;
  }
  const asset: Asset = {
    id: randomUUID(), mime: mime as Asset['mime'], size: req.body.length,
    name: String(req.query.name ?? 'Untitled media').trim().slice(0, 120) || 'Untitled media'
  };
  const next = { ...state, revision: state.revision + 1, assets: [...state.assets, asset] };
  db.exec('BEGIN');
  try {
    db.prepare('INSERT INTO media VALUES (?, ?, ?)').run(asset.id, asset.mime, req.body);
    save.run(JSON.stringify(next));
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  state = next;
  broadcast();
  res.status(201).json(asset);
});

app.post('/api/media/link', requirePermission('edit'), accountJson, currentProduction, (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const source = typeof req.body?.url === 'string' ? parseVideoUrl(req.body.url.trim()) : null;
  if (!name || name.length > 120 || !source) {
    res.status(400).json({ error: 'Enter a name and a YouTube, Vimeo, or direct HTTPS MP4 or WebM link.' });
    return;
  }
  const asset: Asset = { ...source, id: randomUUID(), name, size: 0 };
  commit({ ...state, revision: state.revision + 1, assets: [...state.assets, asset] });
  res.status(201).json(asset);
});

app.get('/api/production', requirePermission('edit'), (_req, res) => {
  const directory = mkdtempSync(resolve(tmpdir(), 'koapresents-export-'));
  const filename = resolve(directory, 'production.koaprod');
  const cleanup = () => rmSync(directory, { recursive: true, force: true });
  try {
    writeProduction(db, state, filename);
    if (statSync(filename).size > maxProductionBytes) {
      cleanup();
      res.status(413).json({ error: 'The production file exceeds the 1 GiB limit.' });
      return;
    }
    res.download(filename, 'koapresents-production.koaprod', error => {
      cleanup();
      if (error && !res.headersSent) res.status(500).json({ error: 'The production download could not finish.' });
    });
  } catch (error) {
    cleanup();
    res.status(409).json({ error: (error as Error).message });
  }
});

let restoring = false;
app.post('/api/production', requirePermission('edit'), requirePermission('run'), currentProduction, async (req, res) => {
  const revision = req.get('x-production-revision');
  const changed = () => revision !== String(state.revision);
  if (changed() || restoring) {
    res.status(409).json({ error: 'The production changed or a restore is running. Review it and try again.' });
    return;
  }
  if (Number(req.get('content-length')) > maxProductionBytes) {
    res.status(413).json({ error: 'The production file exceeds the 1 GiB limit.' });
    return;
  }
  const directory = mkdtempSync(resolve(tmpdir(), 'koapresents-restore-'));
  const filename = resolve(directory, 'production.koaprod');
  restoring = true;
  try {
    const file = await open(filename, 'wx', 0o600);
    let bytes = 0;
    try {
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        bytes += chunk.length;
        if (bytes > maxProductionBytes) {
          res.status(413).json({ error: 'The production file exceeds the 1 GiB limit.' });
          return;
        }
        await file.writeFile(chunk);
      }
    } finally { await file.close(); }
    const permissions = users.session(req.headers.cookie)?.user.permissions;
    if (!permissions?.includes('edit') || !permissions.includes('run')) {
      res.status(403).json({ error: 'Restoring requires Edit and Run permissions.' });
    } else if (changed()) {
      res.status(409).json({ error: 'The production changed during upload. Review it before restoring.' });
    } else {
      state = restoreProduction(db, filename, state);
      video.refresh();
      broadcast();
      res.json({ revision: state.revision });
    }
  } catch (error) {
    const message = (error as Error).message;
    if (!res.headersSent) res.status(422).json({ error: /SQLITE|database/i.test(message) ? 'The production file is unreadable or damaged.' : message });
  } finally {
    restoring = false;
    rmSync(directory, { recursive: true, force: true });
  }
});

let importingFont = false;
app.post('/api/fonts', requirePermission('edit'), accountJson, currentProduction, async (req, res) => {
  const parsed = familySchema.safeParse(req.body?.family);
  if (!parsed.success) { res.status(400).json({ error: 'Enter a Google Fonts family name.' }); return; }
  const family = parsed.data.replace(/ +/g, ' ');
  const found = state.fontLibrary.find(font => font.family.toLowerCase() === family.toLowerCase());
  if (found) { res.json(found); return; }
  if (importingFont || state.fontLibrary.length >= 50) {
    res.status(409).json({ error: importingFont ? 'Another font is being imported. Try again when it finishes.' : 'The library has reached its 50 imported family limit.' });
    return;
  }
  importingFont = true;
  const productionId = state.productionId;
  try {
    const faces = await downloadGoogleFont(family);
    if (productionId !== state.productionId) {
      res.status(409).json({ error: 'The production changed. Import the font again in the restored production.' });
      return;
    }
    const font = { id: randomUUID(), family };
    const next = { ...state, fontLibrary: [...state.fontLibrary, font], revision: state.revision + 1 };
    const insert = db.prepare('INSERT INTO font_faces VALUES (?, ?, ?, ?, ?, ?)');
    db.exec('BEGIN');
    try {
      faces.forEach((face, index) => insert.run(font.id, index, face.style, face.weight, face.unicode, face.bytes));
      save.run(JSON.stringify(next));
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    state = next;
    broadcast();
    res.status(201).json(font);
  } catch (error) {
    const message = error instanceof Error && /^(Google Fonts|The selected|This family|A Google Fonts)/.test(error.message)
      ? error.message : 'The font import could not finish. Check the server’s internet connection and try again.';
    res.status(422).json({ error: message });
  } finally { importingFont = false; }
});

app.get('/fonts/:id/css', (req, res) => {
  const font = state.fontLibrary.find(font => font.id === req.params.id);
  if (!font) { res.sendStatus(404); return; }
  const faces = db.prepare('SELECT position, style, weight, unicode_range FROM font_faces WHERE font_id = ? ORDER BY position').all(font.id);
  const css = faces.map(face => `@font-face { font-family: "${fontAlias(font.id)}"; font-style: ${face.style}; font-weight: ${face.weight}; font-display: swap; src: url("/fonts/${font.id}/file/${face.position}") format("woff2"); ${face.unicode_range ? `unicode-range: ${face.unicode_range};` : ''} }`).join('\n');
  res.set('Cache-Control', 'public, max-age=31536000, immutable').type('text/css').send(css);
});
app.get('/fonts/:id/file/:position', (req, res) => {
  const position = Number(req.params.position);
  if (!Number.isInteger(position) || position < 0 || position >= 64) { res.sendStatus(404); return; }
  const row = db.prepare('SELECT bytes FROM font_faces WHERE font_id = ? AND position = ?').get(req.params.id, position);
  if (!row) { res.sendStatus(404); return; }
  res.set('Cache-Control', 'public, max-age=31536000, immutable').type('font/woff2').send(Buffer.from(row.bytes as Uint8Array));
});

app.get('/media/:id', (req, res) => {
  const rights = users.session(req.headers.cookie)?.user.permissions;
  if (req.params.id !== state.live.media && req.params.id !== state.live.background && !slideAssets(state.live.slides).includes(req.params.id) &&
    !slideAssets(currentSlideTransition(state.live, Date.now())?.outgoing ?? null).includes(req.params.id) &&
    !rights?.some(right => right === 'edit' || right === 'run')) { res.sendStatus(404); return; }
  const row = db.prepare('SELECT mime, bytes FROM media WHERE id = ?').get(req.params.id);
  if (!row) { res.sendStatus(404); return; }
  res.set('Cache-Control', 'private, no-store');
  res.type(String(row.mime));
  const bytes = Buffer.from(row.bytes as Uint8Array);
  const range = req.range(bytes.length, { combine: true });
  res.set('Accept-Ranges', 'bytes');
  if (range === -1) {
    res.set('Content-Range', `bytes */${bytes.length}`).sendStatus(416);
  } else if (Array.isArray(range) && range.length === 1 && range.type === 'bytes') {
    const [{ start, end }] = range;
    res.set('Content-Range', `bytes ${start}-${end}/${bytes.length}`).status(206).send(bytes.subarray(start, end + 1));
  } else res.send(bytes);
});

app.get('/sanctuary', (_req, res) => res.redirect(308, '/local'));
const dist = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
app.use(express.static(dist));
app.get(['/operator', '/audience', '/stage', '/users', '/library', '/demo', '/production', '/local', '/remote', '/inputs'], (_req, res) => res.sendFile(resolve(dist, 'index.html')));
const errorHandler: express.ErrorRequestHandler = (error, _req, res, _next) => {
  if (error.status === 413) res.status(413).json({ error: 'The upload or command exceeds the size limit.' });
  else if (error.status === 400) res.status(400).json({ error: 'Malformed request.' });
  else {
    console.error(error);
    res.status(500).json({ error: 'The server could not save the change.' });
  }
};
app.use(errorHandler);

server.on('upgrade', (req, socket, head) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname.replace(/^(\/(?:rtc|ws)\/)sanctuary$/, '$1local');
  if (!sameOrigin(req.headers.origin, req.headers.host)) { socket.destroy(); return; }
  const endpoint = path.match(/^\/rtc\/(input|local|remote)$/)?.[1] as 'input' | Program | undefined;
  if (endpoint) {
    const authorize = () => canRun(req.headers.cookie);
    if (!authorize()) {
      socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      return;
    }
    rtc.handleUpgrade(req, socket, head, client => video.connect(client, endpoint, authorize));
    return;
  }
  const role = path.match(/^\/ws\/(operator|audience|stage|local|remote)$/)?.[1] as Role | undefined;
  if (!role) { socket.destroy(); return; }
  if (!canView(req.headers.cookie, role)) {
    socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    return;
  }
  ws.handleUpgrade(req, socket, head, client => {
    const connection = { role, alive: true, cookie: req.headers.cookie };
    clients.set(client, connection);
    client.on('pong', () => { connection.alive = true; });
    client.on('error', () => client.terminate());
    client.on('close', () => clients.delete(client));
    client.send(JSON.stringify(snapshot(role)));
  });
});
const heartbeat = setInterval(() => {
  disconnectRevoked();
  video.heartbeat();
  for (const [socket, connection] of clients) {
    if (!connection.alive) socket.terminate();
    else {
      connection.alive = false;
      socket.ping();
    }
  }
}, 15000);
heartbeat.unref();

const port = Number(process.env.PORT ?? 4173);
const host = process.env.HOST ?? '127.0.0.1';
server.listen(port, host, () => {
  const address = server.address();
  console.log(`KoaPresents listening on http://${host}:${typeof address === 'object' ? address?.port : port}`);
});

function stop() {
  clearInterval(heartbeat);
  video.stop();
  for (const socket of clients.keys()) socket.terminate();
  server.close(() => db.close());
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
