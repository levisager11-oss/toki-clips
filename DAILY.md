# The daily run

What a scheduled session does each day (about 15:30 Swiss time). Follow it step by step.
Every command runs from the `toki-clips` folder. Times: recording ~10 min, rendering ~5 min.

The goal: one finished vertical video (1080x1920, 60 fps, 15-25 s) about one Toki game (on
Sundays a montage), uploaded to the Drive folder "Toki Clips" with a .json next to it, and the
video recorded in `history.json`, committed and pushed to `main`.

**Never give up without uploading something.** If a step fails, fix it if you can; if not, take
the best version you have, upload it, and write what went wrong into the problems (step 8).

## 0. Set up

```bash
bash setup.sh
```

It installs the pipeline's packages and checks that the game repositories are next to this
folder. If a game's repository is missing, run `node src/prepare.mjs --clone` (public ones) or
attach it with the add_repo tool; a game that still cannot be found is skipped today (step 2).

## 1. Choose

```bash
node src/pick.mjs
```

Writes `runs/<date>/plan.json`: the game (or games), format, scenes, seed and why. Do not
override the choice unless a rule in `src/pick.mjs` is broken. If it says today's video is
already done (exit code 3), stop here and report that.

## 2. Build and record

```bash
node src/prepare.mjs --run runs/<date>
node src/shoot.mjs --run runs/<date>
```

`prepare` checks out each game's `ref` from `games.json` and builds it. `shoot` records every
clip in the plan (virtual time, so the footage is always smooth) and writes contact sheets to
`runs/<date>/look/`.

If a game fails to build or record (`plan.json` → `clips[].ok` is false): note it with
`node src/finish.mjs --skip <slug> --date <date> --why "<reason>"`, then pick again with
`node src/pick.mjs --skip <slug>` and go back to step 2. For a montage, just leave that game out
if at least 3 games worked.

## 3. Look at the footage

Open every image in `runs/<date>/look/` with the Read tool. Note what actually happens and
when: what is on screen at which second, the most striking moments, anything ugly (empty
frames, glitches) to avoid. Read the game's `description` in `plan.json` and each clip's `about`.

## 4. Write the script

Write `runs/<date>/script.json`:

```json
{
  "hook": "THE CITY BUILDS ITSELF",
  "beats": [
    { "say": "[excited] You draw the roads... and the city builds itself!", "scene": 0, "at": 34 },
    { "say": "Houses, shops, skyscrapers, popping up everywhere.", "scene": 0 },
    { "say": "[whispers] Then the sun goes down... [excited] and it all lights up!", "scene": 1 },
    { "say": "[excited] Blocktown. Play free on playtoki.app!" }
  ],
  "music_prompt": "Upbeat modern electronic pop instrumental for a city-building game ad: ...",
  "music_mood": "upbeat",
  "youtube_title": "You draw the roads. The city builds itself 🏙️ #Shorts",
  "description": "Two or three sentences of what the video shows.\n\n<Game> is ... Free, no download.\n▶ Play: https://playtoki.app/game/<slug>\n\n#tag #tag #browsergames #indiegame #Shorts",
  "instagram_caption": "Hook line with one emoji\n\nTwo sentences.\n\n🎮 Play free on playtoki.app (link in bio)\n\n#tag #tag #browsergames #indiegame"
}
```

Rules:
- **English, punchy, spoken like a channel host.** Short sentences. The plan's `brief` says what
  the format wants and `words` gives the word range for all beats together.
- **Open on the payoff.** Most viewers decide in the first second whether to swipe, and the
  first two Shorts lost 65-75% of them there. The first shot is the most impressive thing in
  today's footage: the grown town, the full board, the biggest combo, the closest finish. Never
  the empty start of a round, a menu or a loading screen. Find it on the contact sheet and put
  it on the first beat with `"scene"` and `"at"` (seconds into that scene's footage, as printed
  on the sheet). Without `"at"` the edit leans towards late footage, which is only a guess.
- **Hook** (one line under the gameplay in the first 1.3-2.6 s, while the first beat is
  spoken): **one line, at most 26 letters**, a curiosity gap or a bold claim the first shot
  proves at a glance ("THE CITY BUILDS ITSELF", not "THIS CARD GAME FIGHTS BACK"). The first
  beat says the same idea out loud. Never open with the game's name: nobody in the feed knows
  it yet. The name belongs in the call to action.
