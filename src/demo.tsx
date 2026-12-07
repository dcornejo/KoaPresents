/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { ArrowLeft, ArrowRight, Clapperboard, Eye, EyeOff, Layers, RotateCcw } from 'lucide-react';
import type { Live, Slide, SlideLayer, TextFormat } from './model.js';
import { Artwork } from './slide-art.js';
import { TransitioningSlide } from './slide-transition.js';
import './demo.css';

const layer = (id: string, label: string, x: number, y: number, width: number, height: number) =>
  ({ id, label, x, y, width, height, opacity: 100, visible: true });
const text = (id: string, label: string, copy: string, x: number, y: number, width: number, height: number, format: TextFormat): SlideLayer =>
  ({ ...layer(id, label, x, y, width, height), kind: 'text', text: copy, format });
const fill = (id: string, from: string, to: string): SlideLayer =>
  ({ ...layer(id, 'Gradient background', 0, 0, 100, 100), kind: 'fill', fill: { kind: 'gradient', from, to, angle: 135 } });
const assetUrl = (id: string) => id === 'coast-video' ? '/demo-assets/coast.webm' : '/demo-assets/coast.webp';

type Example = { slide: Slide; summary: string; features: string[] };
const examples: Example[] = [
  {
    slide: {
      id: 'field-notes', name: 'Field notes', notes: '', transition: { effect: 'fade', durationMs: 550 },
      layers: [
        fill('field-fill', '#131d2d', '#242d4c'),
        { ...layer('field-photo', 'Coast illustration', 51, 0, 49, 100), kind: 'image', assetId: 'coast-image', fit: 'cover',
          alt: 'Illustrated orange sun setting over a dark coast with rippling blue waves' },
        { ...layer('field-circle', 'Lavender accent', 46.5, 70, 9, 16), kind: 'shape', shape: 'ellipse', color: '#b1a2fc', outline: null, opacity: 82 },
        text('field-eyebrow', 'Section label', 'COASTAL OBSERVATORY', 7, 13, 42, 10, { font: 'mono', size: 1.75, color: '#bbb0ff' }),
        text('field-title', 'Headline', 'Field\nnotes', 6.6, 25, 44, 45, { font: 'serif', size: 10, bold: true, lineHeight: .88, color: '#f9f0e2' }),
        text('field-subtitle', 'Caption', 'Drawing the changing shoreline.', 7, 80, 42, 11, { font: 'sans', size: 2.65, color: '#d5dcec' })
      ]
    },
    summary: 'An image and six independently positioned layers form an opening slide.',
    features: ['Typography', 'Image', 'Gradient', 'Shape']
  },
  {
    slide: {
      id: 'quarterly-pulse', name: 'Quarterly pulse', notes: '', transition: { effect: 'push-left', durationMs: 650 },
      layers: [
        fill('pulse-fill', '#111e2b', '#173744'),
        text('pulse-label', 'Section label', 'FIELD OPERATIONS', 7, 9, 78, 9, { font: 'mono', size: 1.7, color: '#7ee5bf' }),
        text('pulse-title', 'Headline', 'Quarterly pulse', 6.6, 18, 86, 19, { font: 'sans', size: 7.5, bold: true, color: '#f6fafb' }),
        { ...layer('pulse-table', 'Station data', 7, 48, 38, 37), kind: 'table', cells: 'Station\tVisits\nNorth point\t42\nEstuary\t29\nSouth inlet\t37',
          header: true, accent: '#315b65' },
        { ...layer('pulse-chart', 'Change in visits', 50, 48, 43, 37), kind: 'chart', series: 'North\t12\nEstuary\t-6\nSouth\t8', accent: '#78dfb6' },
        text('pulse-chart-label', 'Chart caption', 'CHANGE SINCE LAST QUARTER', 50, 38, 46, 9, { font: 'mono', size: 1.6, color: '#9cdbcb' })
      ]
    },
    summary: 'The table and bar chart are slide objects, with editable data in the slide editor.',
    features: ['Table', 'Bar chart', 'Push transition']
  },
  {
    slide: {
      id: 'motion-study', name: 'Motion study', notes: '', transition: { effect: 'push-right', durationMs: 650 },
      layers: [
        fill('motion-fill', '#221a34', '#101b2e'),
        { ...layer('motion-video', 'Looping video', 0, 0, 58, 100), kind: 'video', assetId: 'coast-video', loop: true, fit: 'cover' },
        text('motion-label', 'Section label', 'COASTAL OBSERVATORY', 63, 12, 35, 9, { font: 'mono', size: 1.65, color: '#f5ac9a' }),
        { ...text('motion-title', 'Headline', 'Motion\nstudy', 62.5, 24, 36, 39, { font: 'serif', size: 7.4, bold: true, lineHeight: .91, color: '#fdf0e9' }),
          entrance: { effect: 'rise', delayMs: 200, durationMs: 650 } },
        { ...text('motion-list', 'Numbered list', 'Cue the scene\nReveal the headline\nLet the loop play', 63, 68, 35, 28, { font: 'sans', size: 2.4, list: 'number', color: '#e5d9ef' }),
          entrance: { effect: 'fade', delayMs: 650, durationMs: 500 } }
      ]
    },
    summary: 'A muted video loops while the headline and numbered list enter on separate timings.',
    features: ['Video', 'Numbered list', 'Object entrances']
  }
];

