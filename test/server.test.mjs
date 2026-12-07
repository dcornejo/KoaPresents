/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { WebSocket } from 'ws';

const onePixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jE1cAAAAASUVORK5CYII=', 'base64');

async function start(directory) {
  const child = spawn(process.execPath, ['build/server.js'], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0', DATA_DIR: directory }
  });
  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk; });
  const url = await new Promise((resolve, reject) => {
    let stdout = '';
    child.stdout.on('data', chunk => {
      stdout += chunk;
      const match = stdout.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) resolve(match[0]);
    });
    child.once('error', reject);
    child.once('exit', () => reject(new Error(stderr || 'Server exited during startup.')));
  });
  let cookie;
  const login = async (username, password) => {
    const response = await fetch(url + '/api/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password })
    });
    return { response, cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  cookie = (await login('test-admin', 'fixture-admin-password')).cookie;
  assert.ok(cookie);
  const sockets = [];
  return {
    url, cookie, login,
    post: (action, headers = {}) => fetch(url + '/api/action', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, ...headers }, body: JSON.stringify(action)
    }),
    connect(role, session = role === 'audience' ? undefined : cookie) {
      const socket = new WebSocket(url.replace('http:', 'ws:') + '/ws/' + role, { headers: session ? { Cookie: session } : {} });
      sockets.push(socket);
      let current;
      const waiters = new Set();
      socket.on('message', message => {
        current = JSON.parse(message);
        for (const notify of waiters) notify();
      });
      return {
        socket,
        until(predicate = () => true) {
          return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
              waiters.delete(check);
              reject(new Error(`Timed out waiting for ${role} snapshot.`));
            }, 3000);
            function check() {
              if (current && predicate(current)) {
                clearTimeout(timer);
                waiters.delete(check);
                resolve(current);
              }
            }
            waiters.add(check);
            check();
          });
        }
      };
    },
    async stop() {
      for (const socket of sockets) socket.close();
      const ended = once(child, 'exit');
      child.kill('SIGTERM');
      await ended;
    }
  };
}

