// The five video formats. `shot` is the range of shot lengths in seconds; the rest steers
// src/edit.mjs. `brief` is what the daily run reads before writing the script.
export const FORMATS = {
  'best-moments': {
    brief: 'Fast ad: the best moments of one game, cut hard to the music. Hook line, then 2 to 4 short punchy lines, then the call to action. Mostly music, little talk.',
    words: [25, 45],
    shot: [0.8, 1.4],
    transitions: ['whip', 'zoom', 'cut', 'flash', 'whip', 'slide'],
    zooms: [[1.0, 1.1], [1.12, 1.0], [1.04, 1.14], [1.1, 1.02]],
    punch: true,
    scenes: 3,
    clipSeconds: 22,
  },
  'hook-voiceover': {
    brief: 'Hook, then the host talks the viewer through what makes the game fun while the gameplay plays in longer shots. Conversational, 4 to 6 lines, then the call to action.',
    words: [40, 60],
    shot: [2.0, 3.4],
    transitions: ['cut', 'slide', 'cut', 'zoom'],
    zooms: [[1.0, 1.08], [1.08, 1.0], [1.02, 1.1]],
    punch: true,
    scenes: 2,
    clipSeconds: 30,
  },
  'fast-forward': {
    brief: 'One whole run of the game fast-forwarded (recorded at several times speed). Few words: a hook, one or two lines reacting to what happens, then the call to action.',
    words: [20, 35],
    shot: [30, 30], // one continuous shot
    continuous: true,
    transitions: ['cut'],
    zooms: [[1.0, 1.05], [1.05, 1.0]],
    punch: false,
    scenes: 1,
    timescale: 4,
    clipSeconds: 24, // 96 s of game time at x4
    badge: (o, end) => ({ text: `x${o.timescale ?? 4}`, start: 0.2, end }),
  },
  'three-reasons': {
    brief: '"3 reasons to play <game>": a hook, then three beats each with a short card text (max 4 words) and one spoken line, then the call to action. Each reason must be true and visible in the footage.',
    words: [40, 60],
    shot: [1.4, 2.4],
    transitions: ['whip', 'zoom', 'whip', 'slide'],
    zooms: [[1.0, 1.08], [1.08, 1.0]],
    punch: true,
    scenes: 3,
    clipSeconds: 24,
  },
  montage: {
    brief: 'Sunday montage of 4 to 5 Toki games, about 4 seconds each with the game name on screen. Hook, one short line per game (in the same order), then "All free on playtoki.app".',
    words: [30, 50],
    shot: [1.6, 2.2],
    transitions: ['whip', 'zoom', 'flash', 'slide'],
    zooms: [[1.0, 1.08], [1.08, 1.0]],
    punch: false,
    scenes: 1,
    clipSeconds: 10,
    endCard: 3.0,
    // Two shots per game, games in order; the label names the game.
    clipFor: (i, n, clips) => clips[Math.min(clips.length - 1, Math.floor((i / n) * clips.length))],
    label: (i, n, clip) => clip.title,
    cutsAt: (end, beats) => [],
  },
};

export const FORMAT_IDS = Object.keys(FORMATS);
