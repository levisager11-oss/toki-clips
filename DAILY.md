# The daily run

What a scheduled session does, up to three times a day (about 12:56, 13:56 and 14:56 Swiss
time): each run makes the **next** of the day's videos (`playbook.json` → `videosPerDay`). Follow
it step by step. Every command runs from the `toki-clips` folder, checked out on the branch
`auto` (the live branch: the daily optimizer, OPTIMIZER.md, keeps `playbook.json` there).
Times: recording ~10 min, rendering ~5 min; a showpiece takes about an hour and may still be running when the
next run starts. That is fine: `pick` claims its video (step 1), so the next run makes another one.

The goal: one finished vertical video (1080x1920, 60 fps, the length in `plan.json` → `playbook.seconds`) about one Toki game (the
first video on Sundays is a montage), told by its maker in the first person so that people watch to the end, answer
the question in it and follow the channel. It is uploaded to the Drive folder "Toki Clips" with a
.json next to it and recorded in `history.json`, committed and pushed to `auto`.

**Never give up without uploading something.** If a step fails, fix it if you can; if not, take
the best version you have, upload it, and write what went wrong into the problems (step 8).

## 0. Set up

```bash
bash setup.sh
```

It starts the install of the showpieces' drawing kit in the background (that can take many minutes; `pick` waits for it
when a showpiece is due), installs the pipeline's packages and checks that the game repositories are next to this
folder. If a game's repository is missing, run `node src/prepare.mjs --clone-only` (clones the
public ones, builds nothing). A game still listed as MISSING is private. Only if you have the add_repo tool:
call it with the owner and name from its `repo` in `games.json` (read access is enough) and clone it next to
this folder. Without that tool, or if it refuses, do nothing: `pick` leaves games that are not here out by
itself. Do not search for another way in and do not note a skip for them.

## 1. Choose

```bash
node src/sync-history.mjs
node src/pick.mjs
```

Run `pick` with a command timeout of 10 minutes: on a day with a showpiece it may wait for the drawing kit. If it is cut off,
run it again; nothing is claimed while it waits.

