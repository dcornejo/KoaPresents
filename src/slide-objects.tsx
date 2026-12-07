/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import type { SlideLayer } from './model.js';

export function SlideShape({ layer }: { layer: Extract<SlideLayer, { kind: 'shape' }> }) {
  return <div aria-hidden="true" className={`slide-shape shape-${layer.shape}`} style={{
    backgroundColor: layer.color,
    borderColor: layer.outline ?? 'transparent'
  }} />;
}

export function SlideTable({ layer }: { layer: Extract<SlideLayer, { kind: 'table' }> }) {
  const rows = layer.cells.split('\n').slice(0, 12)
    .map(row => row.split('\t').slice(0, 8));
  if (!rows.length) return null;
  const columns = Math.max(...rows.map(row => row.length));

  return <table className="slide-table" aria-label={layer.label}>
    {layer.header && <thead style={{ background: layer.accent }}>{<tr>{Array.from({ length: columns }, (_, index) => <th key={index} scope="col">{rows[0][index] ?? ''}</th>)}</tr>}</thead>}
    <tbody>{rows.slice(layer.header ? 1 : 0).map((row, index) => <tr key={index}>
      {Array.from({ length: columns }, (_, index) => <td key={index}>{row[index] ?? ''}</td>)}
    </tr>)}</tbody>
  </table>;
}

export function SlideChart({ layer }: { layer: Extract<SlideLayer, { kind: 'chart' }> }) {
  const rows = layer.series.split('\n').slice(0, 12).flatMap(row => {
    const [label, raw] = row.split(row.includes('\t') ? '\t' : ',');
    if (!label?.trim() || !raw?.trim()) return [];
    const value = Number(raw);
    return Number.isFinite(value) ? [{ label, value }] : [];
  });
  if (!rows.length) return null;
  const scale = Math.max(1, ...rows.map(row => Math.abs(row.value)));
  const min = Math.min(0, ...rows.map(row => row.value / scale));
  const max = Math.max(0, ...rows.map(row => row.value / scale));
  const span = max - min || 1;
  const zero = -min / span * 100;
  return <figure className="slide-chart" aria-label={layer.label}>
    <ul>{rows.map(({ label, value }, index) => {
      const width = Math.abs(value / scale) / span * 100;
      return <li key={index}><span>{label}</span><div className="chart-track" aria-hidden="true">
        <i className="chart-baseline" style={{ left: `${zero}%` }} />
        <i className="chart-bar" style={{ left: `${value < 0 ? zero - width : zero}%`, width: `${width}%`, backgroundColor: layer.accent }} />
      </div><span>{value}</span></li>;
    })}</ul>
  </figure>;
}
