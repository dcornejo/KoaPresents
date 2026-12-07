/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { z } from 'zod';
import { videoSourceSchema } from './media-source.js';

const id = z.string().uuid();
const name = z.string().trim().min(1).max(120);
const theme = z.enum(['dusk', 'ocean', 'paper']);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
export const fonts = ['system', 'sans', 'serif', 'mono'] as const;
export const alignments = ['left', 'center', 'right'] as const;
const format = z.object({
  font: z.union([z.enum(fonts), id]).optional(), size: z.number().min(1).max(25).optional(),
  color: color.optional(), align: z.enum(alignments).optional(),
  bold: z.boolean().optional(), italic: z.boolean().optional(), underline: z.boolean().optional(),
  list: z.enum(['bullet', 'number']).optional(), vertical: z.enum(['top', 'middle', 'bottom']).optional(),
  lineHeight: z.number().min(0.8).max(3).optional()
});
const background = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('theme') }),
  z.object({ kind: z.literal('transparent') }),
  z.object({ kind: z.literal('color'), color }),
  z.object({ kind: z.literal('gradient'), from: color, to: color, angle: z.number().min(0).max(360) }),
  z.object({ kind: z.literal('image'), assetId: id.nullable() })
]);
const geometry = {
  id, label: name, x: z.number().min(0).max(100), y: z.number().min(0).max(100),
  width: z.number().min(1).max(100), height: z.number().min(1).max(100),
  opacity: z.number().min(0).max(100), visible: z.boolean(), rotation: z.number().min(-180).max(180).optional(),
  entrance: z.object({
    effect: z.enum(['fade', 'rise']), delayMs: z.number().int().min(0).max(5000), durationMs: z.number().int().min(100).max(3000)
  }).optional()
};
const fill = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('solid'), color }),
  z.object({ kind: z.literal('gradient'), from: color, to: color, angle: z.number().min(0).max(360) })
]);
export const shapes = ['rectangle', 'rounded', 'ellipse', 'triangle', 'diamond', 'arrow', 'line'] as const;
const slideLayer = z.discriminatedUnion('kind', [
  z.object({ ...geometry, kind: z.literal('text'), text: z.string().max(5000), format }),
  z.object({ ...geometry, kind: z.literal('image'), assetId: id.nullable(), fit: z.enum(['contain', 'cover']), alt: z.string().max(300) }),
  z.object({ ...geometry, kind: z.literal('video'), assetId: id.nullable(), fit: z.enum(['contain', 'cover']), loop: z.boolean() }),
  z.object({ ...geometry, kind: z.literal('fill'), fill }),
  z.object({ ...geometry, kind: z.literal('shape'), shape: z.enum(shapes), color, outline: color.nullable() }),
  z.object({ ...geometry, kind: z.literal('table'), cells: z.string().max(4000), header: z.boolean(), accent: color }),
  z.object({ ...geometry, kind: z.literal('chart'), series: z.string().max(2000), accent: color })
]);
export const transitionEffects = ['cut', 'fade', 'push-left', 'push-right'] as const;
const slideTransition = z.object({ effect: z.enum(transitionEffects), durationMs: z.number().int().min(100).max(3000) });
export type SlideTransition = z.infer<typeof slideTransition>;
export const defaultSlideTransition: SlideTransition = { effect: 'fade', durationMs: 300 };