test('authoritative show, output isolation, media ranges, and restart persistence', { timeout: 20000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'koapresents-'));
  execFileSync(process.execPath, ['build/create-admin.js', 'test-admin'], {
    env: { ...process.env, DATA_DIR: directory, KOAPRESENTS_ADMIN_PASSWORD: 'fixture-admin-password' }
  });
  let server = await start(directory);
  async function apply(action, ...clients) {
    const response = await server.post(action);
    assert.equal(response.status, 200, await response.clone().text());
    const { revision } = await response.json();
    return Promise.all(clients.map(client => client.until(state => state.revision >= revision)));
  }
  try {
    const operator = server.connect('operator');
    const audience = server.connect('audience');
    const stage = server.connect('stage');
    const [{ decks, playlists }] = await Promise.all([operator.until(), audience.until(), stage.until()]);
    const [deck, secondDeck] = decks;
    const slide = deck.slides.at(-1);
    const member = (path, options = {}, cookie = server.cookie) => fetch(server.url + path, {
      ...options, headers: { 'Content-Type': 'application/json', Cookie: cookie }
    });
    const write = (method, value) => ({ method, body: JSON.stringify(value) });
    const anon = await member('/api/action', write('POST', { type: 'blackout', enabled: true }), '');
    assert.equal(anon.status, 401);
    const deniedStage = new WebSocket(server.url.replace('http:', 'ws:') + '/ws/stage');
    const [handshakeError] = await once(deniedStage, 'error');
    assert.match(handshakeError.message, /401/);
    const [admin] = (await (await member('/api/users')).json()).users;
    assert.equal((await member('/api/users/' + admin.id, write('PATCH', { permissions: ['edit'], active: true }))).status, 409);
    const editor = await member('/api/users', write('POST', {
      username: 'editor', password: 'fixture-editor-password', permissions: ['edit']
    }));
    assert.equal(editor.status, 201);
    const { user: editorUser } = await editor.json();
    const editLogin = await server.login('editor', 'fixture-editor-password');
    const editClient = server.connect('operator', editLogin.cookie);
    await editClient.until();
    assert.equal((await member('/api/users', {}, editLogin.cookie)).status, 403);
    assert.equal((await server.post({ type: 'blackout', enabled: true }, { Cookie: editLogin.cookie })).status, 403);
    assert.equal((await server.post({ type: 'saveDeck', deck }, { Cookie: editLogin.cookie })).status, 200);

    await member('/api/users', write('POST', {
      username: 'runner', password: 'fixture-runner-password', permissions: ['run']
    }));
    const runLogin = await server.login('runner', 'fixture-runner-password');
    assert.equal((await server.post({ type: 'saveDeck', deck }, { Cookie: runLogin.cookie })).status, 403);
    assert.equal((await server.post({ type: 'blackout', enabled: false }, { Cookie: runLogin.cookie })).status, 200);

    const editorClosed = once(editClient.socket, 'close');
    assert.equal((await member('/api/users/' + editorUser.id, write('PATCH', { permissions: ['edit'], active: false }))).status, 200);
    assert.equal((await editorClosed)[0], 4001);
    assert.equal((await server.post({ type: 'saveDeck', deck }, { Cookie: editLogin.cookie })).status, 401);
    assert.equal((await server.login('editor', 'fixture-editor-password')).response.status, 401);

    assert.equal((await server.post({ type: 'take', deckId: deck.id })).status, 400);
    assert.equal((await server.post({ type: 'blackout', enabled: true }, { Origin: 'https://unrelated.example' })).status, 403);
    assert.equal((await server.post({ type: 'savePlaylist', playlist: { ...playlists[0], decks: [deck.id, deck.id] } })).status, 409);

    const [, output, confidence] = await apply({
      type: 'take', deckId: deck.id, slideId: slide.id, playlistId: playlists[0].id
    }, operator, audience, stage);
    assert.equal(output.live.slides.name, slide.name);
    assert.equal(output.live.slides.notes, '');
    assert.equal(output.live.slideTransition, undefined);
    assert.equal(output.decks, undefined);
    assert.equal(output.inputs, undefined);
    assert.equal(output.live.videoRoutes, undefined);
    const oldLink = await fetch(server.url + '/sanctuary', { redirect: 'manual' });
    assert.equal(oldLink.status, 308);
    assert.equal(oldLink.headers.get('location'), '/local');
    const deniedInput = new WebSocket(server.url.replace('http:', 'ws:') + '/rtc/input');
    const [inputError] = await once(deniedInput, 'error');
    assert.match(inputError.message, /401/);
    assert.equal((await server.post({ type: 'routeVideo', program: 'remote', sourceId: crypto.randomUUID() })).status, 409);
    await apply({ type: 'programStyle', program: 'remote', style: { slides: 'text', background: false, media: false, message: true } });
    assert.equal(confidence.live.slides.notes, slide.notes);
    assert.equal(confidence.next.id, secondDeck.slides[0].id);

    const [stepped] = await apply({ type: 'step', direction: 1 }, audience);
    assert.equal(stepped.live.slides.id, secondDeck.slides[0].id);
    assert.equal(stepped.live.slideTransition.effect, 'fade');
    assert.equal(stepped.live.slideTransition.durationMs, 300);
    assert.equal(stepped.live.slideTransition.outgoing.id, slide.id);
    assert.equal(stepped.live.slideTransition.outgoing.notes, '');
    const [back] = await apply({ type: 'step', direction: -1 }, audience);
    assert.equal(back.live.slides.id, slide.id);
    const [edited] = await apply({ type: 'saveDeck', deck: {
      ...deck, slides: deck.slides.map(item => item.id === slide.id ? { ...item, name: 'Edited while on air' } : item)
    } }, operator);
    assert.equal(edited.live.slides.name, slide.name);

    const invalid = await fetch(server.url + '/api/media', { method: 'POST', headers: { 'Content-Type': 'image/png', Cookie: server.cookie }, body: 'invalid' });
    assert.equal(invalid.status, 415);
    const upload = await fetch(server.url + '/api/media?name=Test.png', { method: 'POST', headers: { 'Content-Type': 'image/png', Cookie: server.cookie }, body: onePixel });
    assert.equal(upload.status, 201);
    const asset = await upload.json();
    assert.equal((await fetch(server.url + '/media/' + asset.id)).status, 404);
    const range = await fetch(server.url + '/media/' + asset.id, { headers: { Range: 'bytes=0-7', Cookie: server.cookie } });
    assert.equal(range.status, 206);
    assert.deepEqual(Buffer.from(await range.arrayBuffer()), onePixel.subarray(0, 8));

    const geometry = { id: crypto.randomUUID(), label: 'Logo', x: 20, y: 10, width: 30, height: 40, opacity: 85, visible: true };
    const logo = { ...geometry, kind: 'image', assetId: asset.id, fit: 'contain', alt: 'Logo' };
    const styledSlide = {
      ...edited.decks[0].slides.at(-1),
      transition: { effect: 'push-right', durationMs: 1200 },
      layers: [
        { ...geometry, id: crypto.randomUUID(), kind: 'fill', fill: { kind: 'gradient', from: '#201234', to: '#503988', angle: 120 } },
        logo,
        { ...geometry, id: crypto.randomUUID(), kind: 'text', text: 'Visible', format: { font: 'serif', bold: true } },
        { ...geometry, id: crypto.randomUUID(), visible: false, kind: 'text', text: 'Draft', format: {} }
      ]
    };
    const styledDeck = { ...deck, slides: [...deck.slides.slice(0, -1), styledSlide] };
    assert.equal((await server.post({
      type: 'saveDeck', deck: { ...deck, slides: [{ ...styledSlide, layers: [{ ...logo, kind: 'video', loop: true }] }] }
    })).status, 409);
    const [onAirBeforeTake] = await apply({ type: 'saveDeck', deck: styledDeck }, audience);
    assert.deepEqual(onAirBeforeTake.live.slides.layers, slide.layers);
    const [styled] = await apply({ type: 'take', deckId: deck.id, slideId: slide.id, playlistId: playlists[0].id }, audience);
    assert.equal(styled.live.slides.layers.length, 3);
    assert.equal(styled.live.slides.layers[2].format.font, 'serif');
    assert.equal(styled.live.slides.layers[0].fill.angle, 120);
    assert.ok(styled.live.slideStartedAt);
    assert.equal(styled.live.slideTransition.effect, 'push-right');
    const joining = await server.connect('audience').until();
    assert.equal(joining.live.slideTransition.sequence, styled.live.slideTransition.sequence);
    assert.ok(joining.serverTime >= styled.live.slideTransition.startedAt);
    assert.equal((await stage.until(state => state.revision === styled.revision)).live.slideTransition, undefined);
    assert.equal((await fetch(server.url + '/media/' + asset.id)).status, 200);

    await apply({ type: 'media', layer: 'background', mediaId: asset.id });
    await apply({ type: 'media', layer: 'media', mediaId: asset.id });
    await apply({ type: 'message', text: 'Stand by' });
    const [cleared] = await apply({ type: 'clear', layer: 'media' }, audience);
    assert.equal(cleared.live.media, null);
    assert.equal(cleared.live.background, asset.id);
    assert.equal(cleared.live.message, 'Stand by');
    const [black, stageOn] = await apply({ type: 'blackout', enabled: true }, audience, stage);
    assert.equal(black.live.blackout, true);
    assert.equal(black.live.slideTransition, undefined);
    assert.equal(stageOn.live.slides.notes, slide.notes);
    await apply({ type: 'settings', stageClock: false });
    await apply({ type: 'savePlaylist', playlist: { ...playlists[0], decks: [secondDeck.id, deck.id] } });

    await server.stop();
    server = await start(directory);
    const restored = await server.connect('operator').until();
    const late = await server.connect('audience').until();
    assert.equal(late.live.blackout, true);
    assert.equal(late.live.background, asset.id);
    assert.equal(restored.assets[0].name, 'Test.png');
    assert.equal(restored.decks[0].slides.at(-1).name, 'Edited while on air');
    assert.equal(restored.decks[0].slides.at(-1).layers.length, 4);
    assert.equal(restored.decks[0].slides.at(-1).transition.durationMs, 1200);
    assert.equal(restored.live.slides.layers[2].format.font, 'serif');
    assert.equal(restored.playlists[0].decks[0], secondDeck.id);
    assert.equal(restored.settings.stageClock, false);
    const link = async (name, url) => member('/api/media/link', write('POST', { name, url }));
    assert.equal((await link('Rejected', 'http://example.com/video.mp4')).status, 400);
    const linked = await link('Remote webm', 'https://example.com/clip.webm');
    assert.equal(linked.status, 201);
    const linkedAsset = await linked.json();
    assert.equal(linkedAsset.source.kind, 'url');
    const youtube = await (await link('Provider video', 'https://youtu.be/M7lc1UVf-VE')).json();
    assert.deepEqual(youtube.source, { kind: 'youtube', videoId: 'M7lc1UVf-VE' });
    const vimeo = await (await link('Vimeo video', 'https://player.vimeo.com/video/76979871?h=abc123')).json();
    assert.deepEqual(vimeo.source, { kind: 'vimeo', videoId: '76979871', hash: 'abc123' });

    const restoredOperator = server.connect('operator');
    const before = await restoredOperator.until();
    await apply({ type: 'blackout', enabled: false }, restoredOperator);
    await apply({ type: 'media', layer: 'media', mediaId: linkedAsset.id }, restoredOperator);
    const exportResult = await member('/api/production');
    assert.equal(exportResult.status, 200);
    assert.match(exportResult.headers.get('content-disposition'), /koapresents-production\.koaprod/);
    const packageBytes = Buffer.from(await exportResult.arrayBuffer());
    const archivePath = join(directory, 'inspect.koaprod');
    await writeFile(archivePath, packageBytes);
    const archive = new DatabaseSync(archivePath);
    assert.equal(archive.prepare("SELECT count(*) AS total FROM sqlite_schema WHERE name IN ('users', 'sessions')").get().total, 0);
    const manifest = JSON.parse(archive.prepare('SELECT json FROM manifest').get().json);
    manifest.settings.programs.sanctuary = { slides: 'hidden', media: false, background: false, message: true };
    archive.prepare('UPDATE manifest SET json = ?').run(JSON.stringify(manifest));
    const oldPacket = await readFile(archivePath);
    archive.prepare('DELETE FROM media WHERE id = ?').run(asset.id);
    archive.close();

    const [changed] = await apply({ type: 'saveDeck', deck: { ...before.decks[0], name: 'Changed after export' } }, restoredOperator);
    const restore = (body, revision, cookie = server.cookie) => fetch(server.url + '/api/production', {
      method: 'POST', headers: { Cookie: cookie, 'X-Production-Revision': String(revision), 'Content-Type': 'application/octet-stream' }, body
    });
    const runner = await server.login('runner', 'fixture-runner-password');
    assert.equal((await restore(packageBytes, changed.revision, runner.cookie)).status, 403);
    assert.equal((await restore(packageBytes, changed.revision - 1)).status, 409);
    assert.equal((await restore(await readFile(archivePath), changed.revision)).status, 422);
    assert.equal((await restoredOperator.until()).decks[0].name, 'Changed after export');
    assert.equal((await fetch(server.url + '/media/' + asset.id)).status, 200);

    const good = await restore(oldPacket, changed.revision);
    assert.equal(good.status, 200, await good.clone().text());
    const revision = (await good.json()).revision;
    const roundTrip = await restoredOperator.until(snapshot => snapshot.revision === revision);
    assert.equal(roundTrip.decks[0].name, before.decks[0].name);
    assert.equal(roundTrip.live.slides, null);
    assert.equal(roundTrip.live.media, null);
    assert.equal(roundTrip.settings.stageClock, false);
    assert.equal(roundTrip.settings.programs.remote.slides, 'text');
    assert.equal(roundTrip.settings.programs.local.slides, 'hidden');
    assert.equal(roundTrip.settings.programs.sanctuary, undefined);
    assert.equal(roundTrip.live.videoRoutes, undefined);
    assert.equal(roundTrip.assets.find(item => item.id === linkedAsset.id).source.url, 'https://example.com/clip.webm');
    assert.equal((await member('/api/users')).status, 200);
    assert.equal((await server.post({ type: 'message', text: 'Stale' }, { 'X-Production-Id': before.productionId })).status, 409);
    await apply({ type: 'media', layer: 'background', mediaId: asset.id });
    const persistedMedia = await fetch(server.url + '/media/' + asset.id);
    assert.deepEqual(Buffer.from(await persistedMedia.arrayBuffer()), onePixel);
    for (const path of ['/operator', '/audience', '/stage', '/library', '/production']) {
      assert.match(await (await fetch(server.url + path)).text(), /<title>KoaPresents/);
    }
  } finally {
    await server.stop();
    await rm(directory, { recursive: true, force: true });
  }
});

