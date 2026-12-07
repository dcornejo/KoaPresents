/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import type { SlideLayer } from './model.js';

export const layoutNames = ['Cover', 'Two columns', 'Image and text'] as const;
type Layout = typeof layoutNames[number];

export function layoutLayers(layout: Layout, id: () => string): SlideLayer[] {
  const geometry = (label: string, x: number, y: number, width: number, height: number) =>
    ({ id: id(), label, x, y, width, height, visible: true, opacity: 100 });
  const text = (label: string, content: string, x: number, y: number, w: number, h: number, size: number, bold = false): SlideLayer =>
    ({ ...geometry(label, x, y, w, h), kind: 'text', text: content, format: { size, bold } });
  switch (layout) {
    case 'Cover':
      return [
        { ...geometry('Backdrop', 0, 0, 100, 100), kind: 'fill', fill: { kind: 'gradient', angle: 135, from: '#18203a', to: '#493470' } },
        text('Headline', 'Your headline', 10, 32, 80, 23, 8, true),
        text('Subtitle', 'Add a subtitle', 10, 57, 80, 15, 4)
      ];
    case 'Two columns':
      return [
        text('Heading', 'Add a heading', 8, 9, 84, 17, 6, true),
        text('Left column', 'Add text', 8, 33, 39, 55, 4),
        text('Right column', 'Add text', 53, 33, 39, 55, 4)
      ];
    case 'Image and text':
      return [
        text('Heading', 'Add a heading', 8, 9, 84, 17, 6, true),
        { ...geometry('Image', 8, 33, 42, 55), kind: 'image', assetId: null, fit: 'cover', alt: '' },
        text('Text', 'Add text', 55, 33, 37, 55, 4)
      ];
  }
}
