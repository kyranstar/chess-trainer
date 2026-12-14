# Milestones and acceptance gates

## M0 — Source and content feasibility (blocker for course claims) — DONE 2026-11-10
Result: `docs/CONTENT_INVENTORY.md`, `docs/audits/`, `content/`. 29 concepts mapped; offline human-written lesson library is **not** complete (1 of 29) and is recorded as an open gap. Two rights questions are with the owner (`docs/STATE.md`).

- Audit human-written lesson sources, legal reuse, access modes and actual lesson URLs for beginner pathway. Verify Chessreps course access/possible authorized export without scraping.
- Map first 20–30 concepts to appropriate course links or rights-cleared local content; identify gaps and honestly plan linked-only instruction where necessary.
- Verify official Chess.com API/PGN path and terms, puzzle CSV semantics, chess libraries, license obligations and iOS PWA storage limitations.
- Produce real clickable curriculum prototype and content inventory. **Do not** mark offline human course library complete if only links are available.

## M1 — Usable vertical slice — BUILT 2026-11-10; device gate open
Acceptance status: PWA build + service worker ✔ (automated); mobile board, rules library ✔; local lesson flow and linked-course flow ✔; offline Lichess pack with engine-checked correctness ✔; attempts persist ✔; dashboard from real attempts ✔; export/import ✔; typecheck, tests, build, smoke ✔ (see `docs/STATE.md`). Verified in real Mobile Safari on the iOS 27 simulator, including an offline cold start. **Not yet done: publishing, and install plus airplane-mode restart on the physical iPhone.**

- PWA install and launch, mobile chessboard, rules library, at least one complete learn→apply→test→review flow with rights-cleared/local fixture and linked-course flow.
- Offline Lichess practice pack, puzzle correctness, attempts persist, dashboard derives real metrics from attempts, explicit export/import.
- Airplane-mode restart on iPhone; typecheck, tests, build and smoke test pass.

## M2 — Principled curriculum — MOSTLY BUILT 2026-11-10
Done: baseline diagnostic with untested/provisional states; concept taxonomy and prerequisites; source catalogue; lesson sequencing; local/linked lesson state with no false completion; unseen transfer check and pre-test skip; play days; protected new-learning time (tested against a 500-item backlog). Changed 2026-11-10: a check is given in a later day's session, unannounced, and repeated after 21 days (ADR-029); the 30-day projection was removed, the curriculum reordered around piece safety, and the session split changed to 5 / 8 / 11 / 6 with practice from the owner's own games (ADR-034). Open: owner review of lessons, more offline lessons, real-device run, session split and curriculum order (owner decisions in `docs/STATE.md`).

- Diagnostic, concept taxonomy/prereqs, vetted source catalog, lesson sequencing, local/linked course state, novel transfer tests, first 30 days of credible course plan.
- New-learning time protected, skip-tested prereqs, no false course completion.

## M3 — Opening repertoire — BUILT 2026-11-10 (data deep only under 1.e4 e5 and 1.e4 c6)
Done: position-keyed repertoire of the owner's own moves (transpositions merged), real move frequencies by rating band from the CC0 Lichess dump, engine evidence per move with sound / weaker / unknown, FSRS recall in a disclosed recall mode, sound alternatives reported separately, own-PGN import and export with round-trip test, encounter-weighted preparedness metric, offline. Not done: Lichess-study import; contextual explanations (no rights-cleared text mapped to positions yet); deep data for other first moves (extend `ROOTS` and rerun the pipeline).

- Import permitted PGNs/Lichess studies; Italian/anti–Caro-Kann learning by position graph, transpositions, contextual explanations, sound alternatives vs bad moves, spaced decision drills.
- Engine checked test lines and import round trips; complete repertoire session offline.