test('migrates earlier slides and preserves the on-air snapshot independently', { timeout: 12000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'koapresents-legacy-'));
  let server;
  try {
    execFileSync(process.execPath, ['build/create-admin.js', 'test-admin'], {
      env: { ...process.env, DATA_DIR: directory, KOAPRESENTS_ADMIN_PASSWORD: 'fixture-admin-password' }
    });
    const db = new DatabaseSync(join(directory, 'livepresenter.sqlite'));
    const previous = { id: crypto.randomUUID(), title: 'Legacy heading', body: 'Legacy paragraph', notes: 'Keep these notes',
      theme: 'dusk', align: 'center', titleFormat: { italic: true },
      background: { kind: 'gradient', from: '#112233', to: '#223344', angle: 92 } };
    db.exec('CREATE TABLE show_state (id INTEGER PRIMARY KEY, json TEXT NOT NULL)');
    db.prepare('INSERT INTO show_state VALUES (1, ?)').run(JSON.stringify({
      revision: 7, decks: [{ id: crypto.randomUUID(), name: 'Legacy', slides: [previous] }], playlists: [], assets: [],
      live: { cue: null, slides: { ...previous, title: 'Already on air' }, background: null, media: null, mediaStartedAt: 0, message: '', blackout: false },
      settings: { stageClock: true, programs: {
        sanctuary: { slides: 'hidden', media: false, background: false, message: true }
      } }
    }));
    db.close();
    server = await start(directory);
    const state = await server.connect('operator').until();
    const slide = state.decks[0].slides[0];
    assert.equal(slide.id, previous.id);
    assert.deepEqual(slide.layers.map(layer => layer.kind), ['fill', 'text', 'text']);
    assert.equal(slide.layers[0].fill.angle, 92);
    assert.equal(slide.layers[1].format.italic, true);
    assert.equal(slide.layers[2].text, previous.body);
    assert.equal(slide.notes, previous.notes);
    assert.equal(state.live.slides.layers[1].text, 'Already on air');
    assert.deepEqual(state.fontLibrary, []);
    assert.equal(state.settings.programs.local.slides, 'hidden');
    assert.equal(state.settings.programs.sanctuary, undefined);
  } finally {
    if (server) await server.stop();
    await rm(directory, { recursive: true, force: true });
  }
});

