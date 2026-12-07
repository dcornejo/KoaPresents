/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState, type CSSProperties } from 'react';
import type { Asset, Live } from './model.js';
import { SlideArtworkContent, type AssetUrl } from './slide-art.js';

export function TransitioningSlide({ live, serverTime, assetUrl, assets }: { live: Live; serverTime: number; assetUrl?: AssetUrl; assets?: Asset[] }) {
  const transition = live.slideTransition;
  // Capture the initial offset once per cue so unrelated live commands cannot restart the animation.
  const [clock, setClock] = useState(() => ({ sequence: transition?.sequence, elapsed: offset() }));
  const [finished, setFinished] = useState<number>();
  function offset() {
    return transition ? Math.max(0, serverTime - transition.startedAt) : 0;
  }
  const elapsed = clock.sequence === transition?.sequence ? clock.elapsed : offset();
  if (clock.sequence !== transition?.sequence) setClock({ sequence: transition?.sequence, elapsed });

  const sequence = transition?.sequence;
  const remaining = (transition?.durationMs ?? 0) - elapsed;
  useEffect(() => {
    if (sequence === undefined || remaining <= 0) return;
    const timer = setTimeout(() => setFinished(sequence), remaining);
    return () => clearTimeout(timer);
  }, [sequence, remaining]);

  if (!live.slides) return null;
  const active = transition && sequence !== finished && remaining > 0 && !live.blackout ? transition : undefined;
  const style = active ? {
    '--cue-duration': `${active.durationMs}ms`,
    '--cue-delay': `-${elapsed}ms`
  } as CSSProperties : undefined;
  const key = (id: string, startedAt: number) => `${id}:${startedAt}`;

  return <div className="slide-transition" data-effect={active?.effect} style={style}>
    {active && <div className="cue-slide cue-outgoing" aria-hidden="true"
      key={key(active.outgoing.id, active.outgoingStartedAt)}>
      <SlideArtworkContent assets={assets} assetUrl={assetUrl} slide={active.outgoing} startedAt={active.outgoingStartedAt} />
    </div>}
    <div className="cue-slide cue-incoming" key={key(live.slides.id, live.slideStartedAt)}>
      <SlideArtworkContent assets={assets} assetUrl={assetUrl} slide={live.slides} startedAt={live.slideStartedAt} serverTime={serverTime} />
    </div>
  </div>;
}