`sync-history` first adds the videos that earlier runs recorded on other branches (when a run
could not push to `main`), so the rotation knows today's first video and does not pick its game
again. `pick` then chooses the next video of today and writes its `plan.json` into the run
folder it prints on the last line (`RUN FOLDER: runs/<date>` for the first video,
`runs/<date>-2` for the second). **In every step below, `runs/<date>` means that run folder.**
Do not override the choice unless a rule in `src/pick.mjs` is broken. `pick` also **claims** the
video (a small commit on the branch `claims`, `src/claim.mjs`), so that a run that starts while this
one is still working makes the next video and not the same one; picking again (`--skip`,
`--no-showpiece`) replaces this run's own claim. If it says it cannot write the claim, go on. The choice follows
`playbook.json` (game and format weights the optimizer learned), and `plan.json` also carries
what the optimizer wants from this video: `playbook` (target length and rules for the script),
`experiments` (the arms this video tests) and `publish` (its publish time). If it says there is nothing to do
(exit code 3: today's videos are done, or other runs are making them), stop here and report that.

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

Open every image in `runs/<date>/look/` with the Read tool: one frame a second, with the second
printed on it. Note what actually happens and when: what is on screen at which second, the most
striking moment (the payoff), what leads up to it, anything ugly (empty frames, glitches) to
avoid. `plan.json` → `clips[].moments` lists the big moments the game reported, with their
second. Read the game's `description` in `plan.json` and each clip's `about`.

**If `plan.json` -> `format` is `showpiece`:** go on in SHOWPIECE.md instead of steps 4 to 6 and come
back for step 7.

## 4. Write the script

A viewer in the feed owes the video nothing. It has to earn the first second, then the next
three, then the end. What earns them is a small story the picture tells and the voice only
points at: **something is about to happen, it happens, and the viewer is asked what they think.**
A list of features is an advert, and adverts get swiped.

Write `runs/<date>/script.json` (Instagram is paused since 22 Dec 2026, the owner's decision: no caption for it):

```json
{
  "hook": "I BUILT A MARBLE RACE GAME",
  "openings": [{ "scene": 2, "at": 18.6 }, { "scene": 1, "at": 13.5 }, { "scene": 1, "at": 9.2 }],
  "question": "What would you build?",
  "beats": [
    { "say": "[excited] I made a marble race where you build the track!", "scene": 2, "at": 18.6 },
    { "say": "Every piece goes where you want it.", "scene": 1, "at": 0.4, "until": 5.4 },
    { "say": "[mischievously] Then you let them go.", "scene": 1, "at": 5.7 },
    { "say": "Down the drop, through the hoop...", "scene": 1, "at": 8.8, "until": 12.4 },
    { "say": "[excited] and the first one home wins!", "scene": 1, "at": 13.5 },
    { "say": "[curious] What would you build?", "scene": 2, "at": 9.0, "ask": true },
    { "say": "[excited] Marble Yard is free on playtoki.app!" }
  ],
  "music_prompt": "Bright upbeat toy-box pop instrumental for a marble race: marimba, glockenspiel, plucked bass, light claps, 124 bpm, a lift at four seconds, clean ending, no vocals",
  "music_mood": "upbeat",
  "youtube_title": "I made a marble race where you build the track #Shorts",
  "description": "Two or three sentences of what the video shows.\n\n<Game> is ... Free, no download.\n▶ Play: https://playtoki.app/game/<slug>\n\n#tag #tag #browsergames #indiegame #Shorts",
  "pinned_comment": "What would you build first: a loop, a jump or a giant funnel?"
}
```

### The playbook and the experiments come first

The optimizer learns from every Short what keeps viewers and brings subscribers, and puts it in
`plan.json`:

- **`playbook.seconds`**: the target length of the finished video. Pick the number of words for
  it (about 2.5 spoken words a second, minus the first second and the call to action); it takes
  the place of the format's `words` where they differ.
- **`playbook.rules`** and **`playbook.music`**: lessons from the numbers. Follow them. Where one
  differs from the advice in this guide, the rule wins.
- **`experiments`**: each is a deliberate test with one arm chosen for this video. Do exactly
  what its `instruction` says, even where this guide or your own taste says otherwise, and keep
  everything else as usual, so the test measures only that one thing. (`params` are read by the
  code; nothing to do for you.) `finish.mjs` records the arms.

Nothing in the playbook or an experiment can override these: only true claims, the maker in the
first person, the question near the end, the call to action with `playtoki.app`, the safe areas
of step 6.

### Who is talking

- **The maker, in the first person.** The owner made these games and this is their channel: "I made a
  game where...", "I added...", "my favourite part". Never a host selling a product ("this game
  has...", "you can enjoy..."). English, spoken, short sentences, the way you would show a
  friend something you built. The plan's `brief` says what the format wants and `words` gives
  the word range for all beats together.
- **A game with `by` in `plan.json` → `games`** was made by somebody else: never "I made" or "my game". Say
  "there is a game on Toki where..." or "a friend of Toki built...", in the text, the title and the description too.
- **Only true claims.** Everything said must be visible in today's footage or in the game's
  description. "I made" is true; how long it took, how hard it was, how many people play it are
  things you do not know, so never say them. No "best game ever", no features the game does not
  have. The game is free on Toki: "it's free" is fine.
- **Claim the game, never the idea.** Many of the games are the owner's own take on something everybody knows (draw and
  guess, a shedding card game, a property board game, tower defense). "I made" plus only that known idea sounds as if he
  had invented it: under "I made a drawing game where everyone guesses" (Sketchy, 20 Dec 2026) a viewer called him a liar.
  So where the title, the voice, the description or the caption says "I made" / "I built", the same sentence says what is
  different in this one, and the footage shows it: "I made a drawing game where the ink fades", "I made a tower defense
  game in a notebook". The hook has little room: there the difference alone is best ("THE INK FADES WHILE I DRAW"). Never
  "new idea", "never seen before" or "I invented", and never name the other game. This also holds inside an experiment
  arm that asks for "I made".

### Every line points at its picture

- **Each beat names its footage:** `"scene"` (the scene numbers in `plan.json` → `shoot`) and
  `"at"`, the second on that scene's contact sheet where the beat's picture starts. The footage
  then plays on from there, unbroken, while the line is spoken, so what is said is what is
  seen. Check every beat against the sheet: if the line says "through the hoop", the hoop is on
  screen in those seconds.
- **`"until"`** (optional) squeezes a longer stretch into the beat: `"at": 0.4, "until": 5.4`
  shows those five seconds faster, in the time the line takes. Use it for build-ups (a track
  being laid, a city growing); leave it out where the moment should play at its real speed.
- **Tell it in the order it happens.** After the opening, beats on the same scene move forward
  in time. Jumping back and forth breaks cause and effect and is the fastest way to lose a
  viewer who was following the marble.
- A beat without `"at"` continues where the beat before it stopped (same scene) or gets the
  liveliest unseen stretch (new scene). That is a guess: the check in step 6 lists such beats.

### The shape

1. **Open on the payoff** (beat 1, its `"at"` on the most impressive second of the day: the
   swirl in the funnel, the grown town, the closest finish). Most viewers decide in the first
   second, and the first two Shorts lost 65-75% of them there. Never the empty start of a
   round, a menu or a loading screen. The line says in the first person what this is: "I made a
   marble race where you build the track!" Which second it is, is decided in "The opening second" below.
2. **Hook** (on screen during beat 1): **at most 26 letters**, shown big on two lines. The same
   idea as beat 1, as a claim the first shot proves or a question it raises ("I BUILT A MARBLE
   RACE GAME", "THE CITY BUILDS ITSELF"). Never the game's name: nobody in the feed knows it
   yet. The name belongs in the call to action.
3. **How it gets there** (2 to 4 beats): go back to the start and let it build to the payoff,
   one visible step per beat. Leave something open until the last of them ("...and the first
   one home wins!"). Write three versions of this middle and keep the one where every line
   could be understood with the picture alone.
4. **The question** (the beat before last, `"ask": true`, and `"question"`): one question a
   viewer can answer in a few words without having played ("What would you build?", "Loop or
   jump?", "Would you have survived that?"). `"question"` is what the speech bubble shows, **at
   most 34 letters**; the beat says the same words. It stays on screen to the last frame.
   Not "what do you think?" and not a quiz about the game.
5. **The call to action** (last beat, spoken while the link and the QR code slide in over the
   gameplay, which keeps running): one short sentence with the game's name and
   `playtoki.app`, e.g. `"[excited] <Game> is free on playtoki.app!"`; for the montage
   `"[excited] They're all free on playtoki.app!"`. No "link in bio", no "subscribe". When `plan.json` → `cta` is
   `"link"`, follow the instruction of that experiment instead: the line sends the viewer to the video linked under the
   Short, and the panel does the same (the address stays on it).

### The opening second

Most viewers swipe in the first second, and "stayed to watch" is what goes with reach. The Hub Short of 22 Dec 2026 opened
on three seconds in which hardly anything moved, with the hook on top of the passengers it was about. So the opening is
chosen from three, for every video, before step 5:

1. Put three different openings into `script.json` → `openings` (`scene`, `at`; for a montage `game`, `at`): from the contact
   sheets and `plan.json` → `clips[].moments`, seconds in which something big happens at once. Different moments, not the
   same one half a second later.
2. `node src/opening.mjs --run runs/<date>` and look at `look/openings.jpg` with the Read tool: each row is one opening at
   0, 0.3, 0.6 and 1 second, with the hook drawn where it will sit.
3. Take the row a stranger without sound would stop for: something large is already happening in the first picture, it
   clearly changes until the last one, and one look is enough to see what it is. A picture of small things on a large empty
   ground loses, however pretty the game is.
4. **The hook never covers what it talks about.** If it does, set `"hook_at": "high"` (the outline on the sheet shows the
   place; not for a montage) or take another row. Nor may the hook name something the first second does not show.
5. Write the choice into the first beat's `scene` and `at`. A **fast-forward** has no `at`: write `"opening": { "at": s }`; the
   video then shows that second first (1.2 s) and runs from the start after it.

`produce` refuses an opening that is nearly still when the footage has livelier seconds, before anything is paid for. If you
are sure this one is stronger to look at, write why in `script.json` → `"opening_ok"`.

### The rest

- **Audio tags** (Eleven v4) set the delivery per beat: `[excited]`, `[whispers]`, `[laughs]`,
  `[curious]`, `[sarcastic]`, `[gasps]`, `[sighs]`, `[mischievously]`, `[impressed]`. Match them to
  the moment (whisper before a reveal, laugh at a funny moment). One per beat, two at most.
- **three-reasons:** three middle beats with `"card": "<max 4 words>"`, e.g. `"card": "It builds itself"`,
  each on footage that shows that thing.
- **montage:** one beat per game in the order of `plan.json` → `shoot`, each about one short line,
  with `"game": "<slug>"` and `"at"`, so that game's best second is on screen while its line is
  spoken. The question asks which one they would play first.
- **fast-forward:** after its opening second the whole recording plays through once, so beats need no `"at"`. Read off
  the sheet what is on screen when each line is spoken and react to that.
- **Music prompt:** instrumental only, the game's `mood` and `music` from `plan.json`, the energy
  of the format (best-moments: driving with an early lift; hook-voiceover: lighter, room for the
  voice; fast-forward: building, accelerating; montage: upbeat, varied). Name the genre,
  instruments, tempo and "clean ending, no vocals". Never name real artists or songs.
- **Post texts:** `youtube_title` (under 70 letters, ends with `#Shorts`, the hook idea in the
  first person with what is different in this game, the question if it fits, at most one emoji), `description` (what the video shows,
  one line about the game, the game's link, 4-6 hashtags), `pinned_comment`
  (the question again, a little more concrete, for the owner to post and pin under the video:
  the first comment is the hardest one to get). Same truth rule as the voiceover.
- Different from the last videos: look at the last 10 entries in `history.json` and do not repeat
  their hook, opening line or question.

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
  the sound off?), and the hook is big, readable, inside the frame and not on top of what it talks about;
- a line `WEAK` in the output of `qa` is advice (it does not fail the video): fix it if a retry is left;
- **every frame shows what its caption says** (the frames are taken a moment after each cut):
  if the caption reads "through the hoop" and there is no hoop, fix that beat's `"at"`;
- the story can be followed with the sound off: each shot leads to the next, nothing jumps back;
- captions are one calm line low in the picture, readable, never cut off, never on top of the
  hook, and sit outside the red areas in `safe-zones.jpg` (red = where YouTube / Instagram put
  their buttons and text); the picture looks tidy: nothing tilted, flashing or piled up;
- the Toki logo + @playtokiapp is small in the top left on every frame;
- no black, empty or blurred frames anywhere, including right at the cuts;
- the ending: the gameplay is still moving and sharp, the question bubble is at the top, the
  panel shows the QR code, "Play <game> free" and "playtoki.app", fully visible;
- `qa.json`: voice at least 10 dB above the music, loudness about -14 LUFS, the transcript
  matches the script.

If something is off, fix the cause (the script, a beat's `scene` / `at` / `until`, or the code) and run steps 5-6 again. **At most 2 retries.** Count them in `script.json` → `"retries"`.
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
git add history.json film/made && git commit -m "Video for <date>: <game>, <format>" && git pull --rebase origin auto && git push origin HEAD:auto
```

Only `history.json`, `film/made` (and code you fixed) goes into git; `runs/` is ignored. If the push is
rejected because `auto` moved on meanwhile, `git pull --rebase origin auto` and push again (both runs' videos belong in `history.json`). If pushing to
`auto` is not allowed at all, push the commit to this session's own branch instead
(`git push origin HEAD`): the next run's `sync-history` reads it from there. Say in the report
which branch it went to. Never push to `main` (the owner's baseline).

## 9. Report

End with a short summary: game, format, hook, question, length, cost, Drive link, the comment
to pin (`pinned_comment`), the experiment arms it tested, its publish time, and any problems.
