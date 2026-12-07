/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jE1cAAAAASUVORK5CYII=', 'base64');

test('operator runs a show across independent browser contexts', async ({ page, browser }) => {
  const audienceContext = await browser.newContext();
  const stageContext = await browser.newContext();
  const audience = await audienceContext.newPage();
  const stage = await stageContext.newPage();
  const errors: string[] = [];
  for (const tab of [page, audience, stage]) tab.on('pageerror', error => errors.push(error.message));
  try {
    const admin = { username: 'test-admin', password: 'fixture-admin-password' };
    await expect.poll(async () => (await stageContext.request.post('/api/login', { data: admin })).status()).toBe(200);
    await Promise.all([page.goto('/operator'), audience.goto('/audience'), stage.goto('/stage')]);
    await page.getByLabel('Username').fill(admin.username);
    await page.getByLabel('Password', { exact: true }).fill(admin.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Opening Sequence' })).toBeVisible();
    await expect(audience.locator('.audience-frame')).toBeVisible();

    await page.getByRole('button', { name: 'Take Welcome to the show live' }).click();
    await expect(audience.getByText('Welcome to the show')).toBeVisible();
    await expect(stage.getByText('Welcome everyone and introduce the session.')).toBeVisible();
    await expect(stage.getByText('Today’s agenda')).toBeVisible();
    await page.getByRole('button', { name: 'Stage', exact: true }).click();
    await expect(page.getByText('Welcome everyone and introduce the session.')).toBeVisible();
    await page.getByRole('button', { name: 'Audience', exact: true }).click();

    await page.getByRole('button', { name: 'Edit Welcome to the show' }).click();
    await page.getByLabel('Slide name').fill('Welcome to our event');
    await page.getByRole('button', { name: 'Text 1', exact: false }).first().click();
    await page.getByLabel('Layer text').fill('Welcome to our event');
    await page.getByRole('button', { name: 'Save slide' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(audience.getByText('Welcome to the show')).toBeVisible();
    await page.getByRole('button', { name: 'Take Welcome to our event live' }).click();
    await expect(audience.getByText('Welcome to our event')).toBeVisible();
    await page.getByRole('button', { name: 'Edit Today’s agenda' }).click();
    const transitionEditor = page.getByRole('dialog');
    await transitionEditor.getByRole('combobox', { name: 'Effect' }).selectOption('push-left');
    await transitionEditor.getByLabel('Duration (ms)', { exact: true }).fill('1200');
    await transitionEditor.getByRole('button', { name: 'Save slide' }).click();

    const reduced = await audienceContext.newPage();
    await reduced.emulateMedia({ reducedMotion: 'reduce' });
    await reduced.goto('/audience');
    await expect(reduced.getByText('Welcome to our event')).toBeVisible();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(audience.locator('.slide-transition')).toHaveAttribute('data-effect', 'push-left');
    await expect(audience.locator('.cue-incoming')).toHaveCSS('animation-duration', '1.2s');
    await expect(audience.locator('.cue-outgoing')).toContainText('Welcome to our event');
    await expect(reduced.locator('.cue-incoming')).toHaveCSS('animation-name', 'none');
    await expect(reduced.locator('.cue-outgoing')).toBeHidden();
    await expect(stage.getByText('Today’s agenda')).toBeVisible();
    await expect(audience.locator('.cue-outgoing')).toHaveCount(0);
    await expect(audience.getByText('Today’s agenda')).toBeVisible();
    await reduced.close();

    await page.locator('input[type=file]').setInputFiles({ name: 'background.png', mimeType: 'image/png', buffer: image });
    const card = page.locator('.media-card').filter({ hasText: 'background.png' });
    await card.getByRole('button', { name: 'Background' }).click();
    await expect(audience.locator('img.layer-media')).toBeVisible();
    await expect.poll(() => audience.locator('img.layer-media').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
    await page.getByRole('textbox', { name: 'Audience message' }).fill('Intermission');
    await page.getByRole('button', { name: 'Send audience message' }).click();
    await expect(audience.getByText('Intermission')).toBeVisible();
    await page.getByRole('button', { name: 'Blackout', exact: true }).click();
    await expect(audience.locator('.blackout-layer')).toBeVisible();
    await expect(stage.getByText('Today’s agenda')).toBeVisible();
    await audience.reload();
    await expect(audience.locator('.blackout-layer')).toBeVisible();
    await page.getByRole('button', { name: 'Restore audience output' }).click();
    await page.getByRole('button', { name: 'Clear slides' }).click();
    await expect(audience.getByText('Today’s agenda')).toHaveCount(0);
    await expect(audience.getByText('Intermission')).toBeVisible();
    await expect(audience.locator('img.layer-media')).toBeVisible();
    await page.getByRole('button', { name: 'Clear message' }).click();
    await expect(audience.getByText('Intermission')).toHaveCount(0);

    const video = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const context = canvas.getContext('2d')!;
      const stream = canvas.captureStream(15);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
      const chunks: Blob[] = [];
      recorder.ondataavailable = event => chunks.push(event.data);
      const finished = new Promise<void>(resolve => { recorder.onstop = () => resolve(); });
      recorder.start();
      const timer = setInterval(() => {
        context.fillStyle = '#604c99';
        context.fillRect(0, 0, 64, 64);
      }, 40);
      await new Promise(resolve => setTimeout(resolve, 400));
      recorder.stop();
      clearInterval(timer);
      await finished;
      stream.getTracks().forEach(track => track.stop());
      return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
    });
    await page.locator('input[type=file]').setInputFiles({
      name: 'test-loop.webm', mimeType: 'video/webm', buffer: Buffer.from(video)
    });
    await page.locator('.media-card').filter({ hasText: 'test-loop.webm' }).getByRole('button', { name: 'Take live' }).click();
    const playback = audience.locator('video');
    await expect.poll(() => playback.evaluate(video => video.readyState)).toBeGreaterThanOrEqual(2);
    await expect.poll(() => playback.evaluate(video => video.currentTime)).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Clear media', exact: true }).click();
    await expect(playback).toHaveCount(0);
    await expect(audience.locator('img.layer-media')).toBeVisible();

    if (process.env.CONSOLE_SCREENSHOT) await page.screenshot({ path: process.env.CONSOLE_SCREENSHOT });
    await page.getByRole('button', { name: 'Edit presentation', exact: true }).click();
    await page.getByLabel('Presentation name').fill('Reordered opening');
    await page.getByRole('button', { name: 'Move slide 2 up' }).click();
    await page.getByRole('button', { name: 'Save presentation' }).click();
    await expect(page.getByRole('heading', { name: 'Reordered opening' })).toBeVisible();
    await expect(page.locator('.slide-take').first()).toHaveAccessibleName('Take Today’s agenda live');

    await page.getByRole('button', { name: 'New presentation' }).click();
    await page.getByLabel('Presentation name').fill('Encore');
    await page.getByRole('button', { name: 'Save presentation' }).click();
    await expect(page.getByRole('heading', { name: 'Encore' })).toBeVisible();
    await page.locator('.deck-actions').getByRole('button', { name: 'Add slide' }).click();
    await page.getByLabel('Slide name').fill('Encore cue');
    await page.getByRole('button', { name: 'Add text layer' }).click();
    await page.getByLabel('Layer text').fill('Encore cue');
    await page.getByLabel('Speaker notes').fill('Thank the crew');
    await page.getByRole('button', { name: 'Save slide' }).click();
    await page.getByRole('button', { name: 'New playlist' }).click();
    await page.getByLabel('Playlist name').fill('Second show');
    await page.getByLabel('Add presentation').selectOption({ label: 'Closing' });
    await page.getByLabel('Add presentation').selectOption({ label: 'Encore' });
    await page.getByRole('button', { name: 'Move up' }).last().click();
    await page.getByRole('button', { name: 'Save playlist' }).click();
    await page.getByRole('button', { name: 'Second show', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Encore' })).toBeVisible();
    await page.getByRole('button', { name: 'Take Encore cue live' }).click();
    await expect(audience.locator('.cue-incoming').getByText('Encore cue')).toBeVisible();
    await expect(stage.getByText('Thank the crew')).toBeVisible();
    await expect(stage.getByText('Thank you', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Clear background' }).click();
    await page.getByRole('button', { name: 'Edit Encore cue' }).click();
    const designer = page.getByRole('dialog');
    await designer.getByRole('combobox', { name: 'Font', exact: true }).selectOption('serif');
    await designer.getByRole('button', { name: 'Italic', exact: true }).click();
    await designer.getByRole('button', { name: 'Underline', exact: true }).click();
    await designer.getByRole('button', { name: 'Add text layer' }).click();
    await designer.getByLabel('Layer text').fill('Thank you for coming');
    await designer.getByLabel('Top (%)').fill('54');
    await designer.getByRole('button', { name: 'Add image layer' }).click();
    await designer.getByLabel('Upload layer image').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: image });
    await expect(designer.getByRole('combobox', { name: 'Layer image' }).locator('option:checked')).toHaveText('logo.png');
    await designer.getByLabel('Image description').fill('Encore logo');
    await designer.getByLabel('Width (%)').fill('35');
    const resize = await designer.locator('.resize-handle').boundingBox();
    await page.mouse.move(resize!.x + 5, resize!.y + 5);
    await page.mouse.down();
    await page.mouse.move(resize!.x + 50, resize!.y + 15);
    await page.mouse.up();
    expect(Number(await designer.getByLabel('Width (%)').inputValue())).toBeGreaterThan(35);
    await designer.getByRole('button', { name: 'Move Image 1 backward' }).click();
    await designer.getByRole('button', { name: 'Hide Text 2' }).click();
    await expect(designer.locator('.art-layer').getByText('Thank you for coming', { exact: true })).toHaveCount(0);
    await designer.getByRole('button', { name: 'Show Text 2' }).click();
    await designer.getByRole('button', { name: 'Add video layer' }).click();
    await designer.getByRole('combobox', { name: 'Layer video' }).selectOption({ label: 'test-loop.webm' });
    await designer.getByLabel('Width (%)').fill('20');
    await designer.getByLabel('Height (%)').fill('15');
    await designer.getByRole('button', { name: 'Add fill layer' }).click();
    await designer.getByRole('combobox', { name: 'Fill type' }).selectOption('gradient');
    await designer.getByLabel('Gradient angle').fill('123');
    await designer.getByLabel('Height (%)').fill('15');
    await designer.getByRole('button', { name: 'Save slide' }).click();
    await expect(audience.getByText('Thank you for coming')).toHaveCount(0);
    await page.getByRole('button', { name: 'Take Encore cue live' }).click();
    await expect(audience.getByText('Thank you for coming')).toBeVisible();
    await expect(stage.getByText('Thank you for coming')).toBeVisible();
    await expect(audience.locator('.cue-incoming').getByText('Encore cue')).toHaveCSS('font-style', 'italic');
    await expect(audience.locator('.cue-incoming').getByText('Encore cue')).toHaveCSS('text-decoration-line', 'underline');
    await expect(audience.locator('.cue-incoming').getByText('Encore cue')).toHaveCSS('font-family', /Source Serif 4/);
    await expect.poll(() => audience.evaluate(() =>
      [...document.fonts].some(font => font.family.includes('Source Serif 4') && font.status === 'loaded'))).toBe(true);
    await expect(audience.locator('.art-layer-fill')).toHaveCSS('background-image', /linear-gradient\(123deg/);
    await expect.poll(() => audience.getByRole('img', { name: 'Encore logo' }).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
    await expect(audience.locator('.cue-incoming .art-layer').nth(1)).toHaveClass(/art-layer-image/);
    await expect.poll(() => audience.locator('.art-layer-video video').evaluate(video => video.currentTime)).toBeGreaterThan(0);
    await page.getByLabel('Show stage clock').click();
    await expect(page.getByLabel('Show stage clock')).not.toBeChecked();
    await expect(stage.locator('time')).toHaveCount(0);
    const libraryPage = await page.context().newPage();
    await libraryPage.goto('/library');
    await libraryPage.getByLabel('Search media').fill('test-loop');
    await expect(libraryPage.locator('.media-card')).toHaveCount(1);
    await libraryPage.getByRole('button', { name: 'Fonts', exact: true }).click();
    await expect(libraryPage.getByRole('heading', { name: 'Font library' })).toBeVisible();
    await expect(libraryPage.getByRole('link', { name: 'Browse Google Fonts' })).toHaveAttribute('href', 'https://fonts.google.com/');
    if (process.env.TEST_GOOGLE_FONTS) {
      await libraryPage.getByLabel('Google Fonts family').fill('Oswald');
      await libraryPage.getByRole('button', { name: 'Import font' }).click();
      const imported = libraryPage.locator('.font-card').filter({ hasText: 'Oswald' });
      await expect(imported.getByText('Oswald', { exact: true })).toBeVisible({ timeout: 20000 });
      await expect.poll(() => libraryPage.evaluate(() =>
        [...document.fonts].some(font => font.family.includes('KoaFont-') && font.status === 'loaded'))).toBe(true);
      await page.getByRole('button', { name: 'Edit Encore cue' }).click();
      await page.getByRole('dialog').getByRole('button', { name: /^Text 1/ }).click();
      await page.getByRole('combobox', { name: 'Font', exact: true }).selectOption({ label: 'Oswald' });
      await page.getByRole('button', { name: 'Save slide' }).click();
      await page.getByRole('button', { name: 'Take Encore cue live' }).click();
      await expect(audience.locator('.cue-incoming').getByText('Encore cue')).toHaveCSS('font-family', /KoaFont-/);
      await expect.poll(() => audience.evaluate(() =>
        [...document.fonts].some(font => font.family.includes('KoaFont-') && font.status === 'loaded'))).toBe(true);
    }
    await libraryPage.close();
    await page.locator('.deck-actions').getByRole('button', { name: 'Add slide' }).click();
    const insert = page.getByRole('dialog');
    await insert.getByLabel('Slide name').fill('Quarterly snapshot');
    await insert.getByRole('combobox', { name: 'Starter layout' }).selectOption({ label: 'Two columns' });
    await expect(insert.getByRole('button', { name: /^Right column/ })).toBeVisible();
    await insert.getByRole('button', { name: /^Left column/ }).click();
    await insert.getByLabel('Layer text').fill('Plan\nDeliver');
    await insert.getByRole('combobox', { name: 'List style' }).selectOption('number');
    await insert.getByRole('combobox', { name: 'Entrance', exact: true }).selectOption('rise');
    await insert.getByLabel('Entrance delay (ms)', { exact: true }).fill('250');
    await insert.getByRole('button', { name: 'Add shape layer' }).click();
    await insert.getByRole('combobox', { name: 'Shape', exact: true }).selectOption('arrow');
    await insert.getByLabel('Rotation (°)', { exact: true }).fill('45');
    await insert.getByLabel('Width (%)').fill('20.1');
    await insert.getByRole('combobox', { name: 'Align to slide' }).selectOption('center');
    await expect(insert.getByLabel('Left (%)')).toHaveValue('39.95');
    await insert.getByRole('button', { name: 'Duplicate layer' }).click();
    await expect(insert.getByRole('button', { name: /^Shape 1 copy/ })).toBeVisible();
    await insert.getByRole('button', { name: 'Add table layer' }).click();
    await insert.getByRole('textbox', { name: 'Row 1, column 1' }).fill('Metric');
    await insert.getByRole('button', { name: 'Add row' }).click();
    await insert.getByRole('textbox', { name: 'Row 4, column 1' }).fill('Revenue');
    await insert.getByRole('button', { name: 'Add chart layer' }).click();
    await insert.getByLabel('Chart data').fill('Revenue, 42\nCosts, -16');
    await insert.getByRole('button', { name: 'Save slide' }).click();
    await page.getByRole('button', { name: 'Take Quarterly snapshot live' }).click();
    const snapshot = audience.locator('.cue-incoming');
    await expect(snapshot.locator('ol li')).toHaveText(['Plan', 'Deliver']);
    await expect(snapshot.locator('.art-layer[data-entrance="rise"]')).toHaveCSS('animation-name', 'object-rise');
    await expect(snapshot.locator('.shape-arrow')).toHaveCount(2);
    await expect(snapshot.locator('.art-layer-shape').first()).toHaveCSS('rotate', '45deg');
    await expect(snapshot.getByRole('columnheader', { name: 'Metric' })).toBeVisible();
    await expect(snapshot.getByRole('table', { name: 'Table 1' }).getByRole('cell', { name: 'Revenue' })).toBeVisible();
    await expect(snapshot.getByRole('figure', { name: 'Chart 1' }).getByText('-16')).toBeVisible();

    await page.getByRole('link', { name: 'Users' }).click();
    await expect(page.getByRole('heading', { name: 'User management' })).toBeVisible();
    await page.getByRole('button', { name: 'Add user' }).click();
    await page.getByLabel('Username').fill('ui-editor');
    await page.getByLabel('Password').fill('fixture-ui-editor-password');
    await page.getByRole('checkbox', { name: /^Edit/ }).check();
    await page.getByRole('button', { name: 'Save user' }).click();
    await expect(page.getByText('ui-editor', { exact: true })).toBeVisible();
    const editorPage = await audienceContext.newPage();
    await editorPage.goto('/operator');
    await editorPage.getByLabel('Username').fill('ui-editor');
    await editorPage.getByLabel('Password').fill('fixture-ui-editor-password');
    await editorPage.getByRole('button', { name: 'Sign in' }).click();
    await expect(editorPage.getByRole('button', { name: 'New presentation' })).toBeVisible();
    await expect(editorPage.getByRole('button', { name: 'Blackout' })).toHaveCount(0);
    await editorPage.goto('/users');
    await expect(editorPage.getByRole('heading', { name: 'Access required' })).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await audienceContext.close();
    await stageContext.close();
  }
});

test('public demo gallery previews examples without accessing the live show', async ({ page }) => {
  const connections: string[] = [];
  const commands: string[] = [];
  page.on('websocket', socket => connections.push(socket.url()));
  page.on('request', request => {
    if (request.url().includes('/api/')) commands.push(request.url());
  });
  await page.goto('/demo');
  await expect(page.getByRole('heading', { name: 'Slide demos' })).toBeVisible();
  const preview = page.getByRole('region', { name: 'Slide preview' });
  await expect.poll(() => preview.getByRole('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Hide Coast illustration' }).click();
  await expect(preview.getByRole('img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show Coast illustration' }).click();
  await expect(preview.getByRole('img')).toBeVisible();

  await page.getByRole('button', { name: 'Next demo' }).click();
  await expect(preview.locator('.slide-transition')).toHaveAttribute('data-effect', 'push-left');
  await expect(preview.getByRole('table', { name: 'Station data' })).toBeVisible();
  await expect(preview.getByRole('figure', { name: 'Change in visits' })).toContainText('-6');

  await page.getByRole('button', { name: 'Motion study', exact: true }).click();
  const video = preview.locator('.cue-incoming video');
  await expect.poll(() => video.evaluate(player => player.currentTime)).toBeGreaterThan(0);
  await expect(preview.locator('[data-entrance="rise"]')).toHaveCSS('animation-name', 'object-rise');
  await page.getByRole('button', { name: 'Hide Looping video' }).click();
  await expect(video).toHaveCount(0);
  await page.getByRole('button', { name: 'Replay cue' }).click();
  await expect.poll(() => video.evaluate(player => player.currentTime)).toBeGreaterThan(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Motion study' })).toBeVisible();
  expect(commands).toEqual([]);
  expect(connections).toEqual([]);
});

test('downloads and restores a production with linked video media', async ({ page, browser }) => {
  await page.context().request.post('/api/login', {
    data: { username: 'test-admin', password: 'fixture-admin-password' }
  });
  const audienceContext = await browser.newContext();
  const fixtureVideo = await readFile('public/demo-assets/coast.webm');
  const remoteVideo = 'https://example.com/koa-linked.webm';
  await audienceContext.route(remoteVideo, route => route.fulfill({ contentType: 'video/webm', body: fixtureVideo }));
  await audienceContext.route('https://www.youtube-nocookie.com/embed/**', route =>
    route.fulfill({ contentType: 'text/html', body: '<title>Embedded test player</title>' }));
  const audience = await audienceContext.newPage();

  async function addVideo(name: string, url: string) {
    await page.getByRole('button', { name: 'Add video link' }).click();
    await page.getByLabel('Video name').fill(name);
    await page.getByLabel('Video URL').fill(url);
    await page.getByRole('button', { name: 'Save video link' }).click();
    await expect(page.locator('.media-card').filter({ hasText: name })).toBeVisible();
  }

  try {
    await audience.goto('/audience');
    await page.goto('/operator');
    await addVideo('Linked WebM', remoteVideo);
    await addVideo('Linked player', 'https://youtu.be/M7lc1UVf-VE');
    await page.locator('.deck-actions').getByRole('button', { name: 'Add slide' }).click();
    const editor = page.getByRole('dialog');
    await editor.getByLabel('Slide name').fill('Linked media cue');
    await editor.getByRole('button', { name: 'Add video layer' }).click();
    await editor.getByRole('combobox', { name: 'Layer video' }).selectOption({ label: 'Linked WebM' });
    await editor.getByRole('button', { name: 'Save slide' }).click();
    await page.getByRole('button', { name: 'Take Linked media cue live' }).click();
    await expect.poll(() => audience.locator('.cue-incoming video').evaluate(video => video.currentTime)).toBeGreaterThan(0);
    await page.locator('.media-card').filter({ hasText: 'Linked player' }).getByRole('button', { name: 'Take live' }).click();
    await expect(audience.locator('iframe[title="Linked player"]')).toHaveAttribute('src', /youtube-nocookie\.com\/embed\/M7lc1UVf-VE/);
    await page.getByRole('link', { name: 'Production', exact: true }).click();
    const downloading = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Download production' }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe('koapresents-production.koaprod');
    const packagePath = await download.path();

    await page.getByRole('link', { name: 'Operator console' }).click();
    await addVideo('Added after save', 'https://vimeo.com/76979871');
    await page.getByRole('link', { name: 'Production', exact: true }).click();
    await page.getByLabel('Production file').setInputFiles(packagePath);
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Restore production', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Production restored.');
    await expect(audience.locator('.cue-incoming')).toHaveCount(0);
    await expect(audience.locator('iframe')).toHaveCount(0);
    await page.getByRole('link', { name: 'Operator console' }).click();
    await expect(page.locator('.media-card').filter({ hasText: 'Added after save' })).toHaveCount(0);
    await expect(page.locator('.media-card').filter({ hasText: 'Linked WebM' })).toBeVisible();
    await page.getByRole('button', { name: 'Take Linked media cue live' }).click();
    await expect.poll(() => audience.locator('.cue-incoming video').evaluate(video => video.currentTime)).toBeGreaterThan(0);
  } finally { await audienceContext.close(); }
});

test('routes camera and window video independently beneath slide layers', async ({ page, browser }) => {
  const auth = await page.context().request.post('/api/login', {
    data: { username: 'test-admin', password: 'fixture-admin-password' }
  });
  expect(auth.status()).toBe(200);
  const input = await page.context().newPage();
  const local = await page.context().newPage();
  const remote = await page.context().newPage();
  const outsider = await browser.newContext();
  try {
    await input.addInitScript(() => {
      function makeSource(color: string) {
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 180;
        const drawing = canvas.getContext('2d')!;
        const render = () => {
          drawing.fillStyle = color;
          drawing.fillRect(0, 0, canvas.width, canvas.height);
          drawing.fillStyle = 'white';
          drawing.fillRect(Math.floor(performance.now() / 20) % 300, 8, 10, 10);
        };
        render();
        setInterval(render, 33);
        return canvas.captureStream(24);
      }
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => makeSource('#d63031') });
      Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', { value: async () => makeSource('#126dcc') });
    });
    await Promise.all([input.goto('/inputs'), local.goto('/local'), remote.goto('/remote'), page.goto('/operator')]);
    await input.getByLabel('Source name').fill('Song leader');
    await input.getByRole('button', { name: 'Add camera' }).click();
    await expect(input.getByText('Available to route')).toHaveCount(1);
    await input.getByLabel('Source name').fill('Room wide');
    await input.getByRole('button', { name: 'Share window or screen' }).click();
    await expect(input.getByText('Available to route')).toHaveCount(2);

    await page.getByRole('button', { name: 'Take Today’s agenda live' }).click();
    await expect(local.locator('.cue-incoming').getByText('Today’s agenda')).toBeVisible();
    const remoteMix = page.getByRole('group', { name: 'Remote program', exact: true });
    const roomMix = page.getByRole('group', { name: 'Local', exact: true });
    await remoteMix.getByRole('combobox', { name: 'Slide overlay' }).selectOption('text');
    await remoteMix.getByRole('combobox', { name: 'Video source' }).selectOption({ label: 'Song leader' });
    const leader = remote.locator('.live-program-video');
    await expect(leader).toHaveAttribute('aria-label', 'Song leader');
    const pixels = (video: HTMLVideoElement) => {
      if (video.readyState < 2) return '';
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d')!;
      context.drawImage(video, video.videoWidth / 2, video.videoHeight / 2, 1, 1, 0, 0, 1, 1);
      const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
      return red > blue + 60 ? 'red' : blue > red + 60 && blue > green ? 'blue' : 'other';
    };
    await expect.poll(() => leader.evaluate(pixels), { timeout: 10000 }).toBe('red');
    await expect(remote.locator('.cue-incoming').getByText('Today’s agenda')).toBeVisible();
    await expect(remote.locator('.cue-incoming .art-layer-fill')).toHaveCount(0);
    await expect(local.locator('.cue-incoming .art-layer-fill')).toHaveCount(1);
    await expect(local.locator('.live-program-video')).not.toHaveAttribute('data-input', /./);

    await roomMix.getByRole('combobox', { name: 'Video source' }).selectOption({ label: 'Room wide' });
    await roomMix.getByRole('combobox', { name: 'Slide overlay' }).selectOption('hidden');
    await expect.poll(() => local.locator('.live-program-video').evaluate(pixels), { timeout: 10000 }).toBe('blue');
    await expect(local.locator('.cue-incoming')).toHaveCount(0);
    await expect.poll(() => leader.evaluate(pixels), { timeout: 10000 }).toBe('red');
    await input.getByRole('button', { name: 'Stop Song leader' }).click();
    await expect(leader).not.toHaveAttribute('data-input', /./);
    await expect(remote.locator('.cue-incoming').getByText('Today’s agenda')).toBeVisible();

    const publicPage = await outsider.newPage();
    await publicPage.goto('/remote');
    await expect(publicPage.getByRole('heading', { name: 'Sign in to KoaPresents' })).toBeVisible();
    await publicPage.goto('/audience');
    await expect(publicPage.locator('.cue-incoming').getByText('Today’s agenda')).toBeVisible();
    await expect(publicPage.locator('.live-program-video')).toHaveCount(0);
  } finally {
    await Promise.all([input.close(), local.close(), remote.close(), outsider.close()]);
  }
});

test('shows the preliminary guide by role and redirects older display links', async ({ page }) => {
  await page.goto('/guide.html');
  await expect(page).toHaveTitle('KoaPresents User Guide');
  for (const role of ['Administrators', 'Creators', 'Operators']) {
    await expect(page.getByRole('heading', { name: role, exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Guide sections' }).getByRole('link', { name: role })).toBeVisible();
  }
  await page.getByRole('link', { name: 'Operators', exact: true }).click();
  await expect(page).toHaveURL(/#operating$/);
  await page.goto('/sanctuary');
  await expect(page).toHaveURL(/\/local$/);
  await expect(page).toHaveTitle('Local · KoaPresents');
});
