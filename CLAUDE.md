# toki-clips

Daily promo videos for Toki games. `README.md` explains the pipeline, `DAILY.md` is the guide for
the scheduled daily run, `RECORDING.md` is the contract a game's recording mode follows.

## Rules that are not obvious from the code

- **Never put API keys in the repository** or in commands that print them. ElevenLabs works through
  the cloud proxy (network secret); scripts re-run themselves with `NODE_USE_ENV_PROXY=1`
  (`src/util.mjs`) because Node's own fetch ignores the proxy otherwise, and must not send an
  `xi-api-key` header themselves (the proxy only adds the key when none is sent).
- Paid calls are cached in `runs/cache` by their inputs: re-rendering after a failed check costs
  nothing. Keep it that way for any new paid call, and add its credits to `ledger` (`src/eleven.mjs`).
- `history.json` is the memory of the rotation and the budget. Only `src/finish.mjs` writes it.
  The daily run commits it to `main`.
- The voice is chosen once (`config.json` → `voice`, currently Charlie). Do not change it without
  the owner.
- Only true claims in scripts: what is visible in the footage or in the game's description.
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
- `stats.json` (the channel's numbers) is written only by `src/stats.mjs`. The YouTube key is a
  network secret for `youtube.googleapis.com`, like the ElevenLabs one: never in the repository.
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
- No model names in commits, code or pull requests.