const slide = z.object({
  id, name: z.string().max(300), notes: z.string().max(5000), layers: z.array(slideLayer).max(64),
  transition: slideTransition.optional()
});
const deck = z.object({ id, name, slides: z.array(slide).max(500) });
const playlist = z.object({ id, name, decks: z.array(id).max(500) });
export const layers = ['background', 'media', 'slides', 'message'] as const;
const layer = z.enum(layers);
export const programs = ['local', 'remote'] as const;
export type Program = typeof programs[number];
export const programLabels = { local: 'Local', remote: 'Remote program' };
const programStyle = z.object({ slides: z.enum(['all', 'text', 'hidden']), media: z.boolean(), background: z.boolean(), message: z.boolean() });
export type ProgramStyle = z.infer<typeof programStyle>;
export type LiveInput = { id: string; name: string };
export const defaultProgramStyle: ProgramStyle = { slides: 'all', media: true, background: true, message: true };
const program = z.enum(programs);
export const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('saveDeck'), deck }),
  z.object({ type: z.literal('savePlaylist'), playlist }),
  z.object({ type: z.literal('take'), deckId: id, slideId: id, playlistId: id.nullable() }),
  z.object({ type: z.literal('step'), direction: z.union([z.literal(1), z.literal(-1)]) }),
  z.object({ type: z.literal('clear'), layer }),
  z.object({ type: z.literal('blackout'), enabled: z.boolean() }),
  z.object({ type: z.literal('media'), layer: z.enum(['background', 'media']), mediaId: id }),
  z.object({ type: z.literal('message'), text: z.string().max(300) }),
  z.object({ type: z.literal('settings'), stageClock: z.boolean() }),
  z.object({ type: z.literal('routeVideo'), program, sourceId: id.nullable() }),
  z.object({ type: z.literal('programStyle'), program, style: programStyle })
]);
export type Action = z.infer<typeof actionSchema>;
export type Slide = z.infer<typeof slide>;
export type SlideLayer = z.infer<typeof slideLayer>;
export type TextFormat = z.infer<typeof format>;
export type Fill = z.infer<typeof fill>;
export type Font = { id: string; family: string };
export const fontAlias = (id: string) => `KoaFont-${id}`;
export const fontLabels: Record<typeof fonts[number], string> = {
  system: 'System', sans: 'DM Sans', serif: 'Source Serif 4', mono: 'IBM Plex Mono'
};

export function slideAssets(slide: Slide | null) {
  return (slide?.layers ?? []).flatMap(layer =>
    layer.visible && layer.opacity > 0 && (layer.kind === 'image' || layer.kind === 'video') && layer.assetId ? [layer.assetId] : []);
}

export function slideFonts(slide: Slide | null) {
  return (slide?.layers ?? []).flatMap(layer =>
    layer.visible && layer.opacity > 0 && layer.kind === 'text' && layer.format.font ? [layer.format.font] : []);
}

type LegacySlide = {
  id: string; title: string; body: string; notes: string; theme: z.infer<typeof theme>; align: typeof alignments[number];
  background?: z.infer<typeof background>; titleFormat?: TextFormat; bodyFormat?: TextFormat; layers?: SlideLayer[];
};

export function migrateSlide(slide: Slide | LegacySlide): Slide {
  if ('name' in slide) return slide;
  const box = { x: 0, y: 0, width: 100, height: 100, opacity: 100, visible: true };
  const makeId = () => crypto.randomUUID();
  const layers: SlideLayer[] = [];
  const bg = slide.background ?? { kind: 'theme' };
  const preset = { dusk: ['#151225', '#634d9b'], ocean: ['#13232e', '#216a6c'], paper: ['#f4eee3', '#d9cbd9'] }[slide.theme];
  if (bg.kind === 'image' && bg.assetId) {
    layers.push({ ...box, id: makeId(), label: 'Background image', kind: 'image', assetId: bg.assetId, fit: 'cover', alt: '' });
  } else if (bg.kind === 'color' || bg.kind === 'gradient' || bg.kind === 'theme') {
    const fill: Fill = bg.kind === 'theme' ? { kind: 'gradient', from: preset[0], to: preset[1], angle: 145 }
      : bg.kind === 'color' ? { kind: 'solid', color: bg.color } : bg;
    layers.push({ ...box, id: makeId(), label: 'Backdrop', kind: 'fill', fill });
  }
  const text = { ...box, x: 8, width: 84, kind: 'text' as const };
  const color = slide.theme === 'paper' ? '#262233' : '#faf8ff';
  if (slide.title) layers.push({ ...text, id: makeId(), label: 'Text 1', y: slide.body ? 28 : 37, height: 26, text: slide.title,
    format: { size: 7.2, color, bold: true, align: slide.align, ...slide.titleFormat } });
  if (slide.body) layers.push({ ...text, id: makeId(), label: slide.title ? 'Text 2' : 'Text 1', y: slide.title ? 56 : 37,
    height: slide.title ? 32 : 26, text: slide.body, format: { size: 3.45, color, align: slide.align, ...slide.bodyFormat } });
  for (const layer of slide.layers ?? []) {
    layers.push(layer.kind === 'text' ? { ...layer, format: { color, ...layer.format } } : layer);
  }
  return { id: slide.id, name: slide.title.slice(0, 300), notes: slide.notes, layers };
}

