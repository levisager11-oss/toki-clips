# Showpieces

A showpiece is a short, fast, fancy ad, **invented and drawn for one day**. The owner's words: "don't
make it the same video every day, I want you to be creative every time" (2026-12-18). So there is no
template here and there must never be one. There is a toolkit (`film/kit.py`), a sound kit
(`film/sound.py`), a starting card, and a memory of everything made so far.

It replaces steps 4 to 6 of DAILY.md when `plan.json` -> `format` is `showpiece`. Steps 0-3 and 7-9
stay. The owner decided that this format keeps its own look: **no voice, few words, hard cuts, big
moves, a drawn ending with the address**. The calm look, the first person, the question on screen
and "no end card" in CLAUDE.md are for all the other formats.

Time: about 45 minutes after recording. If the film is not good after two rounds of fixing, do not
upload a weak one: run `node src/pick.mjs --no-showpiece` and make a normal video from step 2.

## 1. Know what exists

```bash
node src/ideas.mjs          # every showpiece so far
```

Then look at the footage (DAILY.md step 3). `plan.games[0]` is the lead: the video links to it and
shows it most. The other three are a cast you may use, or not.

## 2. Invent

`plan.json` -> `idea.card` is a constraint to push against, not a design. From it and from what you
**saw in today's footage**, write down three different films in one sentence each. They should differ in
where the games live, what moves, and what the words do. Drop the first one that came to mind: it
is usually the one everybody would make. Then take the one that

- could only exist with these games (the card plus something real in the footage: a loop, a crash, a
  train going into a tunnel, a number on screen);
- makes a stranger without sound stop in the first second: **frame 0 is already full, moving, and odd**;
- has one thing people would describe to a friend ("the marble rolls out of the phone and...");
- goes somewhere: what happens at 10 seconds was not possible at 2 seconds;
- is true: Toki has free browser games, nothing to install, no account needed. The games are the
  owner's. Nothing else is known (no numbers of players, no "best").

Not again, because they are the easy way out: tabs filling a browser, a grid of games that becomes the logo,
a list of verbs with a clip each, the gamepad assembling itself in the end. The kit can draw a browser,
a wall and the gamepad; use them when the idea needs them, not to fill time.

Write `runs/<date>/script.json`:

```json
{
  "idea": {
    "name": "what you would call it",
    "world": "where the games are shown",
    "opening": "what frame 0 to 1 s shows",
    "move": "the big transformation, the thing nobody has seen",
    "type": "what the words do",
    "ending": "how it arrives at the address"
  },
  "lines": ["Exactly the lines on screen.", "In order."],
  "bpm": 128,
  "music_prompt": "Instrumental ..., exactly 128 BPM, starts on beat one without an intro, ..., no vocals",
  "music_mood": "upbeat",
  "youtube_title": "First person, under 70 letters, #Shorts",
  "description": "...https://playtoki.app/game/<lead>...",
  "instagram_caption": "... link in bio ...",
  "pinned_comment": "A question a viewer can answer in a few words, and playtoki.app"
}
```

Change the music as much as the picture: another genre, tempo (90 to 170) and set of instruments than the last
films (`history.json` -> `music_prompt`). Words: 8 to 24 in all, spoken English, each line short enough for one row. Post
texts follow DAILY.md step 4 ("Post texts").

`src/ideas.mjs` compares the idea, the lines and the code with all earlier films, and `make` refuses a film that
is too close. If it does, change the film, not the description of it.

## 3. Music first

```bash
node src/showpiece.mjs music --run runs/<date>
```

It makes 24 s of music and prints its exact beat grid and the energy of every beat. Build the film on what the
track does: where it drops, breathes, ends. `sound.json` -> `music` can cut the track to the story
(`[[film beat, beat in the track, beats], ...]`, always in whole bars).

## 4. Draw it

Write `runs/<date>/film.py`: `import kit as K`, a function `frame(f)` and `K.main(frame, beats=...)`. The film is 15 to 22 s
long. Read `film/kit.py` once from top to bottom; it is short. It has footage (`K.foot('coastr-s1', f)`), small playing
pictures, transitions, type, easing, beats (`K.B(8)` is the frame of beat 8), and Toki's marks. **The idea itself is not in the kit: draw it
yourself** with `s.c` (skia), `cv2` and numpy. A film that only calls the kit is not a showpiece.

- Every frame depends on `f` alone (two workers render halves): no state, no unseeded random numbers (`K.rnd()`, or `np.random.default_rng(1)`
  for something worked out once at the start, like a simulation).
- Cuts, arrivals and hits land on beats. Something new at least every second, then one held breath, then the payoff.
- Things have weight: start fast, settle late, overshoot a little (`K.spring`, `K.out`). No even, linear drifting.
- One place to read at a time. Words stand still while the picture moves. White on quiet dark or ink on quiet light ground.
- Gameplay stays recognisable: at least a third of the film shows a game at full width or nearly so.
- The end: `playtoki.app` readable for 1.5 to 2 s, on a ground that rests (`K.address`, or your own drawing plus `K.note`).
- Text stays inside 30-1050 px across and 180-1500 px down, left of 920 px below 760 px.
- No strobing: never more than three big changes of brightness a second.

Look while you work, not at the end:

```bash
cd runs/<date> && python3 film.py stills 0,15,30,60,90,120 look/a.jpg      # then Read it
```

Check the opening, the middle of every transition (the frame where both pictures are there must look good too), and the ending.

`sound.json` places sounds on beats (list in `film/sound.py`). Give sound to what touches, lands or opens, and leave some moves silent.

## 5. Make and check

```bash
node src/showpiece.mjs make --run runs/<date>
node src/qa.mjs --run runs/<date>
```

Then look at `qa/frames.jpg` and `qa/safe-zones.jpg` as somebody who has never heard of Toki:

- Without sound: what is this about, and what do I do now? If the answer is not "free games, playtoki.app", the film
  is pretty but useless.
- Cover the name: would you know this film from the last three? Compare with the list from `node src/ideas.mjs`.
- Which second is the weakest? Cut it or give it an event.

Fix, at most two rounds. Then go on with DAILY.md step 7. Step 8 also commits `film/made` (the film's code, so that the next
one can be compared with it): `git add history.json film/made`.
