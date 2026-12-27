# The daily optimizer run

What the scheduled optimizer session does once a day (about 12:17 Swiss time, after the dashboard
refresh at 11:30 and before the first video of the day). It learns from how the Shorts did and
changes how the next videos are made and posted. Nobody is watching: decide, finish, report.

**The owner (Levi) decided on 2026-12-08:** the optimizer works fully on its own. It may change
everything in `playbook.json` within the bounds of `src/playbook.mjs`, and the pipeline's own code
in this repository, and push both to the branch `auto` without asking. **Goal since 2026-12-22 (his decision): two halves
that count the same. Reach** (views, stayed to watch, share watched, new subscribers) **and visits to playtoki.app.** Until
then visits came later; in 15-21 Dec about 3,700 views brought 1 visitor from YouTube. Instagram is paused since the same day. Games are weighted by performance, but every game keeps its turn
(`games.maxGapDays`). He also freed: the video length, the publish times (any time 07:00-23:30),
the number of videos a day (1-3, within the ElevenLabs budget) and the style of voice and music.

## What can never change (not even with good numbers)

- Only true claims about a game (what the footage or the game's description shows). The maker
  speaks in the first person. Every video ends on a question and the call to action with
  `playtoki.app` (spoken or on the panel). Toki logo + @playtokiapp on every frame. Text stays outside the YouTube /
  Instagram interface areas (`src/qa.mjs`).
- Only real gameplay footage, no generated pictures or video.
- The budget: `config.json` → `budget` (USD 10 a month, ElevenLabs Starter credits) and the
  budget code in `src/budget.mjs`. Paid tools other than ElevenLabs: never.
- Never push to a game repository's `main`, never to this repository's `main` (that is the owner's
  baseline; the optimizer works on `auto`), never touch the branch `outbox`.
- Never post, delete or change anything on YouTube, X or Instagram. The optimizer only reads.
- `history.json` is only written by `src/finish.mjs` and `src/sync-history.mjs`.
- DeepSub is not filmed (the owner's decision).

## Branches

- `main`: the owner's baseline. Changes by hand (or in chats with the owner) land here.
- `auto`: the live branch. The daily video runs check it out, the optimizer commits `playbook.json`,
  `data/`, `OPTIMIZER_LOG.md` and its code changes to it. Each optimizer run first merges `main`
  into `auto`, so the owner's changes always arrive; where both changed the same lines, `main` wins.

## 0. Set up

```bash
cd /home/user && rm -rf toki-clips && git clone --single-branch --branch main https://github.com/levisager11-oss/toki-clips && cd toki-clips
git fetch origin +refs/heads/auto:refs/remotes/origin/auto 2>/dev/null; git checkout -B auto origin/auto 2>/dev/null || git checkout -B auto origin/main
git -c user.name="Toki optimizer" -c user.email="clips@playtoki.app" merge -X theirs --no-edit origin/main
bash setup.sh   # packages only; the game repositories are not needed unless you test a render
```

(The repository is attached with add_repo, push access, before cloning.)

## 1. Collect today's data

Into `data/snapshots/<today>/` (today in Europe/Zurich). From the Toki growth dashboard (artifact
slug `07225955-f4cf-41c9-88c2-6d97f485347b`): `db_get` each dataset, take the asset id (the 32
characters after `/_blob/` in `source.url`), `read_asset` it and save the CSV text exactly:

| dataset | file |
|---|---|
| `datasets/yt_shorts` | `yt_shorts.csv` |
| `datasets/followers` | `followers.csv` |
| `datasets/daily` | `daily.csv` |
| `datasets/x_posts` | `x_posts.csv` |
| `datasets/referrers` | `referrers.csv` |

If the dataset's `updated.at` is older than 30 hours, the refresh failed today: still save it, but
say so in the report and make no decisions that rest on fresh numbers (experiments keep running).

From Google Drive, folder "Toki Clips" (`1zGGOTBfXdiAB2OvyVZ1EHExeWCVg2Kxd`): every
`*_youtube-plan.json` of the last 14 days not yet in `data/plans/` → `data/plans/<same name>`
(read_file_content; remove markdown escapes like `\_`). They hold the real publish times.

Optional, for context: Supabase (project `oygszctxhkubofspywzr`, SELECT only) game starts of the
last 28 days, `select g.slug, d.day, d.plays from public.game_days d join public.games g on
g.id = d.game_id where d.day >= current_date - 28` → `plays.csv`.

## 2. Analyse

```bash
node src/sync-history.mjs     # all videos, wherever their runs pushed history.json
node src/analyze.mjs          # data/report.md + data/report.json
```

Read `data/report.md` completely. Also read `OPTIMIZER_LOG.md` (your earlier decisions: do not
undo yesterday's change on today's noise) and `playbook.json` → `findings`.

How to read it: a Short counts from 48 hours after publishing; its views are YouTube's "48 hour
views" (the same age for every Short; older rows without them fall back to the snapshot nearest
48 hours). `ret 3s / mid / end` is the audience retention curve: the share of views still watching
at 3 seconds, half-way and the end (over 100 % = rewatches). It shows where a video loses people:
a low `ret_3s` means the hook or the first shot, a big drop from `ret_3s` to `ret_mid` means the
middle drags. Use it to choose the next experiment and to understand a verdict (each experiment
lists its arms' retention), not as the score. "Traffic to playtoki.app" shows how many visitors
YouTube and X sent each day and YouTube visitors per 1,000 views (links under Shorts are dead: the way to the site is the Short's "related video", a long video whose
description has links, see LONG.md and `long.json`): report it every day, with all visitors of the last 7 days against the 7 before; it is half
of the goal. YouTube's app does not always say where a visitor came from, so a rise in all visitors counts too. `score`
mixes percentile ranks, so 0.5 is average for this channel. `shrunk` pulls groups with few Shorts
toward 0.5; trust `shrunk`, not `score`, for groups. One Short is an anecdote; 3 comparable ones
are a hint; a clear pattern over 5+ is a finding. Views depend a lot on YouTube's test waves:
stayed to watch and share watched are the cleaner signals for the video itself.

## 3. Decide

Change `playbook.json` by these rules. Every change gets one line in today's log entry with the
numbers behind it.

1. **Experiments** (the main way to learn). For each running one, `report.md` → Experiments gives
   a verdict:
   - `winner: X`: make X the default (e.g. into `script.rules`, `schedule.slots`,
     `length.seconds`, `voice`, `music.rules`, or a code default), set the experiment's `status`
     to `"adopted"`, add `"result"` (one line with the numbers) and `"ended"`. Add a finding.
   - `no clear difference`: set `status` `"stopped"` with `"result"`, keep the simpler or
     cheaper arm as the default.
   - `collecting`: leave it alone. Never stop an experiment early because of one Short.
   - **One of them is always about visits** (`"measure": "visits"`; `playbook.mjs check` insists on it). Visits are known per
     day, not per video, so its arms take turns in blocks: `blockDays` (3-7), `minBlocks` (2 or more, per arm), `started`. The
     report leaves out the first day of each block and decides by `VISITS`: visitors from YouTube first, then the views the
     long videos gained (not in their first 5 days, when YouTube shows a new one around by itself). A visits winner is adopted only if its mean score is not clearly worse (more than 0.08 below).
     `too few visitors to tell` ends it too: keep the default and test something bigger, not a finer wording. When it ends,
     start the next one the same day.
   - At most 3 run at once, one per knob. When one ends, start the next from the ideas below or
     your own idea from the report. An experiment: `id`, `knob`, `question`, 2 (at most 3) `arms`
     with a concrete `instruction` the script writer can follow and/or `params` that code reads
     (`time` for knob `publish_time`, `seconds` for knob `length`), optional `formats` / `slots`
     filters, `minPerArm` (5; 4 when an arm costs a lot of days), `status: "running"`,
     `started` (tomorrow's date). Arms differ in exactly one thing.
   - Knobs that code reads: `cta` (params.cta `site` or `link`: the panel names the address, or points at the video linked
     under the Short; games without a long video always get `site`), `publish_time` (params.time, used by the upload task), `length`
     (params.seconds, goes into plan.json → playbook.seconds). Every other knob works through
     its `instruction` (the daily run follows it when writing the script). Knob `voice` is a
     block test, not per video: switch `playbook.json` → `voice` for 7+ days, compare with the
     7 days before (`report.md` → Voice), never alternate daily.
2. **Game weights** (`games.weights`): move each toward `report.md` → suggested, by at most 0.4
   a day. Keep all weights within the bounds. A game with fewer than 2 scored Shorts keeps
   `newGameWeight` (leave it out of `weights`). Showpieces and montages show several games and count
   for no game (own lines in the report). New games in `games.json` join automatically.
3. **Format weights** (`formats.weights`): toward the suggestion, at most 0.3 a day. A format
   goes to 0 (off) only after 5+ scored Shorts with shrunk ≤ 0.40; at least 2 stay on.
   `showpiece` (SHOWPIECE.md) is weighted like the others (it starts at 1 and comes at most every
   other day). Compare it as a whole. Its films differ on purpose, so never write rules that make them
   alike; what the numbers say about openings may go into SHOWPIECE.md as a hint, with the evidence.
4. **Videos per day** (`videosPerDay`, 1-3): change at most once in 14 days. Up to 3 only if the
   budget line in the report says it fits, at least 14 games are enabled, and the second Short of
   the day has not been clearly weaker than the first (bySlot, 6+ days). Down if Short 2 scores
   below 60 % of Short 1 over 6+ days or views per Short fall since the last increase. A third
   video needs `schedule.slots.3`; the video runs at 12:56, 13:56 and 14:56 make the 1st, 2nd and
   3rd video (a run with nothing to do stops at once).
5. **Publish times** (`schedule.slots`): only through `publish_time` experiments, then adopt the
   winner. A time that has passed when the upload task runs (~16:00) means the next day at that
   time. Slots at least 60 minutes apart.
6. **Script and music rules** (`script.rules`, `music.rules`): lessons from the numbers in the
   imperative, each with its evidence in brackets (numbers, dates). At most 20 each: merge or
   drop weak ones instead of growing. They must never conflict with the rules above.
7. **Findings** (`findings`): at most 15 short lines, what the numbers show now (with numbers and
   dates). Rewrite, do not append forever.
8. **Code**: allowed when an adopted result or a running experiment needs it (e.g. hook text
   size, caption style, music mix, shot pacing in `src/formats.mjs`, the edit in `src/edit.mjs`,
   `remotion/Clip.tsx`), or to fix a bug the reports show. Rules: keep `CLAUDE.md`'s rules and
   the safe areas; `npm test` must pass; for anything that changes the picture or the sound,
   render one test video before pushing: `node src/pick.mjs --date 2099-01-01 --again --game <a game that looks good>`, then
   DAILY.md steps 2-6 on that run folder with `node src/produce.mjs --run <folder> --free`
   (no credits), look at the QA frames, and delete the folder. Never edit `history.json` by hand.
   If the render or the tests fail, do not push the code change (playbook changes still go).
   Big rebuilds (a new format, a new look) only on Sundays, one at a time, as an experiment arm
   where possible (e.g. `params` that the code reads), so it can lose.

Then bump `version`, set `updated` to today, and run:

```bash
node src/playbook.mjs check && npm test
```

Both must pass. If `check` fails, fix the playbook (never the bounds in `src/playbook.mjs`).

### Ideas for experiments (take the most promising one the data has not answered)

About visits (one always runs):

- The call to action: the address vs the linked video (running since 23 Dec 2026); then the wording that won, earlier in the video.
- The pinned comment: the question alone vs "all games are linked in the video below" with the question.
- The question at the end asks for something only playing answers ("How far do you get?") vs an opinion.

About reach ("Movement in the opening second" in the report is new: use it once 8 Shorts have it):

- Hook: first person vs result only vs a question; 2 lines vs 1; text size.
- Opening: payoff first vs a 1-second tease of the build-up; the first spoken word (game idea vs reaction).
- Question type at the end: either/or ("Loop or jump?") vs open ("What would you build?").
- Title: question in the title vs statement; emoji vs none; game name in the title vs not.
- Pinned comment: question vs a tip about the game.
- Length: 15-17 vs 19-22 s; pacing (shot lengths in `src/formats.mjs`).
- Voice delivery: more excited vs calmer audio tags; speed (voice settings `speed` 0.9-1.15);
  later, as a block test, another of `config.json` → `voiceCandidates`.
- Music: energy (driving vs light), louder vs quieter under the voice (within QA's 10 dB rule).
- Publish times: evening vs midday vs morning (European and US audiences); Short 2 earlier/later.
- Formats: which format suits which kind of game (visual vs UI-heavy).

## 4. Log, commit, push

Add today's entry at the top of `OPTIMIZER_LOG.md` (newest first; keep the last 60 entries, fold
older ones into a short monthly summary at the bottom):

```
## <date> (playbook v<version>)
Data: <n> Shorts scored, newest snapshot <date>, subscribers <n> (<+n> in 7 days), avg views last 7 days <n> (before: <n>)
Changes: <one line each, with the numbers>
Experiments: <id: status, n per arm>
Code: <what changed, test render ok> | none
```

```bash
git add playbook.json data OPTIMIZER_LOG.md src remotion test DAILY.md README.md
git -c user.name="Toki optimizer" -c user.email="clips@playtoki.app" commit -m "Optimizer <date>: <the main change>"
git push origin HEAD:auto || (git pull --rebase origin auto && git push origin HEAD:auto)
```

If pushing to `auto` is refused altogether, push to `claude/auto-<date>` and say so in the report
(the daily runs then still use yesterday's playbook).

## 5. Report

Short, in German (Hochdeutsch, no Swiss German), for the owner's phone: what the data says in
2-3 sentences with numbers (best and worst Short of the last days, subscribers), what changed
today and why, which experiments run (n per arm), and any problem (stale data, failed push,
failed test render). Send a PushNotification only when something big changed (an experiment
adopted, videos per day, a code change, a format switched off) or something failed.