## M4 — Local game analysis + real performance dashboard — BUILT 2026-11-10; run on the owner's 87 real games
Done: manual-PGN import with idempotent identity, native Stockfish analysis with versioned settings and conservative labels, file import into the app, rating per time control, major errors per 100 decisions with coverage, missed tactical chances, clock-pressure comparison with a sample-size gate, drill-down to positions, drills from own missed moves. Added 2026-11-10 (second round): games and ratings fetched by the app itself from Chess.com's public API and analysed on the device (ADR-026); one measurement record per game and a training-to-game measure fixed in advance (ADR-027, ADR-032); questions built from own games (ADR-028); corrections from a data-validity audit (ADR-033). Not done: the measure needs 40 measured rated rapid games before it compares periods. Changed 2026-11-18 (ADR-061, owner request): Progress is one page of cards with charts over game number and first looks, windows per measure (Recent / Trend / History), a game breakdown, "How you play" (by move number, type, clock, colour) and one next action; the global period picker and the folds are gone, every older number is kept under More. Added 2026-11-20 (ADR-062, owner request): a Deep dive of three pages behind one section: openings (a tree of his first moves, openings by name from the CC0 Lichess names, his standing after move 10), tactics (each motif both ways, named on the board; where his pieces fall; puzzle tactics and difficulty) and strategy (games move by move, winning and saving, castling, time left, thinking time, how games end). The Mac analysis route and file import were removed on the owner's decision (ADR-034); the device is the only analyser.

- Chess.com game records from supported own-game import or compliant official access; native Mac Stockfish analysis, versioned results, conservative error labels and drill creation.
- Dashboard: rating per time control, game errors and exposure, unseen puzzle performance, curriculum/retention, drill-to-game recurrence; all with denominators/provenance.

## M5 — Advanced endgames, calculation and adaptive optimization — STARTED 2026-11-10
Done: exact king-and-pawn-versus-king table computed and validated here; win/hold play-outs against perfect play; exact endgame metric. Not done: other theoretical endings, multi-ply calculation training beyond three-move puzzles, active defence and strategic ideas, baselines and controlled evaluation of scheduler changes.

- Verified tablebase/theoretical endgame lessons; multi-ply calculation, active defense, strategic ideas; curriculum refinements grounded in assessment data.
- Reproducible baselines, controlled evaluation of scheduler changes, comprehensive regression fixtures.

## M6 — Optional private synchronization — DROPPED 2026-11-10 (ADR-034: phone only); a merged account copy exists since ADR-063, not live sync
- Only after durable local and export/restore experience. Versioned event sync with idempotency, conflict policy, no data loss and private account authentication.

## Accounts for invited friends — BUILT 2026-11-20 (ADR-063, owner request)
Google sign-in, an invite list enforced on the server with an admin page, a greeting by name, the Chess.com link on first open, an install guide (first on iPhone, so sign-in happens once), per-account data with a copy in the account, settings and removals that travel, and the owner's flags on any screen. Not verified by the builder: a friend's real sign-in and sign-in inside the installed iPhone app.

## Open to anyone — BUILT 2026-12-01 (ADR-066, owner request)
The invite list is gone. A new device opens on a welcome screen and a short tour (one real mate in one, how much chess they have played, where they play online; "how a day goes" cut in ADR-104); practice is kept on the device from the first tap as a guest; Google sign-in is asked for after practice and takes the guest's practice over; a first day is ten minutes; nothing empty is shown; a share button and a link preview; "What is saved" with account deletion; "Erase this device"; daily counts and an admin dashboard with blocking. Not verified by the builder: a stranger's real Google sign-in from a guest on a phone, and the installed iPhone app. Lichess games for people who do not play on Chess.com: built (ADR-103).

## An easier start — BUILT 2026-12-01 (ADR-067, owner request)
A new person starts at a puzzle level of 800 (or what they say on the way in) and the ladder climbs in large steps until the level is known; a topic's test follows the level down to the bottom of the pack, says what it is, waits to be begun and brings its lesson back when it was not passed; a missed pawn ending is shown on the board and can be tried again in a test; a session ends with one harder position. Levels already worked out are not moved. Open, as separate projects in this order: Lichess games for people who do not play on Chess.com (built, ADR-103); text at 200% and contrast on the dark looks; the board for a screen reader; lessons for children and for readers of other languages.

## Signing in asked for on the way in — BUILT 2026-12-01 (ADR-068, owner request)
The tour asks for a Google sign-in as its fourth screen (skippable), Chess.com follows it and never blocks, and a guest's Today says "Sign in" in the corner and shows one next step from the first day. Not verified by the builder: a real sign-in by redirect on a phone from the tour.

