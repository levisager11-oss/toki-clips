# toki-clips

Makes one vertical promo video a day (YouTube Shorts / Instagram Reels, 1080x1920, 60 fps,
15-25 s) about a game on [Toki](https://playtoki.app), and puts it in the Google Drive folder
"Toki Clips". A scheduled Claude Code session in the cloud runs it every day; `DAILY.md` is its
step-by-step guide.

## How a video is made

```
pick ──> prepare ──> shoot ──> (Claude writes script.json) ──> produce ──> qa ──> finish
rules     build the    record the    looks at the footage,        voice, edit,    checks    upload,
          games        game in its   writes hook, lines, music    music, render   + frames  history
                       recording     prompt
                       mode
```

| Step | File | What it does |
| --- | --- | --- |
| pick | `src/pick.mjs` | Chooses game, format, scenes and seed by the rotation rules (below). |
| prepare | `src/prepare.mjs` | Checks out each game's `ref` from `games.json` and builds it. |
| shoot | `src/shoot.mjs`, `src/record.mjs` | Films the game in its recording mode with Playwright and headless Chromium, frame by frame on a virtual clock (`src/vt-shim.js`), so the footage is perfectly smooth at 60 fps however slow software rendering is. Writes contact sheets to look at. |
| script | written by the daily session | `script.json`: hook, beats (lines with Eleven v4 audio tags), music prompt. |
| produce | `src/produce.mjs`, `src/edit.mjs`, `remotion/` | Voice (ElevenLabs Eleven v4, with word timings), the edit (cuts on the beats, punch-ins, transitions, captions word by word, hook, reason cards, sound effects, ducking), music from Eleven Music at exactly the video's length, render with Remotion, loudness to -14 LUFS. |
| qa | `src/qa.mjs` | Format, length, bitrate, black or frozen picture, loudness, voice vs music, a transcript compared with the script, safe zones, the end card's QR code scanned off the last frame, and frame sheets for a person (or Claude) to look at. |
| finish | `src/finish.mjs`, `src/upload.mjs` | Writes `<date>_<slug>_<format>.json`, uploads it and the video to Drive, adds the video to `history.json`. |

**End card:** the big `playtoki.app` pill for phone viewers, plus a QR code to the game's page
for people watching on a TV or computer (about 30% of Shorts watch time), who can point their phone
at the screen. The QR is built in `src/edit.mjs` (`qrFor`) and drawn in `remotion/Clip.tsx` (`QrTile`).

**Why Remotion for the edit:** animated captions, punch-ins, transitions and the end card are
plain React and CSS, timed to the exact frame, rendered by headless Chrome. ffmpeg alone would
mean hand-written filter graphs for every animation. ffmpeg still does the heavy lifting around
it (recording to H.264, loudness, checks).

## Formats

`src/formats.mjs`: `best-moments` (fast cuts on the music), `hook-voiceover` (longer shots, the
host talks), `fast-forward` (one run recorded at x4), `three-reasons` (numbered cards),
`montage` (Sundays: 4-5 games, about 4 s each, "All free on playtoki.app").

## Rotation rules (`src/pick.mjs`)

- Every game gets a video once before any game repeats (a "round"; a new game joins the round).
- Never the same game + scene + format within 60 days.
- Never the same format as the day before. Sundays are montages.
- A game whose recording mode fails is skipped that day and noted in `history.json` → `skipped`.

## Adding a game

1. Give the game a recording mode: `RECORDING.md` says what it has to do.
2. Add an entry to `games.json` (format in `RECORDING.md`), and add the game's repository to the
   cloud environment's repositories so the daily session has it.
3. Test: `node src/prepare.mjs --game <slug>`, `node src/record.mjs --game <slug> --scene 0 --seconds 6 --out runs/test`.

## Money

ElevenLabs Starter plan (about 6.49 USD a month incl. tax, 40,000 credits, no overage possible).
A video uses about 110 credits of voice, 12.5 credits per second of music and a few for the
transcript check: about 350-450 credits, about 0.06-0.07 USD. Every video's credits and USD
(credits x plan price / plan credits) go into `history.json`; `src/budget.mjs` stops paid calls
when the month's videos would pass 10 USD, the account runs low on credits, or shows any overage.
Then the video is made with the free fallback: no voice, captions only, music from `assets/music`.

## Keys and settings

- ElevenLabs: a **network secret** on the cloud environment for `api.elevenlabs.io` (header
  `xi-api-key`). The proxy adds it to requests; the code never sees the key. Locally,
  `ELEVENLABS_API_KEY`.
- Drive: `TOKI_DRIVE_UPLOAD_URL`, the address of the Apps Script in `drive/Code.gs` deployed as a
  web app in the owner's Google account (`drive/SETUP.md`). It is required: the Google Drive
  connector cannot carry a video (a few MB per call at most), and scheduled sessions have no
  connectors anyway.
- `config.json`: the Toki voice, the budget, the Drive folder, video settings.

## Running by hand

```bash
bash setup.sh
node src/pick.mjs                  # or --game blocktown --format three-reasons
node src/prepare.mjs --run runs/<date>
node src/shoot.mjs --run runs/<date>
# write runs/<date>/script.json (see DAILY.md)
node src/produce.mjs --run runs/<date>
node src/qa.mjs --run runs/<date>
node src/finish.mjs --run runs/<date>
```
