// The six video formats. `shot` is the range of shot lengths in seconds; the rest steers
// src/edit.mjs. `brief` is what the daily run reads before writing the script.
//
// Every beat of the script gets one continuous take of footage (src/edit.mjs). `shot` says how
// often a take changes framing (`zooms`: wide, a little closer...) and `transitions` what marks a
// jump in time or place between beats: 'cut' or 'zoom' (a short push in). The look is calm on
// purpose: no flashes, no big jumps in size, so the game is what the viewer looks at. Nothing
// here may move the picture off its edges: a frame that shows the background reads as a glitch.
export const FORMATS = {
  'best-moments': {
    brief: 'One run, one payoff. Open on the payoff for a second, then tell how it got there in 2 to 4 short first-person lines, in the order it happens on screen, and end on the payoff again or what comes after it. Mostly picture, little talk.',
    words: [28, 48],
    shot: [1.2, 2.0],
    transitions: ['cut', 'zoom', 'cut', 'cut'],
    zooms: [[1.0, 1.04], [1.12, 1.15], [1.04, 1.07], [1.14, 1.11]],
    punch: true,
    scenes: 3,
    clipSeconds: 22,
  },
  'hook-voiceover': {
    brief: 'The maker talks. Hook, then 4 to 6 conversational first-person lines about what I built and what happens when you play it, each over the footage that shows it, in longer takes.',
    words: [42, 62],
    shot: [2.2, 3.4],
    transitions: ['cut', 'zoom', 'cut', 'cut'],
    zooms: [[1.0, 1.05], [1.11, 1.14], [1.05, 1.0]],
    punch: true,
    scenes: 2,
    clipSeconds: 30,
  },
  'fast-forward': {
    brief: 'One whole run of the game fast-forwarded (recorded at several times speed). Few words: a hook that says what will have happened by the end, one or two first-person lines reacting to what is on screen at that moment, the question, the call to action.',
    words: [22, 38],
    shot: [30, 30], // one continuous shot
    continuous: true,
    transitions: ['cut'],
    zooms: [[1.0, 1.05]],
    punch: false,
    scenes: 1,
    timescale: 4,
    clipSeconds: 24, // 96 s of game time at x4
    badge: (o, end) => ({ text: `x${o.timescale ?? 4}`, start: 0.2, end }),
  },
  'three-reasons': {
    brief: '"3 things I put in <game>": a hook, then three beats each with a short card text (max 4 words) and one spoken first-person line, then the question and the call to action. Each thing must be true and on screen while it is said.',
    words: [42, 62],
    shot: [1.6, 2.6],
    transitions: ['zoom', 'cut', 'cut', 'zoom'],
    zooms: [[1.0, 1.05], [1.12, 1.15], [1.05, 1.0]],
    punch: true,
    scenes: 3,
    clipSeconds: 24,
  },
  // Invented and drawn for one day, never twice the same: SHOWPIECE.md. It has its own maker
  // (src/showpiece.mjs) and its own look, so nothing above (beats, captions, voice) applies.
  showpiece: {
    brief: 'A fast, fancy ad invented for this one video, drawn in code around real gameplay. No voice, few words. Follow SHOWPIECE.md instead of DAILY.md steps 4 to 6; plan.json -> idea has the starting card.',
    words: [8, 24],
    scenes: 3,
    cast: 3, // other games it may use next to the lead
    clipSeconds: 7,
    fps: 60,
    minDays: 2, // at most one every other day: it should stay an event (and costs the run more time)
    knobs: ['publish_time'], // the experiments that make sense for it; the others are about the voiced script
  },
  montage: {
    brief: 'Sunday montage of 4 to 5 Toki games I made, about 4 seconds each with the game name on screen. Hook, one short first-person line per game (in the same order), the question "which one would you play first?", then "All free on playtoki.app".',
    words: [32, 52],
    shot: [1.6, 2.4],
    transitions: ['zoom', 'cut', 'zoom', 'cut'],
    zooms: [[1.0, 1.05], [1.1, 1.13]],
    punch: false,
    scenes: 1,
    clipSeconds: 10,
    endCard: 3.0,
    // A beat names its game ("game": slug); one that does not takes the games in order.
    clipFor: (i, n, clips) => clips[Math.min(clips.length - 1, Math.floor((i / n) * clips.length))],
    label: (i, n, clip) => clip.title,
  },
};

export const FORMAT_IDS = Object.keys(FORMATS);
