# Recording mode: what a game has to provide

toki-clips films each game in a **recording mode** that the game itself contains. Opening the
game with `?record=1&scene=<n>&seed=<number>` must show one scene playing by itself, with no
interface that does not belong in a video, ready to film within a few seconds.

## The contract

When the URL has `record=1`, the game sets up `window.__record`:

```js
window.__record = {
  ready: false,          // true once the scene is set up and the first picture is drawn
  canvas: canvasEl,      // the canvas to film; null to film the whole page (screenshots)
  scene: { id: 0, name: 'boomtown', about: 'one sentence: what happens on screen' },
  scenes: [ /* every scene, same shape */ ],
  moments: [],           // big moments as they happen: { t: secondsSinceReady, kind: 'crash', text: 'car spins out' }
  stats: {},             // optional numbers worth mentioning (score, population...)
};
```

Rules:

1. **Nothing changes without the parameter.** Normal players must get exactly the game they get
   today. Keep the recording code in its own file, loaded only when `record=1` is in the URL
   (a dynamic `import()` in bundled games, an `if` at start-up in plain ones).
2. **3 to 5 clearly different scenes** (different levels, mechanics, big moments). Each scene shows
   something interesting **within 2 seconds** of `ready` and keeps moving for at least 30 seconds
   (90 for a scene used fast-forwarded). No menus, title screens, tutorials or loading screens on
   camera.
3. **The seed varies the scene** (spawns, AI decisions, layout, camera) so it never looks the same
   twice, and the same seed always gives the same video: replace `Math.random` with a seeded
   generator in recording mode if the game uses it.
4. **The game plays itself**: an AI / bot / scripted inputs, and a camera that frames the action
   well in a **portrait 9:16 window (540x960 CSS pixels)**.
5. **Hide** menus, popups, toasts, tutorials, debug text, cursors and on-screen buttons. Keep HUD
   elements only if they make the moment clearer (a score counting up, a speedometer).
6. **Sound off** is fine: the video gets its own music and effects.
7. Time: toki-clips replaces `performance.now`, `Date`, timers and `requestAnimationFrame` with a
   virtual clock that only moves when it films a frame. Use them normally; do not read real time
   any other way. Never wait for user input. Push to `moments` with time measured from `ready`.
8. Capture: with `canvas` set, each frame is taken with `canvas.toDataURL()` right after the
   frame's `requestAnimationFrame` callbacks, so a WebGL canvas does not need
   `preserveDrawingBuffer`. A game drawn with page elements (DOM) sets `canvas: null` and is
   filmed with screenshots (slower).

## Adding a game

1. Add the recording mode to the game's repository (branch, pull request).
2. Add an entry to `games.json`:

```json
{
  "slug": "coastr",                       // as on playtoki.app/game/<slug>
  "title": "Coastr",
  "repo": "levisager11-oss/Coastr",
  "dir": "Coastr",                        // folder name next to toki-clips
  "ref": "main",                          // branch or tag that has the recording mode
  "build": ["npm ci", "npx vite build"],  // [] for games that need no build
  "record": {
    "serve": "game",                      // folder to serve (after the build)
    "page": "",                           // page inside it ('' = index.html)
    "fps": 60, "viewport": { "width": 540, "height": 960 }, "dpr": 2,
    "capture": "canvas",                  // or "screenshot"
    "scenes": 4,
    "fastForward": [0],                   // scenes that suit the fast-forward format
    "loadTimeout": 120
  },
  "description": "From the game's page on Toki.",
  "mood": "words for the script and the music",
  "music": "genre and instruments that fit the game"
}
```

3. Test it: `node src/prepare.mjs --game coastr`, then
   `node src/record.mjs --game coastr --scene 0 --seed 1 --seconds 6 --out runs/test`, and look at
   the frames (`node src/shoot.mjs` makes contact sheets).

## Games whose code cannot be changed: drivers

If a game cannot get a recording mode (for example only a compiled build is available), a
**driver** can stand in for it: `record.driver` names a script in `drivers/` that toki-clips
injects into the page before the game starts. It sets up `window.__record` itself and plays
the game with scripted input events, timed by the virtual clock (`setTimeout` and
`requestAnimationFrame` follow it). Recording-mode code inside the game is always better: use a
driver only when that is impossible.
