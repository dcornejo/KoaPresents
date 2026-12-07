/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { z } from 'zod';

export const familySchema = z.string().trim().min(1).max(100).regex(/^[\p{L}\p{N}][\p{L}\p{N} .-]*$/u);
const userAgent = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
type Face = { url: URL; style: string; weight: string; unicode: string };

async function bounded(response: Response, max: number) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Google Fonts returned an empty response.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) throw new Error('The selected Google Fonts family exceeds the import size limit.');
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } finally { await reader.cancel(); }
}

async function request(url: URL, signal: AbortSignal) {
  return fetch(url, { headers: { 'User-Agent': userAgent }, redirect: 'error', signal });
}

function parseFaces(css: string) {
  const faces: Face[] = [];
  for (const [, rule] of css.matchAll(/@font-face\s*\{([^{}]+)\}/g)) {
    const source = rule.match(/url\((https:\/\/fonts\.gstatic\.com\/[^\s)]+)\)\s*format\(['"]woff2['"]\)/)?.[1];
    const style = rule.match(/font-style:\s*(normal|italic)\s*;/)?.[1];
    const weight = rule.match(/font-weight:\s*(\d{3}(?: \d{3})?)\s*;/)?.[1];
    const unicode = rule.match(/unicode-range:\s*((?:U\+[0-9A-F?]+(?:-[0-9A-F]+)?(?:,\s*|(?=;)))+)\s*;/i)?.[1];
    if (source && style && weight) faces.push({ url: new URL(source), style, weight, unicode: unicode ?? '' });
  }
  return faces;
}

export async function downloadGoogleFont(family: string) {
  const signal = AbortSignal.timeout(20000);
  let faces: Face[] = [];
  for (const axis of [':ital,wght@0,400;0,700;1,400;1,700', ':wght@400;700', '']) {
    const url = new URL('https://fonts.googleapis.com/css2');
    url.searchParams.set('family', family + axis);
    const response = await request(url, signal);
    if (response.status === 400) { await response.body?.cancel(); continue; }
    if (!response.ok) { await response.body?.cancel(); throw new Error('Google Fonts is unavailable. Try again later.'); }
    faces = parseFaces((await bounded(response, 128 * 1024)).toString('utf8'));
    if (faces.length) break;
  }
  if (!faces.length) throw new Error('Google Fonts did not return this family. Check its exact spelling.');
  if (faces.length > 64) throw new Error('This family has too many font subsets to import.');
  const downloaded = new Map<string, Buffer>();
  for (const { url } of faces) {
    if (downloaded.has(url.href)) continue;
    const response = await request(url, signal);
    if (!response.ok) { await response.body?.cancel(); throw new Error('A Google Fonts file could not be downloaded.'); }
    const bytes = await bounded(response, 1024 * 1024);
    if (bytes.toString('ascii', 0, 4) !== 'wOF2') throw new Error('Google Fonts returned an invalid web font.');
    downloaded.set(url.href, bytes);
  }
  return faces.map(({ url, ...face }) => ({ ...face, bytes: downloaded.get(url.href)! }));
}
