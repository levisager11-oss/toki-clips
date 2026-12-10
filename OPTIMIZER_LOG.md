# Optimizer log

Newest first. One entry per optimizer run (OPTIMIZER.md step 4).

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
