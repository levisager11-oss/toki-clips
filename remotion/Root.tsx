import React from 'react';
import { Composition } from 'remotion';
import { Clip, H, W, type Props } from './Clip';

const blank: Props = {
  fps: 60, duration: 5, segs: [], caps: [], cards: [], hook: null, badge: null,
  end: { start: 2.5, title: 'Game', url: 'playtoki.app', line1: 'Play free on', line2: 'playtoki.app' },
  audio: { voPieces: [], musicVol: 0.5, duckVol: 0.15, duck: [], sfx: [] }, watermark: true,
};

export const Root: React.FC = () => (
  <Composition id="Clip" component={Clip} width={W} height={H} fps={60} durationInFrames={300} defaultProps={blank}
    calculateMetadata={({ props }) => ({ fps: props.fps, durationInFrames: Math.round(props.duration * props.fps) })} />
);
