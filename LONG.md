# The weekly long video

Once a week, one normal YouTube video (landscape, 1920x1080, 30 fps, **2 to 5 minutes**) about the owner's games.
He asked for it on 2026-12-18. It has two jobs:

1. **The bridge.** A link under a Short cannot be clicked. A Short can point to a normal video ("Related video"), and the
   links in that video's description can be clicked. So every long video carries a link to each game it shows, and the
   upload task connects the Shorts to it.
2. **A reason to subscribe.** It shows something a 20-second Short cannot: how a thing works, how it compares, how it grows.

It is made by the 14:56 run on Saturdays (after that run's Short, if one is still missing; on Sundays if Saturday's failed),
because that task has the voice and the Drive upload. The upload task plans it the next day for 18:45.

Nobody is watching this session: decide sensibly, finish, report. If the video is not good, make none: a week without a
long video is better than a weak one on the channel.

Time: recording 20-40 min, everything else about an hour. Run every long command in the foreground with a long timeout, or
wait for it before you go on.

## 0. Set up

DAILY.md step 0 (`bash setup.sh`, `node src/prepare.mjs --clone-only`), on the branch `auto`. Then:

```bash
node src/long.mjs pick
```

Exit code 3 = this week's video exists already: stop, one line of report. Otherwise it prints the run folder
(`runs/long-<date>`) and writes `plan.json`: the card of the week (`ask`), the games that are here (`games`, with the path
of their code), and what earlier long videos did (`before`).

## 1. Decide what it is about

The card is a question, not a script. Read the descriptions of the games, then **the code and the commits** of the ones that
could answer it. The best material is something true that a player would never guess: a rule, a number, a trick. Write down
three videos in one sentence each, drop the first one, take the one

- whose answer is *visible* in footage the recording scenes can give (`about:` in each game's recording code says what a
  scene shows; `grep -rn "about:" <path>`);
- that a stranger who has never heard of Toki would click: it is about a thing (traffic, bluffing, northern lights), not
  about "my games";
- whose title and thumbnail make sense to somebody who has never seen the games: "This marble loop is cheating (and 4 more secrets in my games)"
  was shown 485 times and clicked by 0.2 % (27-31 Dec 2026); "I made 20 free browser games. Here's every one of them" got 1,114 views;
- that no earlier video was (`before`; `long.mjs voice` compares the title and the angle and refuses a repeat).

Write `runs/long-<date>/concept.json`: `{"angle": "...", "shoot": [{"game": "hub", "scene": 1, "seconds": 24, "seed": 7}, ...]}`.
Scenes run in landscape on their own; `"timescale": 4` films a slow scene four times as fast. About 1.3 times the footage you
need, at most 5 minutes in all (Lowtide, Thaw, Upshot, Overloaded and Bankroll take up to 30 s per second of footage).

```bash
node src/long.mjs shoot --run runs/long-<date>
```

Look at every sheet in `look/` (Read tool).

## 2. Write it

`script.json`:

```json
{
  "angle": "One sentence: what this video answers that no other one did.",
  "youtube_title": "No #Shorts, under 70 letters, the thing a stranger is curious about",
  "description": "Two to four sentences. The links, the chapters and the hashtags are added by the code.",
  "hashtags": ["#indiegame", "#gamedev", "#browsergames"],
  "tags": ["browser games", "..."],
  "pinned_comment": "A question people can answer, and https://playtoki.app",
  "music_prompt": "Instrumental, no vocals, ..., leaves room for a voice",
  "music_mood": "chill",
  "thumbnail": { "clip": "hub-s1", "at": 12.5, "lines": ["WHO DECIDES", "WHERE THEY GO?"], "hot": 1 },
  "x": { "from": 0, "to": 34, "post": "The week's one post on X, without a link, under 260 letters", "reply": "The same idea in one line: https://playtoki.app/game/hub" },
  "chapters": [
    { "name": "The question", "beats": [ { "say": "[curious] These people never ask me where to go.", "clip": "hub-s1", "at": 8.0 } ] },
    { "title": "How they choose", "beats": [
      { "say": "Every one of them looks at the shortest line first.", "at": 14.0, "draw": "queues" },
      { "say": "...", "shots": [ { "clip": "hub-s1", "at": 20 }, { "clip": "hub-s2", "at": 3 } ], "hold": 1.5 } ] }
  ]
}
```

