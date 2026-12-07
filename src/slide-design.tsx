/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Bold, Eye, EyeOff, ImagePlus, Italic, Trash2, Type, Underline } from 'lucide-react';
import { alignments, fonts, fontLabels, shapes, type Asset, type Font, type Slide, type SlideLayer, type TextFormat } from './model.js';

function Numeric({ label, value, min, max, step = 1, set }: {
  label: string; value: number; min: number; max: number; step?: number | 'any'; set: (value: number) => void;
}) {
  return <label>{label}<input type="number" min={min} max={max} step={step} value={value}
    onChange={event => {
      const value = event.currentTarget.valueAsNumber;
      if (Number.isFinite(value)) set(Math.min(max, Math.max(min, value)));
    }} /></label>;
}

function AssetSelect({ value, kind, assets, set }: {
  value: string | null; kind: 'image' | 'video'; assets: Asset[]; set: (id: string | null) => void;
}) {
  return <label>{kind === 'image' ? 'Layer image' : 'Layer video'}<select value={value ?? ''} onChange={event => set(event.target.value || null)}>
    <option value="">Choose from the media library</option>
    {assets.filter(asset => asset.mime.startsWith(kind + '/')).map(asset => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
  </select></label>;
}

function Formatting({ value, set, defaultSize, defaultBold, defaultColor, defaultAlign, library }: {
  value: TextFormat; set: (value: TextFormat) => void; defaultSize: number;
  defaultBold?: boolean; defaultColor: string; defaultAlign: typeof alignments[number]; library: Font[];
}) {
  return <div className="formatting">
    <div className="format-toolbar" role="group" aria-label="Formatting commands">
      {([
        ['bold', 'Bold', <Bold size={16} />],
        ['italic', 'Italic', <Italic size={16} />],
        ['underline', 'Underline', <Underline size={16} />]
      ] as const).map(([key, label, icon]) => {
        const active = value[key] ?? (key === 'bold' && Boolean(defaultBold));
        return <button key={key} type="button" title={label} aria-label={label} aria-pressed={active}
          onClick={() => set({ ...value, [key]: !active })}>{icon}</button>;
      })}
      <button type="button" onClick={() => set({})}>Reset formatting</button>
    </div>
    <div className="design-fields">
      <label>Font<select value={value.font ?? 'system'} onChange={e => set({ ...value, font: e.target.value as TextFormat['font'] })}>
        {fonts.map(font => <option key={font} value={font}>{fontLabels[font]}</option>)}
        {library.map(font => <option key={font.id} value={font.id}>{font.family}</option>)}
      </select></label>
      <Numeric label="Size (% of slide width)" value={value.size ?? defaultSize} min={1} max={25} step={0.05} set={size => set({ ...value, size })} />
      <label>Text color<input type="color" value={value.color ?? defaultColor} onChange={e => set({ ...value, color: e.target.value })} /></label>
      <label>Text alignment<select value={value.align ?? defaultAlign} onChange={e => set({ ...value, align: e.target.value as typeof alignments[number] })}>
        {alignments.map(align => <option key={align} value={align}>{align[0].toUpperCase() + align.slice(1)}</option>)}
      </select></label>
      <label>List style<select value={value.list ?? ''} onChange={e => set({ ...value, list: (e.target.value || undefined) as TextFormat['list'] })}>
        <option value="">None</option><option value="bullet">Bullets</option><option value="number">Numbered</option>
      </select></label>
      <label>Vertical alignment<select value={value.vertical ?? 'top'} onChange={e => set({ ...value, vertical: e.target.value as TextFormat['vertical'] })}>
        <option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option>
      </select></label>
      <Numeric label="Line spacing" value={value.lineHeight ?? 1.15} min={0.8} max={3} step={0.05} set={lineHeight => set({ ...value, lineHeight })} />
    </div>
  </div>;
}

const kindLabels = { text: 'Text', image: 'Image', video: 'Video', fill: 'Fill', shape: 'Shape', table: 'Table', chart: 'Chart' } as const;
const contentKinds = Object.keys(kindLabels) as SlideLayer['kind'][];
type Geometry = Pick<SlideLayer, 'id' | 'label' | 'x' | 'y' | 'width' | 'height' | 'opacity' | 'visible' | 'rotation' | 'entrance'>;

function content(kind: SlideLayer['kind'], geometry: Geometry): SlideLayer {
  const { id, label, x, y, width, height, opacity, visible, rotation, entrance } = geometry;
  const box = { id, label, x, y, width, height, opacity, visible, rotation, entrance };
  switch (kind) {
    case 'text': return { ...box, kind, text: 'New text', format: {} };
    case 'image': return { ...box, kind, assetId: null, fit: 'contain', alt: '' };
    case 'video': return { ...box, kind, assetId: null, fit: 'contain', loop: true };
    case 'fill': return { ...box, kind, fill: { kind: 'solid', color: '#4b4274' } };
    case 'shape': return { ...box, kind, shape: 'rectangle', color: '#a99bff', outline: null };
    case 'table': return { ...box, kind, cells: 'Item\tValue\nFirst\t12\nSecond\t20', header: true, accent: '#42366e' };
    case 'chart': return { ...box, kind, series: 'First\t12\nSecond\t20\nThird\t16', accent: '#a99bff' };
  }
}

function TableEditor({ value, set }: { value: string; set: (value: string) => void }) {
  const rows = value.split('\n').slice(0, 12).map(row => row.split('\t').slice(0, 8));
  const columns = Math.max(1, ...rows.map(row => row.length));
  const grid = rows.map(row => Array.from({ length: columns }, (_, index) => row[index] ?? ''));
  const save = (next: string[][]) => set(next.map(row => row.join('\t')).join('\n'));
  return <div className="slide-table-editor">
    <div className="slide-table-inputs" role="group" aria-label="Table cells">
      {grid.map((row, rowIndex) => <div key={rowIndex} style={{ gridTemplateColumns: `repeat(${columns}, minmax(85px, 1fr))` }}>
        {row.map((cell, colIndex) => <input key={colIndex} aria-label={`Row ${rowIndex + 1}, column ${colIndex + 1}`}
          value={cell} maxLength={40} onChange={e => save(grid.map((row, r) => row.map((content, c) =>
            r === rowIndex && c === colIndex ? e.target.value.replace(/[\t\r\n]/g, ' ') : content)))} />)}
      </div>)}
    </div>
    <div className="format-toolbar">
      <button type="button" disabled={rows.length >= 12} onClick={() => save([...grid, Array(columns).fill('')])}>Add row</button>
      <button type="button" disabled={columns >= 8} onClick={() => save(grid.map(row => [...row, '']))}>Add column</button>
      <button type="button" disabled={rows.length <= 1} onClick={() => save(grid.slice(0, -1))}>Remove last row</button>
      <button type="button" disabled={columns <= 1} onClick={() => save(grid.map(row => row.slice(0, -1)))}>Remove last column</button>
    </div>
    <details><summary>Paste tab-separated cells</summary>
      <label>Table data<textarea rows={3} maxLength={4000} value={value} onChange={event => set(event.target.value.replace(/\r\n?/g, '\n'))} /></label>
    </details>
  </div>;
}

export function SlideDesign({ slide, assets, fontLibrary, selected, select, setLayers, newId, upload }: {
  slide: Slide; assets: Asset[]; fontLibrary: Font[]; selected: string | undefined; select: (id: string | undefined) => void;
  setLayers: (layers: SlideLayer[]) => void; newId: () => string; upload: (file: File) => Promise<Asset>;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const layers = slide.layers;
  const layer = layers.find(item => item.id === selected);
  const update = (next: SlideLayer) => setLayers(layers.map(item => item.id === next.id ? next : item));

  function add(kind: SlideLayer['kind']) {
    const sameKind = layers.filter(item => item.kind === kind).length;
    const next = content(kind, {
      id: newId(), label: `${kindLabels[kind]} ${sameKind + 1}`, x: 12, y: 24,
      width: 76, height: kind === 'text' ? 24 : 48, opacity: 100, visible: true
    });
    setLayers([...layers, next]);
    select(next.id);
  }

  function reorder(index: number, offset: 1 | -1) {
    const next = [...layers];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setLayers(next);
  }

  function uploadControl(current: Extract<SlideLayer, { kind: 'image' | 'video' }>): ReactNode {
    return <label className="inline-upload">Upload layer {current.kind}<input type="file" disabled={uploading}
      accept={current.kind === 'image' ? 'image/jpeg,image/png,image/gif,image/webp' : 'video/mp4,video/webm'} onChange={async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setError(''); setUploading(true);
        try { update({ ...current, assetId: (await upload(file)).id }); }
        catch (cause) { setError((cause as Error).message); }
        finally { setUploading(false); }
      }} /></label>;
  }

  return <div className="slide-design" inert={uploading} aria-busy={uploading}>
    <fieldset><legend>Slide layers</legend>
      <div className="format-toolbar">
        {contentKinds.map(kind => <button key={kind} type="button" disabled={layers.length >= 64} onClick={() => add(kind)}>
          {kind === 'text' ? <Type size={15} /> : kind === 'image' ? <ImagePlus size={15} /> : null} Add {kind} layer
        </button>)}
      </div>
      <ul className="design-layer-list">
        {[...layers].reverse().map((item, displayIndex) => {
          const index = layers.length - displayIndex - 1;
          return <li key={item.id}>
            <button type="button" className="layer-select" aria-pressed={selected === item.id} onClick={() => select(item.id)}>
              <span>{item.label}</span><small>{kindLabels[item.kind]}</small>
            </button>
            <button type="button" aria-label={`${item.visible ? 'Hide' : 'Show'} ${item.label}`} onClick={() => update({ ...item, visible: !item.visible })}>
              {item.visible ? <Eye size={14} /> : <EyeOff size={14} />}</button>
            <button type="button" disabled={index === layers.length - 1} aria-label={`Move ${item.label} forward`} onClick={() => reorder(index, 1)}><ArrowUp size={14} /></button>
            <button type="button" disabled={index === 0} aria-label={`Move ${item.label} backward`} onClick={() => reorder(index, -1)}><ArrowDown size={14} /></button>
            <button type="button" aria-label={`Remove ${item.label}`} onClick={() => {
              setLayers(layers.filter(entry => entry.id !== item.id));
              if (selected === item.id) select(undefined);
            }}><Trash2 size={14} /></button>
          </li>;
        })}
      </ul>
      {layer && <div className="layer-inspector">
        <div className="design-fields">
          <label>Layer name<input required maxLength={120} value={layer.label} onChange={e => update({ ...layer, label: e.target.value })} /></label>
          <label>Content type<select value={layer.kind} onChange={e => {
            const kind = e.target.value as SlideLayer['kind'];
            if (confirm('Replace the contents of this box?')) update(content(kind, layer));
          }}>{contentKinds.map(kind => <option key={kind} value={kind}>{kindLabels[kind]}</option>)}</select></label>
        </div>
        {layer.kind === 'text' && <>
          <label>Layer text<textarea rows={3} maxLength={5000} value={layer.text} onChange={e => update({ ...layer, text: e.target.value })} /></label>
          <Formatting value={layer.format} set={format => update({ ...layer, format })} defaultSize={4} defaultColor="#ecedf3"
            defaultAlign="left" library={fontLibrary} />
        </>}
        {(layer.kind === 'image' || layer.kind === 'video') && <>
          <AssetSelect kind={layer.kind} value={layer.assetId} assets={assets} set={assetId => update({ ...layer, assetId })} />
          {uploadControl(layer)}
          {layer.kind === 'image' ? <label>Image description<input value={layer.alt} maxLength={300}
            onChange={e => update({ ...layer, alt: e.target.value })} /></label> :
            <label className="loop-choice"><input type="checkbox" checked={layer.loop} onChange={e => update({ ...layer, loop: e.target.checked })} /> Loop video</label>}
          <label>{kindLabels[layer.kind]} fit<select value={layer.fit} onChange={e => update({ ...layer, fit: e.target.value as typeof layer.fit })}>
            <option value="contain">Contain</option><option value="cover">Cover</option>
          </select></label>
        </>}
        {layer.kind === 'fill' && <div className="design-fields">
          <label>Fill type<select value={layer.fill.kind} onChange={e => update({ ...layer,
            fill: e.target.value === 'solid' ? { kind: 'solid', color: '#4b4274' } : { kind: 'gradient', from: '#171228', to: '#644faf', angle: 135 }
          })}><option value="solid">Solid color</option><option value="gradient">Gradient</option></select></label>
          {layer.fill.kind === 'solid' ? <label>Fill color<input type="color" value={layer.fill.color}
            onChange={e => update({ ...layer, fill: { kind: 'solid', color: e.target.value } })} /></label> : (() => {
              const fill = layer.fill;
              return <>
                <label>Gradient start<input type="color" value={fill.from} onChange={e => update({ ...layer, fill: { ...fill, from: e.target.value } })} /></label>
                <label>Gradient end<input type="color" value={fill.to} onChange={e => update({ ...layer, fill: { ...fill, to: e.target.value } })} /></label>
                <Numeric label="Gradient angle (°)" min={0} max={360} value={fill.angle} set={angle => update({ ...layer, fill: { ...fill, angle } })} />
              </>;
            })()}
        </div>}
        {layer.kind === 'shape' && <div className="design-fields">
          <label>Shape<select value={layer.shape} onChange={e => update({ ...layer, shape: e.target.value as typeof layer.shape })}>
            {shapes.map(shape => <option key={shape} value={shape}>{shape[0].toUpperCase() + shape.slice(1)}</option>)}
          </select></label>
          <label>Shape color<input type="color" value={layer.color} onChange={e => update({ ...layer, color: e.target.value })} /></label>
          {(['rectangle', 'rounded', 'ellipse'] as const).some(shape => shape === layer.shape) && <>
            <label className="loop-choice"><input type="checkbox" checked={layer.outline !== null}
              onChange={e => update({ ...layer, outline: e.target.checked ? '#ffffff' : null })} /> Outline</label>
            {layer.outline && <label>Outline color<input type="color" value={layer.outline} onChange={e => update({ ...layer, outline: e.target.value })} /></label>}
          </>}
        </div>}
        {layer.kind === 'table' && <>
          <TableEditor value={layer.cells} set={cells => update({ ...layer, cells })} />
          <div className="design-fields">
            <label className="loop-choice"><input type="checkbox" checked={layer.header} onChange={e => update({ ...layer, header: e.target.checked })} /> Header row</label>
            {layer.header && <label>Header color<input type="color" value={layer.accent} onChange={e => update({ ...layer, accent: e.target.value })} /></label>}
          </div>
        </>}
        {layer.kind === 'chart' && <>
          <label>Chart data (label, value per line)<textarea rows={4} maxLength={2000} value={layer.series}
            onChange={e => update({ ...layer, series: e.target.value })} /></label>
          <label>Bar color<input type="color" value={layer.accent} onChange={e => update({ ...layer, accent: e.target.value })} /></label>
        </>}
        <div className="format-toolbar">
          <button type="button" disabled={layers.length >= 64} onClick={() => {
            const copy = { ...layer, id: newId(), label: (layer.label.slice(0, 115) + ' copy'), x: Math.min(99, layer.x + 3), y: Math.min(99, layer.y + 3) };
            setLayers([...layers, copy]); select(copy.id);
          }}>Duplicate layer</button>
          <button type="button" onClick={() => update({ ...layer, x: 0, y: 0, width: 100, height: 100 })}>Fit slide</button>
        </div>
        <div className="design-fields">
          <label>Align to slide<select value="" onChange={e => {
            const positions: Record<string, Partial<Pick<SlideLayer, 'x' | 'y'>>> = {
              left: { x: 0 }, center: { x: (100 - layer.width) / 2 }, right: { x: 100 - layer.width },
              top: { y: 0 }, middle: { y: (100 - layer.height) / 2 }, bottom: { y: 100 - layer.height }
            };
            update({ ...layer, ...positions[e.target.value] });
          }}>
            <option value="" disabled>Choose alignment</option>
            <option value="left">Left edge</option><option value="center">Horizontal center</option><option value="right">Right edge</option>
            <option value="top">Top edge</option><option value="middle">Vertical center</option><option value="bottom">Bottom edge</option>
          </select></label>
          <Numeric label="Rotation (°)" min={-180} max={180} value={layer.rotation ?? 0} set={rotation => update({ ...layer, rotation })} />
        </div>
        <fieldset><legend>On cue</legend>
          <div className="design-fields">
            <label>Entrance<select value={layer.entrance?.effect ?? ''} onChange={e => {
              const effect = e.target.value as 'fade' | 'rise' | '';
              update({ ...layer, entrance: effect ? { delayMs: 0, durationMs: 400, ...layer.entrance, effect } : undefined });
            }}>
              <option value="">None</option><option value="fade">Fade in</option><option value="rise">Rise in</option>
            </select></label>
            {layer.entrance && <>
              <Numeric label="Entrance delay (ms)" value={layer.entrance.delayMs} min={0} max={5000} set={delayMs =>
                update({ ...layer, entrance: { ...layer.entrance!, delayMs } })} />
              <Numeric label="Entrance duration (ms)" value={layer.entrance.durationMs} min={100} max={3000} set={durationMs =>
                update({ ...layer, entrance: { ...layer.entrance!, durationMs } })} />
            </>}
          </div>
        </fieldset>
        <div className="design-fields">
          {([['x', 'Left (%)', 0], ['y', 'Top (%)', 0], ['width', 'Width (%)', 1],
            ['height', 'Height (%)', 1], ['opacity', 'Opacity (%)', 0]] as const).map(([key, label, min]) =>
            <Numeric key={key} label={label} min={min} max={100} step="any" value={layer[key]} set={value => update({ ...layer, [key]: value })} />)}
        </div>
      </div>}
    </fieldset>
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