## Redesign: one focal point a screen, signs of progress — BUILT 2026-12-01 (ADR-069, owner request)
The home screen (the run of days and this week, one filled block for the day, tiles for puzzle level, course and rating), "Done for today", the first screen, softer headings and four meaning colours in every look; Course (Learn and Practice as one screen; three tabs); Progress (real games as the filled block, three tiles, four weeks, every card under "All statistics"). Not redesigned: the Practice page's own list, the statistics pages, topic pages, lessons and exercises.

## "Play it out" — BUILT 2026-12-13 (ADR-086, owner request)
Six of his own moves from his rated 5- and 10-minute games, each checked for safety, once a day in practice; a loss stops the run with the look that would have caught it; stopped runs in review; losses per 40 moves on All statistics. Not verified by the builder: the browser tests and the phone. Gate: 5-minute losses per 40 moves, next 20 games against the last 20, from 2.6 to 1.6 or below (below the long-run 1.9 too).

## "Play the opening" — BUILT 2026-12-13 (ADR-087, owner request)
His side from move 1 in the line he goes wrong in early, through his repertoire and four moves past it, once a day after the play-out; a big error stops on its reply with one try and the move to add; stopped runs in review; big errors by move 10 on All statistics. Not verified by the builder: the browser tests and the phone. Gate: games as White after 1.e4 e5 2.Nf3 Nc6 with a big error by move 10, next 20 against the last 20, from 11 to 5 or fewer.

## Browser tests on every change — BUILT 2026-12-13 (ADR-088, owner request)
The checks and the browser suite in both browsers run on GitHub on every push; publishing waits for a green run. Gate: no release without a green run (4 of the 4 releases before it had none); each release's line in STATE names its run.

## Share today — BUILT 2026-12-13 (ADR-089, owner request "sharing points ... growth avenues")

The done card's "Share today": the day's grid as text and a picture of the day, made on the device. Next from the same review, in order: "Find the move" links (one Lichess position as a link that opens on the board); skill runs and personal bests; a rest day for each week trained; the play-out and the opening run counted as about three positions each. Held for the owner: his numbers or games in public, counting arrivals from shared links, leaderboards.

## "Find the move" links — BUILT 2026-12-13 (ADR-090)

The day's hardest position as a link that opens on the board, before the welcome on a new device. Next from the review: skill runs and personal bests; a rest day for each week trained; the play-out and the opening run counted as about three positions each; real games played; an honest "since you started" panel. Later, perhaps: a "send this position" button after any Lichess puzzle.

## The climb — BUILT 2026-12-13 (ADR-091)

A personal best after the day: harder after each solve, until the third miss. Next from the review: a rest day for each week trained; the play-out and the opening run counted as about three positions each; real games played; an honest "since you started" panel. Held for the owner: climbs in public or in the daily count, leaderboards.

## A rest day for each week trained — BUILT 2026-12-13 (ADR-092)

Seven days trained in a run earn a rest day, held up to two; a missed day uses one and the run goes on. Next from the review: the play-out and the opening run counted as about three positions each; real games played; an honest "since you started" panel. Held for the owner: reminders.

## The runs counted by their moves — BUILT 2026-12-13 (ADR-093)

A play-out and an opening run count two of his moves to a position, 1 to 3, in the day's five and in the practice dots, on a lesson day too since ADR-102: the owner chose to give up the turns after the runs. Next from the review: real games played; an honest "since you started" panel; a service-worker update check; a lighter first load.

## Each new version to the phone — BUILT 2026-12-13 (ADR-094)

The app looks for a new version each time it comes into view and takes it at once when nothing is on the board; each answer records its version. Real games played was skipped: his games show 5 to 22 a week in November and games on both play days. Next from the review: an honest "since you started" panel; a lighter first load; a gentler first week.

## Since you started training — BUILT 2026-12-13 (ADR-095)

A card on Progress: every time control played since training began, its rating then and now, and games won against what the ratings predicted, since and in the 20 games before. The done card's rapid line is unchanged (the owner's to change). Next from the review: a lighter first load; a gentler first week; accessibility quick wins.