- **A beat** is one spoken line on its footage: `clip` (`<game>-s<scene>`), `at` (second on the sheet); without them it plays
  on where the last beat stopped. `until` shows a longer stretch faster, `shots` cuts between several, `zoom` with `focus`
  ([0.5, 0.5] is the middle) goes closer, `hold` is the pause after the line, `before` the one in front of it, `fx`
  (`[{"s": "pop", "at": 0.4}]`) a quiet sound from `assets/sfx`.
- **The first 15 seconds** decide whether people stay: show the most surprising picture, say the question, no greeting, no
  "in this video", no name of the channel.
- **The maker speaks, in the first person** ("I made", "I let them"), calm, dry, in short sentences; a joke when the picture
  makes it, never an advert. About 130 spoken words a minute: 260 to 600 words in all. Let the game breathe: after something
  big happens, a `hold` of 1 to 2 s without talking.
- **Only true claims**: what the footage shows, or what you read in the code or the commits. If you say how something works,
  open that function first. Never how long it took, how hard it was, how many people play. A game with `by` in `plan.json` was
  made by somebody else: say "a friend made" or leave it out. Where the basic idea is a known one (draw and guess, tower
  defense), say what is different in this game, never as if the idea were new (DAILY.md step 4, "Claim the game, never the idea").
- **Three to six chapters**, each with a reason to stay for the next one. The last one: the answer, then `playtoki.app` in one
  sentence, then a question for the comments. No "like and subscribe".
- X post and reply: English, first person, at most 2 hashtags (`#indiedev`, `#gamedev`), the link only in the reply. Look at
  the newest `data/snapshots/*/x_posts.csv` first: what did people react to, what was said already?

## 3. Draw what footage cannot show

`film.py` in the run folder is this episode's own hand: a path drawn over the map, a decision as a small diagram, a counter, a
comparison side by side. `film/long.py` explains how (`draw` functions get the stage, the second of the beat and its length;
`L.at('word')` gives the moment a word is spoken), `film/kit.py` has the tools, `film/long/` the earlier episodes. **Do not
copy an earlier episode's drawings**: the engine gives the series its look (type, chapter titles, names of the games), the
drawings are what is new. At least one drawing must explain something that the bare footage does not. Without a `film.py` the
engine runs alone.

Keep it calm: white type on the picture's quiet side, yellow (`K.YEL`) only for the thing it is about, nothing that blinks, nothing that
stands in front of what the line talks about.

## 4. Make it

```bash
node src/long.mjs voice --run runs/long-<date>      # the voice and timeline.json; prints every beat with its time
cd runs/long-<date> && python3 film.py stills 3,12.5,40 look/a.jpg    # seconds; look before you render
node src/long.mjs make --run runs/long-<date>       # a full render: about 5 minutes per minute of film
node src/long.mjs qa --run runs/long-<date>
```

`voice` says if a beat needs more footage than there is. Changing one line only pays for its chapter again.

## 5. Look at it

`qa/beats.jpg` (the middle of every beat) and `thumb.jpg`, with the Read tool:

- does every picture show what its line says? Is the thing it is about free of type?
- the thumbnail at 160 px wide: can you read it, do you know what it is about? At most five words, not the title again;
- cover the voice: which minute would you skip? Cut it.
- `qa/description.txt`: every link right, the chapters make sense.

Fix and make it again, at most twice.

## 6. Hand it over

```bash
node src/long.mjs finish --run runs/long-<date>
git add long.json film/long && git commit -m "Long video <date>: <title>" && git pull --rebase origin auto && git push origin HEAD:auto
```

`finish` puts the video (in parts), its thumbnail, its texts and the week's X post on the branch `longbox` (one commit, always only the
newest; force-pushing that branch is allowed, no other). The upload task ("Toki Shorts auf YouTube planen", 15:58) takes it from there: it plans the video,
posts on X, pins the comment and connects the Shorts. If `qa.json` is not ok it uploads it as a private draft only.

## 7. Report

In German (Hochdeutsch): title, what it is about in one sentence, length, games, what is drawn in it, cost, problems.
