/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { z } from 'zod';

const youTubeId = /^[A-Za-z0-9_-]{11}$/;
const vimeoId = /^\d{1,20}$/;
const vimeoHash = /^[A-Za-z0-9]{1,64}$/;

function https(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port) return url;
  } catch { /* Invalid address. */ }
  return null;
}

export const videoSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('url'), url: z.string().max(4000).refine(value => {
    const url = https(value);
    return Boolean(url && /\.(mp4|webm)$/i.test(url.pathname));
  }) }),
  z.object({ kind: z.literal('youtube'), videoId: z.string().regex(youTubeId) }),
  z.object({ kind: z.literal('vimeo'), videoId: z.string().regex(vimeoId), hash: z.string().regex(vimeoHash).optional() })
]);
export type VideoSource = z.infer<typeof videoSourceSchema>;

export function parseVideoUrl(value: string) {
  const url = https(value);
  if (!url) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const host = url.hostname.replace(/^www\./, '');
  let candidate: VideoSource | undefined;
  if (host === 'youtu.be' && parts.length === 1) {
    candidate = { kind: 'youtube', videoId: parts[0] };
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    const videoId = url.pathname === '/watch' ? url.searchParams.get('v') :
      ['embed', 'shorts'].includes(parts[0]) && parts.length === 2 ? parts[1] : null;
    if (videoId) candidate = { kind: 'youtube', videoId };
  } else if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const player = host === 'player.vimeo.com';
    if (player ? parts[0] !== 'video' || parts.length !== 2 : parts.length > 2) return null;
    const videoId = player ? parts[1] : parts[0];
    const hash = player ? url.searchParams.get('h') : parts[1] ?? url.searchParams.get('h');
    candidate = { kind: 'vimeo', videoId, hash: hash || undefined };
  } else if (/\.(mp4|webm)$/i.test(url.pathname)) {
    candidate = { kind: 'url', url: url.href };
  }
  const parsed = videoSourceSchema.safeParse(candidate);
  if (!parsed.success) return null;
  const mime: 'video/webm' | 'video/mp4' | 'video/embed' = parsed.data.kind === 'url' && /\.webm$/i.test(url.pathname) ? 'video/webm'
    : parsed.data.kind === 'url' ? 'video/mp4' : 'video/embed';
  return { source: parsed.data, mime };
}

export function embedVideoUrl(source: Exclude<VideoSource, { kind: 'url' }>, loop: boolean) {
  const url = source.kind === 'youtube'
    ? new URL(`https://www.youtube-nocookie.com/embed/${source.videoId}`)
    : new URL(`https://player.vimeo.com/video/${source.videoId}`);
  url.searchParams.set('autoplay', '1');
  if (loop) url.searchParams.set('loop', '1');
  if (source.kind === 'youtube') {
    url.searchParams.set('mute', '1');
    url.searchParams.set('playsinline', '1');
    if (loop) url.searchParams.set('playlist', source.videoId);
  } else {
    url.searchParams.set('muted', '1');
    if (source.hash) url.searchParams.set('h', source.hash);
  }
  return url.href;
}
