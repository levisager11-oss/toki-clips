# Optimizer log

Newest first. One entry per optimizer run (OPTIMIZER.md step 4).

## 2026-12-11 (playbook v4)
Data: 17 Shorts scored, 3 still young (Upshot 9 Dec at 40 h, Bankroll 10 Dec 12:30, Marble Yard 10 Dec 20:00; Overloaded publishes today 12:30), newest snapshot 2026-12-11 (dashboard refreshed 10:50 UTC), YouTube subscribers 21 (+2 in 7 days: 19 on 4 Dec), avg views of scored Shorts week of 7 Dec 406 (n 4, at 42-64 h; before: 837, n 13, at 42-186 h). views_48h ignored a third day (impossible for 6 Shorts). YouTube sent 17 visitors to playtoki.app in 4-10 Dec (2.6 per 1,000 views), X 0. Plan 2026-12-10 saved from Drive. Supabase plays read, not saved (optional).
Changes: blocktown 1.56→1.47 (half-way to the suggested 1.38, shrunk 0.57, n 2); small moves to the suggestion after Coastr's first score (0.245) shifted the ranks: hub 1.36→1.37, marble-yard 1.23→1.24, debtdrifter 1.22→1.23, popline 1.05→1.06, localhost 1.03→1.05, fabric 1.0→1.02, pushback 0.75→0.79, lot-47 0.71→0.75, dos 0.62→0.65; coastr, wattage, tackt have 1 scored Short each and stay at newGameWeight. Formats: three-reasons 1.04→1.09 (shrunk 0.519, n 6), best-moments 1.11→1.05 (half-way to 0.98; shrunk 0.496, n 6 after Coastr), fast-forward 0.8→0.85 (0.464, n 2), hook-voiceover 0.71→0.75 (0.438, n 1). videosPerDay stays 2 (Short 2 scores 92 % of Short 1, n 6 each; no reason to change). Findings rewritten; new hint: the three 20:00 Shorts since 8 Dec have the lowest stayed-to-watch (13.1-13.6 %), a candidate for the next publish_time experiment.
Experiments: hook-claim-vs-result collecting (A 1 + 1 waiting, B 0 + 2 waiting); length-short-vs-mid collecting (A 1 + 1 waiting, B 0 + 1 waiting); slot1-evening-vs-midday collecting (A 0, B 0 + 1 waiting).
Code: none.

## 2026-12-10 (playbook v3)
Data: 16 Shorts scored, 2 still young (Coastr 12-08, Upshot 12-09; Bankroll 12-09 publishes today 12:30), newest snapshot 2026-12-10 (dashboard refreshed 10:55 UTC), YouTube subscribers 20 (+1 in 7 days), avg views of scored Shorts week of 7 Dec 512 (n 3, at 42 h; before: 837, n 13, at 42-186 h). views_48h ignored again (impossible for 4 Shorts: Tackt 3 vs 567, Wattage 67 vs 719, Apex 7 vs 1,221, montage 0 vs 753). YouTube sent 17 visitors in 7 days (2 per 1,000 views), X 0. Supabase plays not saved (optional).
Changes: blocktown 1.78→1.56 (half-way to the suggested 1.34: its 2nd Short, 8 Dec, scored 0.378 with 283 views at 42 h; shrunk 0.625→0.563, n 2); small moves to the suggestion: hub 1.35→1.36, debtdrifter 1.2→1.22, contrail 1.19→1.21, popline 1.02→1.05, localhost 1.0→1.03; wattage (0.492) and tackt (0.385) have 1 scored Short each and stay at newGameWeight. Formats: best-moments 1.08→1.11 (shrunk 0.523, n 5), three-reasons 1.08→1.04 (0.508, n 6). videosPerDay stays 2 (slot 2 has 5 scored days, not 6). Findings rewritten; added title hints (no question 0.535 n 7 vs question 0.473 n 9; emoji 0.555 n 5 vs 0.475 n 11) as candidates for the next title experiment.
Experiments: hook-claim-vs-result collecting (A 0 + 1 waiting, B 0 + 1 waiting); length-short-vs-mid collecting (A 0 + 1 waiting, B 0 + 1 waiting); slot1-evening-vs-midday collecting (A 0, B 0); Bankroll 12-09 (hook A, length A, slot-1 time B) is not on the dashboard yet (publishes 12-10 12:30).
Code: none.

## 2026-12-09 (playbook v2)
Data: 15 Shorts scored, 2 still young, newest snapshot 2026-12-09 (dashboard refreshed 10:47 UTC), YouTube subscribers 20 (+1 in 7 days), avg views of Shorts published 2-8 Dec 790 (n 11; before: 861, n 4). The dashboard's views_48h column is impossible today (Apex 18 vs 1,214 in the 12-08 snapshot at ~42 h; montage 105 vs 753), so views are snapshot totals at mixed ages (42-186 h). YouTube sent 14 visitors in 7 days (1.5 per 1,000 views), X 0.
Changes: game weights toward the suggestion (all moves ≤ 0.18): blocktown 1.6→1.78 (shrunk 0.625), hub 1.3→1.35, apex 1.2→1.24, marble-yard 1.2→1.23, debtdrifter 1.15→1.2, contrail 1.1→1.19, popline 0.95→1.02, localhost 0.95→1.0, lot-47 0.7→0.71, dos 0.65→0.62 (shrunk 0.398); wattage and tackt (1 scored Short each, at 42 h) stay at newGameWeight. Formats: best-moments 1.15→1.08 (shrunk 0.517, n 5), three-reasons 1.1→1.08 (0.516, n 5), hook-voiceover 0.7→0.71. Findings rewritten.
Experiments: hook-claim-vs-result collecting (A 0 + 1 waiting, B 0); length-short-vs-mid collecting (A 0 + 1 waiting, B 0); slot1-evening-vs-midday collecting (A 0, B 0).
Code: src/analyze.mjs ignores the dashboard's views_48h column on a day when it is impossible for any Short (above today's views, or below a snapshot taken before 48 h) and says so in the report; test/analyze.test.mjs. No picture or sound change, no test render needed; npm test 20/20.

## 2026-12-08 (playbook v1)
Data: 13 Shorts scored (30 Nov – 6 Dec), 2 still young, newest snapshot 2026-12-08, YouTube subscribers 20 (+1 in 7 days), avg views 837 per Short.
Changes: set up by hand with the owner. Game weights from the first scores (Blocktown 1.6 … Dos 0.65), formats best-moments 1.15 / three-reasons 1.1 / fast-forward 0.8 / hook-voiceover 0.7, target length 16-21 s (17-20 s scored best: 0.54 vs 0.48 / 0.44), two script rules (open on big moving action; first-person titles).
Experiments: started hook-claim-vs-result, length-short-vs-mid, slot1-evening-vs-midday (from 2026-12-09).
Code: playbook, analysis, weighted choice, experiment arms (first version).