function initialIndex() {
  const index = examples.findIndex(example => `#${example.slide.id}` === location.hash);
  return Math.max(0, index);
}

export function DemoGallery() {
  const [cue, setCue] = useState(() => ({ index: initialIndex(), now: Date.now(), serial: 0, hidden: new Set<string>(),
    transition: undefined as Live['slideTransition'] }));
  const example = examples[cue.index];
  const slide = { ...example.slide, layers: example.slide.layers.map(layer => ({ ...layer, visible: !cue.hidden.has(layer.id) })) };
  const live: Live = {
    cue: null, slides: slide, message: '', blackout: false, background: null, media: null,
    mediaStartedAt: 0, slideStartedAt: cue.now, slideTransition: cue.transition
  };

  function take(index: number) {
    const next = examples[index];
    const effect = next.slide.transition!;
    const now = Math.max(cue.now + 1, Date.now());
    const serial = cue.serial + 1;
    history.replaceState(null, '', `#${next.slide.id}`);
    setCue({
      index, now, serial, hidden: new Set(),
      transition: index !== cue.index && effect.effect !== 'cut' ? {
        sequence: serial, effect: effect.effect, durationMs: effect.durationMs,
        startedAt: now, outgoing: slide, outgoingStartedAt: cue.now
      } : undefined
    });
  }

  const toggle = (id: string) => setCue(previous => {
    const hidden = new Set(previous.hidden);
    if (hidden.has(id)) hidden.delete(id); else hidden.add(id);
    return { ...previous, hidden };
  });

  return <div className="demo-page">
    <header className="topbar">
      <a className="brand" href="/operator"><span className="brand-mark"><Clapperboard size={19} /></span>KoaPresents</a>
      <div className="top-actions"><a href="/operator">Operator console</a></div>
    </header>
    <main className="demo-shell">
      <div className="demo-title">
        <h1>Slide demos</h1>
        <p>Switch examples to see transitions, replay a cue, or hide individual layers. This gallery is separate from the live show.</p>
      </div>
      <div className="demo-workspace">
        <section className="demo-player" aria-label="Slide preview">
          <div className="audience-frame"><TransitioningSlide live={live} serverTime={cue.now} assetUrl={assetUrl} /></div>
          <div className="demo-transport">
            <button aria-label="Previous demo" disabled={cue.index === 0} onClick={() => take(cue.index - 1)}><ArrowLeft size={17} /></button>
            <button onClick={() => take(cue.index)}><RotateCcw size={15} /> Replay cue</button>
            <button aria-label="Next demo" disabled={cue.index === examples.length - 1} onClick={() => take(cue.index + 1)}><ArrowRight size={17} /></button>
          </div>
        </section>
        <aside className="demo-inspector">
          <h2>{example.slide.name}</h2>
          <p>{example.summary}</p>
          <ul className="demo-features">{example.features.map(feature => <li key={feature}>{feature}</li>)}</ul>
          <h3><Layers size={16} /> Layers</h3>
          <ul className="demo-layer-list">{[...slide.layers].reverse().map(layer => <li key={layer.id}>
            <button aria-pressed={layer.visible} aria-label={`${layer.visible ? 'Hide' : 'Show'} ${layer.label}`} onClick={() => toggle(layer.id)}>
              {layer.visible ? <Eye size={15} /> : <EyeOff size={15} />}<span>{layer.label}</span>
            </button>
          </li>)}</ul>
        </aside>
      </div>
      <nav className="demo-examples" aria-label="Examples">
        {examples.map(({ slide }, index) => <button key={slide.id} aria-label={slide.name} aria-pressed={index === cue.index} onClick={() => take(index)}>
          <Artwork slide={slide} assetUrl={assetUrl} /><span>{slide.name}</span>
        </button>)}
      </nav>
    </main>
  </div>;
}