## A lighter first load — MEASURED, NOT BUILT 2026-12-13

A first visit measured on GitHub in Chromium with the phone's CPU slowed four times (a branch run of `e2e/first-load-measure.spec.ts`, since deleted): on a slow 4G connection (1.6 Mbit/s, 150 ms) the first screen shows at 3.3 s (first paint 3.1 s) after 414 KB (the script 390 KB compressed, the styles 20 KB); on a fast 4G connection (9 Mbit/s, 60 ms) at 1.3 s. The precache is about 3.2 MB compressed on a first visit, of which about 170 KB are font subsets for scripts the app does not use (Cyrillic, Greek, Vietnamese) and 68 KB the picture for shared links; it does not hold up the first screen. Splitting the script would save under a second on the slow connection only. Left as it is; to come back to if new users drop off on the welcome.

## The second six-role review — 2026-12-13

After ADR-089 to ADR-095. Three faults fixed first (ADR-096). The ideas, best first, each still to be argued on its own page before it is built; those marked (owner) change the training or what strangers see and wait for his yes:
1. "Share today" and the climb on Today once the day counts, and one main button on the done card (he finished 14 of 32 sessions, so the done card is seldom reached). "Share today" on Today once the day counts and one main button: BUILT (ADR-105); the climb stays after the day.
2. The board for a screen reader and a keyboard: the position in words and the last move as the board's name, the reply announced, a typed move. BUILT (ADR-098).
3. The training goals on the Progress overview: the play-out and opening measures, each with the games counted toward its 20. BUILT (ADR-097).
4. A warm-up before review (owner): 9 of his 18 unfinished days stopped in or just after review, where he answers 41 to 51%. BUILT (ADR-108), on days with reviews.
5. The king-and-pawn practice as a ladder by distance to queening (owner): 5 wins in 28 starts, most lost on the first move; the test unchanged.
6. "Find the move" as a loop: pass a solved position on; a page of its own for the link preview (owner, for the words strangers see). Passing on: BUILT (ADR-099).
7. Move, capture and solve sounds made on the device, with a switch. BUILT (ADR-101).
8. The trapped piece as the next topic lesson (owner): his weakest theme, 5 of 19.
9. On review, ask what is lost rather than safe or not (owner): 29 of 57 on a two-way question.
Smaller: touch targets under 44 px (the flip button, the lesson bar) and a second time zone for the unit tests on GitHub, both BUILT (ADR-100); the flaky `accounts.spec` hidden by a retry.

## Change policy
Tasks must meet their own measurable acceptance gates. Scope may be simplified, but not by silently fabricating instructional quality or online/offline capability. Update `docs/STATE.md` at the end of each session.

## The Upstream Sea — BUILT 2026-12-13 (ADR-106, owner request "build the whole thing and ship it")

The course as a river of twelve stops, the day's crossing (ferry or bridge), the day's end at dusk, the Map tab. Not built from the design: a second kind of battle on the bridge (needs its own grading), a person's line over the board (ADR-051, ADR-081), a new look.

## The day as one stream of turns — BUILT 2026-12-14 (ADR-107, owner "Both")

The next turn of practice and the test is one pure rule (`nextTurn`, `afterTurn`) with unit tests, replacing six linked checks in the run screen. Next on it: the warm-up and the day's reviews between practice turns (report "Start the day on a win"), added as rules.

## The warm-up — BUILT 2026-12-14 (ADR-108, owner "Both")

A day with reviews opens on two easy positions and one review; the practice asks the rest one after each of its positions. To read after 20 days: days stopped before the lesson (9 of 18 unfinished before), review accuracy (49% before).

## Faults found by reviews of the code — FIXED 2026-12-14 (ADR-108's last list, ADR-109)

Three reviews of the code overnight: five faults in the warm-up, four in the river and the Lichess import (ADR-109), four in shared links, rest days and Progress (ADR-110), all fixed. Open for the owner: whether the crossing should be asked each day; whether "Today counts" should count climbs when the shared card does not; a session begun before midnight.

