# toki-clips

Daily promo videos for Toki games and one long video a week. `README.md` explains the pipeline, `DAILY.md` is the guide for
the scheduled daily run, `LONG.md` for the weekly one, `RECORDING.md` is the contract a game's recording mode follows.

## Rules that are not obvious from the code

- **Never put API keys in the repository** or in commands that print them. ElevenLabs works through
  the cloud proxy (network secret); scripts re-run themselves with `NODE_USE_ENV_PROXY=1`
  (`src/util.mjs`) because Node's own fetch ignores the proxy otherwise, and must not send an
  `xi-api-key` header themselves (the proxy only adds the key when none is sent).
- Paid calls are cached in `runs/cache` by their inputs: re-rendering after a failed check costs
  nothing. Keep it that way for any new paid call, and add its credits to `ledger` (`src/eleven.mjs`).
- `history.json` is the memory of the rotation and the budget. Only `src/finish.mjs` writes it.
  The daily run commits it to `main`.
- The voice is `config.json` → `voice` (Charlie). The optimizer may switch it to another of
  `voiceCandidates` or change its delivery (`playbook.json` → `voice`), but only as a block of 7+
  days, never alternating from video to video: there is one Toki voice at a time.
- **The optimizer** (`OPTIMIZER.md`, daily) learns from the Shorts' numbers and changes
  `playbook.json` (game and format weights, videos per day, publish times, length, script and
  music rules, experiments) and, when needed, the pipeline's code, on its own (the owner decided
  this on 2026-12-08). Bounds it cannot cross are in `src/playbook.mjs` → `BOUNDS` and `check()`;
  do not loosen them without the owner. Its goal: reach (views, subscribers) and visits to
  playtoki.app count the same (the owner's decision, 2026-12-22), so one experiment is always about visits.
- Branches: `main` is the owner's baseline, `auto` the live branch (daily runs check it out and
  push `history.json` there; the optimizer merges `main` into it every day), `outbox` holds only
  today's videos for the upload task, `claims` says which video a run is making right now
  (`src/claim.mjs`: two runs must never make the same one).
- **The opening second** is chosen from three (`src/opening.mjs`, DAILY.md "The opening second"), and `produce` refuses one that is
  nearly still while the footage has livelier ones. In `qa.json`, `advice` marks checks that never fail a video: `ok: false`
  keeps a finished video off YouTube, so only put something there that must not be published.
- Instagram is paused (the owner's decision, 2026-12-22). The safe areas in `src/qa.mjs` still cover Reels: keep them.
- The drawing kit (`film/requirements.txt`) installs in the background (`film/install-kit.sh`); code that needs it calls
  `waitForKit()`. Installed inside `setup.sh` it most likely ran into the command timeout: showpieces were left out silently.
- DeepSub is not filmed (the owner's decision, 2026-12-08).
- Only true claims in scripts: what is visible in the footage or in the game's description. "I made" goes with what is
  different in this game, never with a known idea alone (DAILY.md step 4; a viewer called the Sketchy title a lie, 20 Dec 2026).
- The videos are told by the games' maker in the first person ("I made a game where..."), end on
  a question for the comments and have no end card: the gameplay runs to the last frame under
  the link panel. The owner chose this (2026-12-01); do not go back to a third-person host or a
  full-screen card without them.
- The edit keeps one continuous take of footage per beat of the script (`src/edit.mjs`). Do not
  bring back shuffled one-second windows, or transitions that move the picture sideways or shrink
  it: for a few frames they show the background, which looked like black flashes at every cut.
- The look is calm on purpose (the owner asked for "cleaner", 2026-12-01): one-line captions low
  in the frame, no tilted or bouncing text, no flashes, small differences in framing, quiet sound
  effects. Do not add decoration back.
- Text positions in `remotion/Clip.tsx` (captions, hook, cards, question bubble, link panel) are
  checked against the YouTube Shorts / Instagram Reels interface areas in `src/qa.mjs` (`UNSAFE`,
  `textBoxes`). Move both together.
- All shell commands share one memory limit. Do not render (Remotion) while several recordings
  run, and keep Remotion's frame cache capped (`offthreadVideoCacheSizeInBytes`).
- Recording uses software WebGL (SwiftShader): ~0.1-0.25 s per frame. A day's footage takes
  5-15 minutes. Do not try to speed it up by recording in real time: the virtual clock is what
  makes the footage smooth.
- Game repositories: never push to their `main`. Recording modes go in through pull requests;
  `games.json` → `ref` names the branch to build until they are merged.
- **Showpieces** (`SHOWPIECE.md`, format `showpiece`) are the exception to the rules about voice, first
  person, question, end card and calm look (the owner's decision, 2026-12-18). He wants a different,
  newly invented film every time: never turn the format into a template, never loosen
  `originality()` in `src/ideas.mjs` to get a film through.
- **The weekly long video** (`LONG.md`, `src/long.mjs`, `film/long.py`; the owner's wish, 2026-12-18) is landscape and is
  the only place with links people can click: links under Shorts are dead, a Short only leads to a normal video ("Related
  video"). Every long video therefore links each game it shows. `long.json` is its memory (written by `long.mjs finish`
  only), the branch `longbox` holds the newest one for the upload task. The same rules on truth and on not repeating oneself.
- X: one post a week, made with the long video and posted by the upload task (the owner's decision, 2026-12-18).
- A game with `by` in `games.json` is not the owner's: no "I made" in its videos.
- No model names in commits, code or pull requests.