test('imports and serves an actual Google Fonts family', { skip: !process.env.TEST_GOOGLE_FONTS, timeout: 35000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'koapresents-google-fonts-'));
  let server;
  try {
    execFileSync(process.execPath, ['build/create-admin.js', 'test-admin'], {
      env: { ...process.env, DATA_DIR: directory, KOAPRESENTS_ADMIN_PASSWORD: 'fixture-admin-password' }
    });
    server = await start(directory);
    const response = await fetch(server.url + '/api/fonts', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: server.cookie }, body: JSON.stringify({ family: 'Oswald' })
    });
    assert.equal(response.status, 201, await response.clone().text());
    const { id } = await response.json();
    const css = await (await fetch(server.url + '/fonts/' + id + '/css')).text();
    assert.match(css, /@font-face/);
    assert.match(css, /unicode-range: U\+/i);
    const font = Buffer.from(await (await fetch(server.url + '/fonts/' + id + '/file/0')).arrayBuffer());
    assert.equal(font.toString('ascii', 0, 4), 'wOF2');
    const operator = server.connect('operator');
    const snapshot = await operator.until();
    const deck = snapshot.decks[0];
    const slides = deck.slides.map((slide, index) => index ? slide : { ...slide, layers: slide.layers.map(layer =>
      layer.kind === 'text' ? { ...layer, format: { ...layer.format, font: id } } : layer) });
    const saveDeck = await server.post({ type: 'saveDeck', deck: { ...deck, slides } });
    assert.equal(saveDeck.status, 200);
    const exported = await fetch(server.url + '/api/production', { headers: { Cookie: server.cookie } });
    assert.equal(exported.status, 200);
    const packet = await exported.arrayBuffer();
    const [{ revision: currentRevision }] = await Promise.all([operator.until(state => state.revision > snapshot.revision)]);
    const restored = await fetch(server.url + '/api/production', {
      method: 'POST', headers: { Cookie: server.cookie, 'Content-Type': 'application/octet-stream', 'X-Production-Revision': String(currentRevision) }, body: packet
    });
    assert.equal(restored.status, 200, await restored.clone().text());
    const restoredState = await operator.until(state => state.revision > currentRevision);
    assert.equal(restoredState.decks[0].slides[0].layers.find(layer => layer.kind === 'text').format.font, id);
    const restoredBytes = Buffer.from(await (await fetch(server.url + '/fonts/' + id + '/file/0')).arrayBuffer());
    assert.deepEqual(restoredBytes, font);
    await server.stop();
    server = await start(directory);
    assert.equal((await server.connect('operator').until()).fontLibrary[0].id, id);
    assert.equal((await fetch(server.url + '/fonts/' + id + '/file/0')).status, 200);
  } finally {
    if (server) await server.stop();
    await rm(directory, { recursive: true, force: true });
  }
});
