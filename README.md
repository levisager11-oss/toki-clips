# toki-clips

Makes one vertical promo video a day (YouTube Shorts / Instagram Reels, 1080x1920, 60 fps,
15-25 s) about a game on [Toki](https://playtoki.app), and puts it in the Google Drive folder
"Toki Clips". A scheduled Claude Code session in the cloud runs it every day; `DAILY.md` is its
step-by-step guide.

## How a video is made

```
stats ──> pick ──> prepare ──> shoot ──> (Claude writes script.json) ──> produce ──> qa ──> finish
numbers   rules     build the    record the    looks at the footage,        voice, edit,    checks    upload,
                    games        game in its   writes the story: hook,      music, render   + frames  history
                                 recording     lines placed on the
                                 mode          footage, question
```

| Step | File | What it does |
| --- | --- | --- |
| stats | `src/stats.mjs` | Reads views, likes, comments and subscribers of the posted Shorts from YouTube into `stats.json`. Skips itself when there is no key. |
| pick | `src/pick.mjs` | Chooses game, format, scenes and seed by the rotation rules (below), and adds what the numbers say so far (`plan.json` → `learn`). |
| prepare | `src/prepare.mjs` | Checks out each game's `ref` from `games.json` and builds it. |
| shoot | `src/shoot.mjs`, `src/record.mjs` | Films the game in its recording mode with Playwright and headless Chromium, frame by frame on a virtual clock (`src/vt-shim.js`), so the footage is perfectly smooth at 60 fps however slow software rendering is. Writes contact sheets (one frame a second) to look at. |
| script | written by the daily session | `script.json`: hook, beats (first-person lines with Eleven v4 audio tags, each placed on a second of the footage), the question for the comments, music prompt, post texts. |
| produce | `src/produce.mjs`, `src/edit.mjs`, `remotion/` | Voice (ElevenLabs Eleven v4, with word timings), the edit (below), music from Eleven Music at exactly the video's length, render with Remotion, loudness to -14 LUFS. |
| qa | `src/qa.mjs` | Format, length, bitrate, black or frozen picture, loudness, voice vs music, a transcript compared with the script, safe zones, every beat placed on footage, the question on screen, the QR code scanned off the last frame, and frame sheets for a person (or Claude) to look at. |
| finish | `src/finish.mjs`, `src/upload.mjs` | Writes `<date>_<slug>_<format>.json` (with the post texts and the comment to pin), uploads it and the video to Drive, adds the video to `history.json`. |

## The edit (`src/edit.mjs`, `remotion/Clip.tsx`)

The videos are told by the games' maker in the first person, as one small story: the payoff
first, how it got there, a question for the comments, the link. What keeps a viewer is being able
to follow what happens, so:

- **One continuous take per beat.** Each line of the script names its footage (`scene`, `at`,
  optionally `until` to show a longer stretch faster), and that footage plays unbroken while the
  line is spoken. What is said is what is seen, in the order it happened.
- **Pace comes from framing, not from shuffling.** A long take is cut into shots that only
  change the framing (wide, punched in). Time and place jump only between beats, marked by a
  sharp cut, a quick push in or a flash. Nothing moves the picture off its edges: a transition
  that shows the background for a few frames looks like a glitch.
- **Opening:** frame 1 is sharp and shows the payoff, with the hook big on two lines where the
  captions sit.
- **Ending:** no end card. The gameplay keeps running to the last frame while the question
  stays in a speech bubble at the top and a panel slides in with `playtoki.app` for phone viewers
  and a QR code to the game's page for people watching on a TV or computer (about 30% of Shorts
  watch time). A full-screen card is where viewers swipe; a video that is watched to its last
  frame, and loops, is ranked higher. The QR is built in `qrFor` and drawn in `EndPanel`.
- **A calm picture.** Captions are one line low in the frame, clear of the action, split into
  even lines ("you build / the track", never "you build the / track"), with the spoken word in
  yellow. Nothing is tilted or bounces, there are no flashes, framings differ only a little, and
  the few sound effects are quiet. The game is what the viewer should look at.
- Reason cards, music ducked under the voice.

**Why Remotion for the edit:** animated captions, punch-ins, transitions and the panel are
plain React and CSS, timed to the exact frame, rendered by headless Chrome. ffmpeg alone would
mean hand-written filter graphs for every animation. ffmpeg still does the heavy lifting around
it (recording to H.264, loudness, checks).

## Formats

`src/formats.mjs`: `best-moments` (one run, one payoff, little talk), `hook-voiceover` (longer
takes, the maker talks), `fast-forward` (one run recorded at x4), `three-reasons` ("3 things I put
in <game>", numbered cards), `montage` (Sundays: 4-5 games, about 4 s each, "which one would you
play first?").

## Rotation rules (`src/pick.mjs`)

- Every game gets a video once before any game repeats (a "round"; a new game joins the round).
- Never the same game + scene + format within 60 days.
- Never the same format as the day before. Sundays are montages.
- Among the formats a game has had equally often, the draw leans towards the ones whose Shorts
  get more views than the channel's usual (`stats.json`): at most twice as likely, at least half,
  and only once two videos of a format have been up for two days. No format is ever dropped.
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
- YouTube numbers: a **network secret** on the cloud environment for `youtube.googleapis.com`
  (header `X-Goog-Api-Key`) holding a YouTube Data API v3 key. To make one: Google Cloud console →
  a project → "APIs & Services" → enable "YouTube Data API v3" → "Credentials" → "Create
  credentials" → "API key", restricted to that API. It is free (the daily read uses about 4 of
  10,000 quota units) and only reads public numbers. Locally, `YOUTUBE_API_KEY`. Without it
  `src/stats.mjs` says so and the day's video is made as before. Uploads are matched to
  `history.json` by the title written for the video, then its hook, then the day it went up, so
  post each Short with its `youtube_title`.
- `config.json`: the Toki voice, the budget, the Drive folder, the YouTube handle, video settings.

## Running by hand

```bash
bash setup.sh
npm test                           # the edit's timeline, the stats, the rotation
node src/stats.mjs                 # the channel's numbers (skips itself without a key)
node src/pick.mjs                  # or --game blocktown --format three-reasons
node src/prepare.mjs --run runs/<date>
node src/shoot.mjs --run runs/<date>
# write runs/<date>/script.json (see DAILY.md)
node src/produce.mjs --run runs/<date>
node src/qa.mjs --run runs/<date>
node src/finish.mjs --run runs/<date>
```