export type Deck = z.infer<typeof deck>;
export type Playlist = z.infer<typeof playlist>;
export type Layer = typeof layers[number];
const asset = z.object({ id, name, mime: z.enum(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/webm', 'video/embed']),
  size: z.number().int().min(0).max(64 * 1024 * 1024), source: videoSourceSchema.optional()
});
export type Asset = z.infer<typeof asset>;
export const productionSettingsSchema = z.object({
  stageClock: z.boolean(),
  programs: z.object({
    local: programStyle.optional(), remote: programStyle.optional(), sanctuary: programStyle.optional()
  }).transform(({ local, remote, sanctuary }): Partial<Record<Program, ProgramStyle>> => ({ local: local ?? sanctuary, remote })).optional()
});
export const productionSchema = z.object({
  decks: z.array(deck).max(2000), playlists: z.array(playlist).max(2000),
  assets: z.array(asset).max(10000), fontLibrary: z.array(z.object({ id, family: name })).max(50),
  settings: productionSettingsSchema
});
export type Production = z.infer<typeof productionSchema>;
export const emptyLive = (): Live => ({
  cue: null, slides: null, blackout: false, message: '', background: null, media: null, mediaStartedAt: 0, slideStartedAt: 0
});
export type Cue = { deckId: string; slideId: string; playlistId: string | null };
export type ActiveTransition = {
  sequence: number; effect: Exclude<SlideTransition['effect'], 'cut'>; durationMs: number;
  startedAt: number; outgoing: Slide; outgoingStartedAt: number;
};
export type Live = {
  cue: Cue | null; slides: Slide | null; message: string; blackout: boolean;
  background: string | null; media: string | null; mediaStartedAt: number; slideStartedAt: number; slideTransition?: ActiveTransition; videoRoutes?: Partial<Record<Program, string | null>>;
};
export type State = {
  productionId?: string; revision: number; decks: Deck[]; playlists: Playlist[]; assets: Asset[]; fontLibrary: Font[];
  live: Live; settings: Production['settings'];
};

export function currentSlideTransition(live: Live, now: number) {
  const active = live.slideTransition;
  return active && !live.blackout && now < active.startedAt + active.durationMs ? active : undefined;
}

export function programLive(live: Live, style: ProgramStyle): Live {
  const onlyText = (slide: Slide): Slide => ({ ...slide, layers: slide.layers.filter(layer => layer.kind === 'text') });
  const { videoRoutes: _routes, ...display } = live;
  return {
    ...display, background: style.background ? live.background : null,
    media: style.media ? live.media : null, message: style.message ? live.message : '',
    slides: style.slides === 'hidden' ? null : style.slides === 'text' && live.slides ? onlyText(live.slides) : live.slides,
    slideTransition: style.slides === 'hidden' ? undefined : style.slides === 'text' && live.slideTransition
      ? { ...live.slideTransition, outgoing: onlyText(live.slideTransition.outgoing) } : live.slideTransition
  };
}

function requireDistinct<T>(values: T[], message: string) {
  if (new Set(values).size !== values.length) throw new Error(message);
}

function validateDeck(deck: Deck, assets: Map<string, string>, allowedFonts: Set<string>) {
  requireDistinct(deck.slides.map(slide => slide.id), 'Slide IDs must be unique.');
  for (const slide of deck.slides) {
    requireDistinct(slide.layers.map(layer => layer.id), 'Slide layer IDs must be unique.');
    for (const layer of slide.layers) {
      if ((layer.kind === 'image' || layer.kind === 'video') && layer.assetId &&
        !assets.get(layer.assetId)?.startsWith(layer.kind + '/')) throw new Error('Select a matching image or video from the media library.');
      if (layer.kind === 'text' && layer.format.font && !allowedFonts.has(layer.format.font)) throw new Error('Select a font from the font library.');
    }
  }
}

export function validateProduction(production: Production) {
  const deckIds = production.decks.map(deck => deck.id);
  requireDistinct(deckIds, 'Presentation IDs must be unique.');
  requireDistinct(production.playlists.map(playlist => playlist.id), 'Playlist IDs must be unique.');
  requireDistinct(production.assets.map(asset => asset.id), 'Media IDs must be unique.');
  requireDistinct(production.fontLibrary.map(font => font.id), 'Font IDs must be unique.');
  const assets = new Map(production.assets.map(asset => [asset.id, asset.mime]));
  const allowedFonts = new Set<string>([...fonts, ...production.fontLibrary.map(font => font.id)]);
  const knownDecks = new Set(deckIds);
  for (const deck of production.decks) validateDeck(deck, assets, allowedFonts);
  for (const playlist of production.playlists) {
    requireDistinct(playlist.decks, 'A presentation can only appear once in a playlist.');
    if (playlist.decks.some(deck => !knownDecks.has(deck))) throw new Error('A playlist references a missing presentation.');
  }
  for (const asset of production.assets) {
    const expected = asset.source?.kind === 'url' ? (/\.webm$/i.test(new URL(asset.source.url).pathname) ? 'video/webm' : 'video/mp4') : 'video/embed';
    if (asset.source ? asset.size !== 0 || asset.mime !== expected : asset.size === 0 || asset.mime === 'video/embed') {
      throw new Error('A media item has invalid source metadata.');
    }
  }
}

function replace<T extends { id: string }>(items: T[], item: T) {
  return items.some(({ id }) => id === item.id)
    ? items.map(existing => existing.id === item.id ? item : existing)
    : [...items, item];
}

export function adjacent(state: State, direction: 1 | -1): Cue | null {
  const cue = state.live.cue;
  if (!cue) return null;
  const playlist = state.playlists.find(item => item.id === cue.playlistId);
  const sequence = (playlist?.decks.includes(cue.deckId) ? playlist.decks : [cue.deckId])
    .flatMap(deckId => (state.decks.find(item => item.id === deckId)?.slides ?? [])
      .map(slide => ({ deckId, slideId: slide.id, playlistId: playlist?.id ?? null })));
  const index = sequence.findIndex(item => item.deckId === cue.deckId && item.slideId === cue.slideId);
  return index < 0 ? null : sequence[index + direction] ?? null;
}

export function findSlide(state: State, cue: Cue | null) {
  return state.decks.find(deck => deck.id === cue?.deckId)?.slides.find(slide => slide.id === cue?.slideId) ?? null;
}

export function transition(state: State, action: Action): State {
  const now = Date.now();
  const live = { ...state.live, slideTransition: currentSlideTransition(state.live, now) };
  const next = { ...state, live, revision: state.revision + 1 };
  switch (action.type) {
    case 'saveDeck':
      validateDeck(action.deck, new Map(state.assets.map(asset => [asset.id, asset.mime])),
        new Set([...fonts, ...state.fontLibrary.map(font => font.id)]));
      next.decks = replace(state.decks, action.deck);
      break;
    case 'savePlaylist':
      if (new Set(action.playlist.decks).size !== action.playlist.decks.length ||
        action.playlist.decks.some(id => !state.decks.some(deck => deck.id === id))) {
        throw new Error('A playlist must reference distinct existing presentations.');
      }
      next.playlists = replace(state.playlists, action.playlist);
      break;
    case 'take': {
      const { deckId, slideId, playlistId } = action;
      const cue = { deckId, slideId, playlistId };
      const slide = findSlide(state, cue);
      if (!slide || (playlistId && !state.playlists.some(item => item.id === playlistId && item.decks.includes(deckId)))) {
        throw new Error('That slide is unavailable in the selected playlist.');
      }
      const incoming = slide.transition ?? defaultSlideTransition;
      live.slideTransition = live.slides && !live.blackout && incoming.effect !== 'cut' && live.slides !== slide ? {
        sequence: next.revision, effect: incoming.effect, durationMs: incoming.durationMs,
        startedAt: now, outgoing: live.slides, outgoingStartedAt: live.slideStartedAt
      } : undefined;
      live.cue = cue;
      live.slides = slide;
      live.slideStartedAt = now;
      break;
    }
    case 'step': {
      const cue = adjacent(state, action.direction);
      return cue ? transition(state, { type: 'take', ...cue }) : state;
    }
    case 'clear':
      if (action.layer === 'message') live.message = '';
      else live[action.layer] = null;
      if (action.layer === 'slides') live.slideTransition = undefined;
      break;
    case 'blackout':
      live.blackout = action.enabled;
      if (action.enabled) live.slideTransition = undefined;
      break;
    case 'media':
      if (!state.assets.some(asset => asset.id === action.mediaId &&
        (action.layer === 'media' || asset.mime.startsWith('image/')))) throw new Error('That asset cannot play on this layer.');
      live[action.layer] = action.mediaId;
      if (action.layer === 'media') live.mediaStartedAt = Date.now();
      break;
    case 'message':
      live.message = action.text;
      break;
    case 'settings':
      next.settings = { ...state.settings, stageClock: action.stageClock };
      break;
    case 'routeVideo':
      live.videoRoutes = { ...live.videoRoutes, [action.program]: action.sourceId };
      break;
    case 'programStyle':
      next.settings = { ...state.settings, programs: { ...state.settings.programs, [action.program]: action.style } };
      break;
  }
  return next;
}

export function seed(): State {
  const sample = (title: string, body: string, notes: string, theme: LegacySlide['theme']): Slide =>
    migrateSlide({ id: crypto.randomUUID(), title, body, notes, theme, align: 'center' });
  const decks: Deck[] = [
    { id: crypto.randomUUID(), name: 'Opening Sequence', slides: [
      sample('Welcome to the show', 'We’re glad you’re here.', 'Welcome everyone and introduce the session.', 'dusk'),
      sample('Today’s agenda', 'Welcome  ·  Main session  ·  Q&A', 'Give a quick overview of the session.', 'ocean'),
      sample('Let’s get started', '', 'Cue the first speaker.', 'dusk'),
      sample('A quick note', 'Please silence your devices.', 'Allow a moment before continuing.', 'paper')
    ] },
    { id: crypto.randomUUID(), name: 'Main Session', slides: [
      sample('Main session', 'The conversation starts here.', 'Introduce the topic.', 'ocean'),
      sample('Questions & answers', 'What would you like to explore?', 'Take questions from the audience.', 'paper')
    ] },
    { id: crypto.randomUUID(), name: 'Closing', slides: [
      sample('Thank you', 'See you next time.', 'Thank the audience and the crew.', 'dusk')
    ] }
  ];
  return {
    productionId: crypto.randomUUID(), revision: 0, decks, playlists: [{ id: crypto.randomUUID(), name: 'Show Rundown', decks: decks.map(deck => deck.id) }],
    assets: [], fontLibrary: [], settings: { stageClock: true },
    live: emptyLive()
  };
}