- **Only true claims.** Everything said must be visible in today's footage or in the game's
  description. No numbers you cannot back up ("1 million players"), no "best game ever", no
  features the game does not have. The game is free on Toki: "play free" is fine.
- **Audio tags** (Eleven v4) set the delivery per beat: `[excited]`, `[whispers]`, `[laughs]`,
  `[curious]`, `[sarcastic]`, `[gasps]`, `[sighs]`, `[mischievously]`, `[impressed]`. Match them to
  the moment (whisper before a reveal, laugh at a funny moment). One or two per beat at most.
- **`scene`** on a beat shows that scene's footage while it is spoken (the scene numbers in
  `plan.json` → `shoot`). Put the most striking footage on the first beat.
- **The last beat is the call to action** and is spoken over the end card: for one game
  `"[excited] <Game>. Play free on playtoki.app!"`, for the montage `"All free on playtoki.app!"`.
- **three-reasons:** three middle beats with `"card": "<max 4 words>"`, e.g. `"card": "It builds itself"`.
- **montage:** one beat per game in the order of `plan.json` → `shoot`, each about one short line,
  with `"game": "<slug>"` so that game is on screen while its line is spoken.
- **Music prompt:** instrumental only, the game's `mood` and `music` from `plan.json`, the energy
  of the format (best-moments: driving with an early drop; hook-voiceover: lighter, room for the
  voice; fast-forward: building, accelerating; montage: upbeat, varied). Name the genre,
  instruments, tempo and "clean ending, no vocals". Never name real artists or songs.
- **Post texts:** `youtube_title` (under 70 letters, ends with `#Shorts`, the hook idea, at most
  one emoji), `description` (what the video shows, one line about the game, the game's link,
  4-6 hashtags), `instagram_caption` (same idea, "link in bio" instead of a link, since Instagram
  captions have no clickable links). Same truth rule as the voiceover.
- Different from the last videos: look at the last 10 entries in `history.json` and do not repeat
  their hook or opening line.

## 5. Make the video

```bash
node src/produce.mjs --run runs/<date>
```

Voice (the Toki voice in `config.json`), the edit, music of exactly the video's length, render
and loudness. If it says the voiceover is too long, shorten the beats and run it again.
If the month's budget is used up it makes the free version (no voice, captions only, music from
`assets/music`) and says so in `produce.json` → `problems`. That is expected, not an error.

## 6. Check it yourself

```bash
node src/qa.mjs --run runs/<date>
```

Then **look** at `runs/<date>/qa/frames.jpg`, `qa/safe-zones.jpg` and `qa/wave.png` with the
Read tool and check, beyond what `qa.json` says:
- the first frame is sharp and already shows the payoff (would you stop scrolling for it with
  the sound off?), and the one-line hook is readable and inside the frame;
- captions are big, readable, never cut off, never on top of the hook, and sit outside the red
  areas in `safe-zones.jpg` (red = where YouTube / Instagram put their buttons and text);
- the Toki logo + @playtokiapp is small in the top left on every gameplay frame;
- cuts land on different shots (no two neighbouring frames nearly the same, no black or empty
  frames);
- the end card shows the Toki logo, "Play <game> free on" and "playtoki.app", fully visible;
- `qa.json`: voice at least 10 dB above the music, loudness about -14 LUFS, the transcript
  matches the script.

If something is off, fix the cause (script, `script.json` → `clipOrder`, a beat's `scene`, or the
code) and run steps 5-6 again. **At most 2 retries.** Count them in `script.json` → `"retries"`.
After that, keep the best version and list what is still wrong in `script.json` → `"problems"`.

## 7. Upload and record

```bash
node src/finish.mjs --run runs/<date>
```

Writes `<date>_<slug>_<format>.json`, uploads it and the video to "Toki Clips" in Drive, and adds
the video to `history.json` (cost, problems, Drive link).

If the upload fails (`upload-result.json` → `error`, usually `TOKI_DRIVE_UPLOAD_URL` is not set;
see `drive/SETUP.md`), the video is not in Drive. Say so clearly at the top of the report. Do not
try the Google Drive connector: it cannot carry a video.

## 8. Commit

```bash
git add history.json && git commit -m "Video for <date>: <game>, <format>" && git push origin HEAD:main
```

Only `history.json` (and code you fixed) goes into git; `runs/` is ignored. If the push is
rejected, `git pull --rebase origin main` and push again.

## 9. Report

End with a short summary: game, format, hook, length, cost, Drive link, and any problems.
