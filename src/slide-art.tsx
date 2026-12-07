/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { embedVideoUrl } from './media-source.js';
import { SlideChart, SlideShape, SlideTable } from './slide-objects.js';
import { fontAlias, type Asset, type Fill, type Font, type Slide, type TextFormat } from './model.js';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/dm-sans/wght-italic.css';
import '@fontsource-variable/source-serif-4';
import '@fontsource-variable/source-serif-4/wght-italic.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/400-italic.css';
import '@fontsource/ibm-plex-mono/700.css';
import '@fontsource/ibm-plex-mono/700-italic.css';

const fontFamilies: Record<string, string> = {
  system: 'system-ui, sans-serif',
  sans: '"DM Sans Variable", sans-serif',
  serif: '"Source Serif 4 Variable", Georgia, serif',
  mono: '"IBM Plex Mono", monospace'
};
export const fontFamily = (font: string) => fontFamilies[font] ?? `"${fontAlias(font)}", sans-serif`;

export function FontStyles({ fonts }: { fonts: Font[] }) {
  return <>{fonts.map(font => <link key={font.id} rel="stylesheet" href={`/fonts/${font.id}/css`} />)}</>;
}

function textStyle(format: TextFormat): CSSProperties {
  return {
    fontFamily: fontFamily(format.font ?? 'system'), fontSize: `${format.size ?? 4}cqw`,
    color: format.color, fontWeight: format.bold ? 700 : 400, fontStyle: format.italic ? 'italic' : undefined,
    lineHeight: format.lineHeight,
    textDecoration: format.underline ? 'underline' : undefined, textAlign: format.align
  };
}

function fillStyle(fill: Fill): CSSProperties {
  return fill.kind === 'solid' ? { backgroundColor: fill.color } :
    { backgroundImage: `linear-gradient(${fill.angle}deg, ${fill.from}, ${fill.to})` };
}

export type AssetUrl = (id: string) => string;
const libraryAsset: AssetUrl = id => `/media/${id}`;

export function Playback({ assetId, startedAt, loop = true, fit = 'contain', className, assetUrl = libraryAsset }: {
  assetId: string; startedAt: number; loop?: boolean; fit?: 'contain' | 'cover'; className?: string; assetUrl?: AssetUrl;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  function synchronize(video: HTMLVideoElement) {
    const elapsed = Math.max(0, (Date.now() - startedAt) / 1000);
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    video.currentTime = loop ? elapsed % video.duration : Math.min(elapsed, video.duration);
  }
  useEffect(() => {
    const video = ref.current;
    if (!video || video.readyState < 1) return;
    synchronize(video);
    if (loop || video.currentTime < video.duration) void video.play().catch(() => {});
  }, [assetId, startedAt, loop]);
  return <video ref={ref} className={className} src={assetUrl(assetId)} style={{ objectFit: fit }}
    muted loop={loop} autoPlay playsInline onLoadedMetadata={event => synchronize(event.currentTarget)} />;
}

export function VideoAsset({ assetId, asset, startedAt, loop = true, fit = 'contain', className, assetUrl = libraryAsset, preview = false, controls = false }: {
  assetId: string; asset?: Asset; startedAt?: number; loop?: boolean; fit?: 'contain' | 'cover'; className?: string;
  assetUrl?: AssetUrl; preview?: boolean; controls?: boolean;
}) {
  const source = asset?.source;
  if (source && source.kind !== 'url') {
    return preview ? <div className="linked-video-placeholder">{asset.name}</div> :
      <iframe key={`${assetId}:${startedAt ?? 0}`} className={className} title={asset.name} src={embedVideoUrl(source, loop)} allow="autoplay; fullscreen"
        sandbox="allow-scripts allow-same-origin allow-presentation" referrerPolicy="strict-origin-when-cross-origin" />;
  }
  const url = source?.url ?? assetUrl(assetId);
  if (preview || controls) {
    return preview && source ? <div className="linked-video-placeholder">{asset.name}</div> :
      <video className={className} src={url} muted playsInline controls={controls} preload="metadata"
        aria-label={asset?.name} style={{ objectFit: fit }} />;
  }
  return <Playback key={`${assetId}:${startedAt ?? 0}`} assetId={assetId} assetUrl={() => url} startedAt={startedAt ?? 0}
    loop={loop} fit={fit} className={className} />;
}

function SlideText({ layer }: { layer: Extract<Slide['layers'][number], { kind: 'text' }> }) {
  const List = layer.format.list === 'number' ? 'ol' : 'ul';
  return <div className="art-layer-text-content" data-vertical={layer.format.vertical} style={textStyle(layer.format)}>
    {layer.format.list ? <List>{layer.text.split('\n').filter(line => line.trim()).map((line, index) =>
      <li key={index}>{line}</li>)}</List> : layer.text}
  </div>;
}

export function SlideArtworkContent({ slide, startedAt, preview = false, serverTime, assetUrl = libraryAsset, assets }: {
  slide: Slide; startedAt?: number; preview?: boolean; serverTime?: number; assetUrl?: AssetUrl; assets?: Asset[];
}) {
  const [elapsed] = useState(() => startedAt === undefined || serverTime === undefined ? 0 : Math.max(0, serverTime - startedAt));
  const entranceStyle = (layer: Slide['layers'][number]): CSSProperties | undefined =>
    layer.entrance && !preview && serverTime !== undefined ? {
      '--object-delay': `${layer.entrance.delayMs - elapsed}ms`,
      '--object-duration': `${layer.entrance.durationMs}ms`,
      '--object-opacity': layer.opacity / 100
    } as CSSProperties : undefined;
  return <div className="slide-overlay">
    {slide.layers.filter(layer => layer.visible && layer.opacity > 0).map(layer => <div key={layer.id}
      className={`art-layer art-layer-${layer.kind}`} data-entrance={!preview && serverTime !== undefined ? layer.entrance?.effect : undefined}
      style={{
        left: `${layer.x}%`, top: `${layer.y}%`, width: `${layer.width}%`, height: `${layer.height}%`,
        opacity: layer.opacity / 100, rotate: layer.rotation ? `${layer.rotation}deg` : undefined, ...(layer.kind === 'fill' ? fillStyle(layer.fill) : {}), ...entranceStyle(layer)
      }}>
      {layer.kind === 'text' && <SlideText layer={layer} />}
      {layer.kind === 'shape' && <SlideShape layer={layer} />}
      {layer.kind === 'table' && <SlideTable layer={layer} />}
      {layer.kind === 'chart' && <SlideChart layer={layer} />}
      {layer.kind === 'image' && layer.assetId && <img src={assetUrl(layer.assetId)} alt={layer.alt} style={{ objectFit: layer.fit }} />}
      {layer.kind === 'video' && layer.assetId && <VideoAsset assetId={layer.assetId}
        asset={assets?.find(asset => asset.id === layer.assetId)} startedAt={startedAt} fit={layer.fit}
        loop={layer.loop} assetUrl={assetUrl} preview={preview} />}
    </div>)}
  </div>;
}

export function Artwork({ slide, assetUrl, assets }: { slide: Slide; assetUrl?: AssetUrl; assets?: Asset[] }) {
  return <div className="artwork"><SlideArtworkContent slide={slide} assetUrl={assetUrl} assets={assets} preview /></div>;
}
