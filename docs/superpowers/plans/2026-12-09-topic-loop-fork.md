# The topic loop, first slice: forks — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A day whose new topic is "Double attack and fork" runs as one loop: read Wikipedia's
fork lesson (two screens), three guided forks with the targets ringed, then named fork
practice from easy with its own ladder, then forks missed in his own games. A topic already
taught comes back only on evidence (a failed test, or forks missed in his games), opening on
new guided positions with its reason in one line.

**Architecture:** New content fields carry the open lesson (`steps` reused for the read part,
`guided`/`guidedAgain` for the guided part, both checked by the Python gate). A new
`TopicLesson` component plays read → guided, reusing `LessonTry` and `HandLesson`. Named
answers carry `named: true` and are kept out of every measure of strength. The planner marks
the practice part `topic` and the lesson part `comeback`; `Today` composes the practice
part by a pure rule (`topicTurn`). The rest of the 20 topics follow in a later plan.

**Tech Stack:** React 19 / TypeScript / Vite PWA, chessops, Dexie, vitest, Playwright; Python
pipeline with `uv`, python-chess 1.11.2, Stockfish.

**Spec:** `docs/superpowers/specs/2026-12-08-topic-loop-design.md` (approved 2026-12-08). Read
it with this plan.

## Global Constraints

- Node 22 for every npm/npx command: prefix `PATH=$HOME/.nvm/versions/node/v22.23.1/bin:$PATH` (Node 21 fails with Vite 8).
- No new npm or Python dependency.
- No sentence written or reworded by a model or the builder in a lesson: every paragraph, caption and lead-in of the fork lesson is found word for word (whitespace-insensitive) in the rendered pinned Wikipedia revision. If a sentence quoted in this plan is not in the revision, use the revision's sentence unchanged, or leave it out.
- New app words allowed, and no others: "Find the fork." (task line), "Read again", "Read more", "Wikipedia · CC BY-SA", the notice `"<n> forks missed in your last <g> games."`, and the summary fragments of Task 8. The standing rule: no sentence that explains the screen or the app.
- *Predator at the Chessboard* (CC BY-NC-ND): a link at most; nothing copied.
- The lesson file is `CC-BY-SA-4.0`; its attribution names the article, "Wikipedia contributors", the revision, the licence and that it is an excerpt.
- Named answers (`named: true`) never move `estimateLevel`, `unseenAccuracy`/`evidenceFor`, `ladderOffset`, nor a topic's stage.
- Offline-first: the lesson, its guided positions and named practice work with no network once installed; only the two links need one.
- New fields are optional; attempts, lesson events and sessions written before this release read and run as before.
- The repository is public: fixtures hold no personal games or names.
- Commit after each task on a branch `feat/topic-loop-fork`; messages end with the two attribution lines of the session.

## Review Focus

1. A reload in the middle of the guided positions comes back on the same position, not the first screen. → test in Task 6 (`topicProgress` round trip) and Task 9 (e2e reload).
2. Every fork puzzle of the pack already seen: the named part falls through to his games, then "Your move", and the day does not end on "No unseen positions". → `topicTurn` cases in Task 8.
3. Offline after one visit: the fork lesson, guided positions and named practice run with no network. → Task 9 offline test.
4. A day planned before this release (blocks without `topic`/`comeback`) keeps today's interleaved practice. → Task 8 test on a block without `topic`.
5. A topic already demonstrated (the owner's fork) is never planned again for its new lesson; the game rule does not fire twice in a week nor on games older than the last lesson. → Task 7 tests.

---

### Task 1: Named answers kept out of the level, the evidence and the ladder

**Files:**
- Modify: `src/db/types.ts` (Attempt)
- Modify: `src/metrics/metrics.ts` (`moves`, `unseenAccuracy`)
- Modify: `src/puzzles/ladder.ts` (`counted`)
- Test: `src/metrics/metrics.test.ts`, `src/puzzles/ladder.test.ts`

**Interfaces:**
- Produces: `Attempt.named?: true` ("asked with the topic's name right after its lesson; kept, never counted toward the level or the evidence (ADR-083)"). `AttemptDraft` inherits it.

- [ ] **Step 1: Write the failing tests**
  - `metrics.test.ts` › `a named answer does not move the level`: two attempt lists equal but for one extra fresh puzzle `success` at rating 1500 with `named: true`; `estimateLevel(a)` equals `estimateLevel(b)` (level and `n`).
  - `metrics.test.ts` › `a named answer is not unseen evidence`: `unseenAccuracy([named success on theme 'fork'], { themes: ['fork'] }).n === 0`.
  - `ladder.test.ts` › `a named answer does not move the rung`: `ladderOffset` with and without a named success in the sitting is the same.
- [ ] **Step 2: Run** `PATH=$HOME/.nvm/versions/node/v22.23.1/bin:$PATH npx vitest run src/metrics/metrics.test.ts src/puzzles/ladder.test.ts` — expect the three to FAIL.
- [ ] **Step 3: Implement.** Add the field; in `metrics.ts` `moves` and in `ladder.ts` `counted` add `&& !a.named`; in `unseenAccuracy` count a named attempt under `excluded.guided` (it is help-shaped practice, not a test).
- [ ] **Step 4: Run** the same command — PASS; then `npm run typecheck` clean.
- [ ] **Step 5: Commit** `Named answers: kept, and out of the level, the evidence and the ladder`.

### Task 2: What a fork attacks, from the rules library

**Files:**
- Modify: `src/games/motifs.ts`
- Test: `src/games/motifs.test.ts`

**Interfaces:**
- Produces:
  - `attackedTargets(fen: string, square: string): string[]` — the pieces the piece on `square` attacks that are worth attacking (the king, undefended, or worth more: today's `targetsOf`), as squares, sorted; `[]` for an empty square or unreadable FEN.
  - `isForkMove(fen: string, uci: string): boolean` — the move is legal and afterwards `attackedTargets(after, to).length >= 2`. False on any error.
  - `chanceMotif(e: GameEvent): Motif` — the motif of a clear chance as `motifEvents` names it today (`'mate'` when `e.opportunity === 'mate'`, else `motifOfLine(e.fen, ucis of e.bestLine or [e.best])`); `motifEvents` calls it.
  - `CONCEPT_MOTIF: Record<string, Motif>` — the inverse of `MOTIF_CONCEPT` without `other`.

- [ ] **Step 1: Write the failing tests**
  - `attackedTargets` on Wikipedia's lead diagram `r7/3k4/1N6/8/6p1/5R1R/8/2K5 b - - 0 1`: `('b6') → ['a8','d7']`, `('g4') → ['f3','h3']`.
  - `isForkMove('8/8/4kp2/8/N7/1r4P1/6K1/8 w - - 11 63', 'a4c5') === true` (Lichess dsN87: the knight on c5 checks e6 and hits b3); a quiet king move in the same position is `false`; `isForkMove('<any>', 'zz')` is `false`.
  - `chanceMotif` returns what `motifEvents` returned before for the existing fixture events (keep the existing `motifEvents` tests green).
- [ ] **Step 2: Run** `npx vitest run src/games/motifs.test.ts` — FAIL.
- [ ] **Step 3: Implement** by exporting wrappers around `targetsOf`; no change to the tests of `motifOfMove`.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `Motifs: what a fork attacks, and the motif of a chance, exported`.

### Task 3: The topic ladder and the topic's pool

**Files:**
- Create: `src/puzzles/topicLadder.ts`
- Test: `src/puzzles/topicLadder.test.ts`

**Interfaces:**
- Consumes: `isForkMove` (Task 2), `Attempt.named` (Task 1), `Puzzle`, `Aim`, `conceptThemes`.
- Produces:
  - `TOPIC_LADDER = { version: 'topic-ladder-v1', UNDER: 600, CAP: 900, EARLY: 8, EARLY_UP: 150, UP: 50, DOWN: 100, HI: 150, WINDOW: 60, BELOW: 200 }`
  - `TOPIC_TEST: Record<string, (fen: string, uci: string) => boolean>` — `{ 'tactics.double-attack': isForkMove }` (the other topics join in the next plan).
  - `solverStart(p: Puzzle): { fen: string; first: string }` — the position after the setup move and the solver's first move.
  - `topicPuzzles(pool: Puzzle[], concept: Concept): Puzzle[]` — theme match (`conceptThemes`) and, where `TOPIC_TEST` has the topic, a first move that passes it; minus `LESSON_PUZZLES` (Task 5; until then an empty set). Memoised per pool array and concept id (`WeakMap`).
  - `namedAnswers(attempts: Attempt[], conceptId: string): Attempt[]` — `named`, `exerciseKind === 'puzzle'`, that concept, outcome not `skipped`, by `ts`.
  - `topicRung(level: number, bottom: number, answers: Attempt[]): number`
  - `topicAim(concept: Concept, level: number, pool: Puzzle[], attempts: Attempt[]): Aim` — `{ target: rung, window: WINDOW, floor: rung - BELOW }`, `bottom` = lowest rating in `topicPuzzles`.

  `topicRung`: start at `max(bottom, min(level - UNDER, CAP))`; top = `max(start, level + HI)`; for the i-th answer (0-based): `success` → `min(top, at + (i < EARLY ? EARLY_UP : UP))`; `fail` or `assisted` → `max(bottom, at - DOWN)`. All answers on the topic count, across sittings, so a later sitting starts where the last one rested.

- [ ] **Step 1: Write the failing tests** (`topicLadder.test.ts`):
  - `starts well under the level and never over 900`: `topicRung(1625, 400, []) === 900`; `topicRung(1100, 400, []) === 500`; `topicRung(700, 450, []) === 450`.
  - `climbs 150 a solve for eight answers, then 50`: level 1625, bottom 400, 9 successes → 900+150×8 capped at 1775 → `1775`; level 2000 → after 8 successes `2100`, 9th → `2150`.
  - `a miss steps down 100, not under the bottom`: `[fail]` from 900 → 800; level 700 bottom 450 `[fail]` → 450.
  - `assisted counts as a miss; skipped and unnamed answers are ignored`.
  - `a later sitting starts where the last one rested`: answers a week apart give the same rung as answers a minute apart.
  - `topicPuzzles keeps only forks whose first move forks`: a pool of three hand-made `Puzzle` rows tagged `fork` (one whose solver move is `isForkMove`, one not, one tagged `pin`) → one.
- [ ] **Step 2: Run** `npx vitest run src/puzzles/topicLadder.test.ts` — FAIL.
- [ ] **Step 3: Implement** in `src/puzzles/topicLadder.ts`.
- [ ] **Step 4: Run** — PASS. Also log once, in the test `the pack has easy forks`, `topicPuzzles(pack, fork).filter(p => p.rating < 900).length` from `public/packs/lichess-core.json` and assert `>= 40`.
- [ ] **Step 5: Commit** `Topic ladder: named practice starts easy and climbs to the level`.

### Task 4: Wikipedia as a source in the content gate, and the guided-position picker

**Files:**
- Modify: `pipeline/trainer_pipeline/lessons.py`
- Create: `pipeline/trainer_pipeline/guided.py`
- Test: `pipeline/tests/test_lessons.py`, `pipeline/tests/test_guided.py`

**Interfaces:**
- Produces (Python):
  - `render_wikitext(raw: str) -> str` — plain text: drop `<!-- -->`, `<ref …>…</ref>`, `<ref …/>`; `{{chessgloss|a|b}}` → `b` or `a`; each `{{Chess diagram …}}` / `{{Chess diagram small …}}` → its title and caption on lines of their own; other `{{…}}` removed (innermost first, until none); `[[a|b]]` → `b`, `[[a]]` → `a`; `'''`/`''` removed.
  - `wikipedia_diagram(raw: str, number: int) -> str` — the board FEN of the n-th (1-based) `{{Chess diagram` / `{{Chess diagram small` template; params split on `|` at the template's own level: alignment, title, 64 cells, caption; a cell `^[kqrbnp][ld]$` is a piece (`l` White), anything else is empty; `LessonError` if 64 cells are not found.
  - In `validate_lesson`: when `source.get("sourceType") == "wikipedia"`, `text = render_wikitext(raw)` and diagrams are read with `wikipedia_diagram(raw, n)`; a step's `caption` is checked verbatim like a paragraph; `guided` and `guidedAgain` (each a list of hand steps) are checked: legal position, exactly one `accept` move and it is legal, `reply` (if any) legal after it, and with an engine: the move is the engine's first choice by `CAPTURE_MARGIN_CP` at `CAPTURE_DEPTH` (factor the existing capture block into `singled_out(board, move, engine) -> dict` and use it for both); evidence `{"step": "guided <n>" | "again <n>", "fen", "puzzle", "moves": [...]}`.
  - `guided.py`: `python -m trainer_pipeline.guided --theme fork --task "Find the fork." --count 6` reads `public/packs/lichess-core.json` and prints a JSON list of hand steps: `{orientation, fen (after the setup move), say: [], task, accept: [first], rings: fork targets, puzzle, lastMove: setup, reply: third move or absent, pattern: "fork"}`. Criteria, in this order: the theme; no theme containing `mate`; `fork_targets(board, first)` has two or more squares (the same rule as `attackedTargets`: king, undefended, or worth more than the mover); the solver has at least six legal moves; the solver's first move does not take on the square the setup move landed on (not the middle of an exchange); sorted by rating, then id; the first `count`.

- [ ] **Step 1: Write the failing tests**
  - `test_lessons.py` › `test_wikitext_render`: an inline wikitext with a chessgloss, a piped link, a `<ref>`, bold and a small diagram renders to the expected plain string (title and caption kept).
  - `test_lessons.py` › `test_wikipedia_diagram`: the lead-diagram wikitext (copy its 8 rows of cells into the test) reads `r7/3k4/1N6/8/6p1/5R1R/8/2K5`.
  - `test_lessons.py` › `test_a_reworded_caption_is_rejected` (after Task 5 lands the lesson; mark `needs_texts`).
  - `test_guided.py` › `test_fork_targets_match_the_rule`: `fork_targets` on `8/8/4kp2/8/N7/1r4P1/6K1/8 w - - 11 63` with `a4c5` → `["b3", "e6"]`; a quiet move → `[]`.
  - `test_guided.py` › `test_pick_is_deterministic_and_easy`: two runs give the same ids; ratings ascending; all have the theme.
- [ ] **Step 2: Run** `cd pipeline && uv run pytest -q tests/test_lessons.py tests/test_guided.py` — FAIL.
- [ ] **Step 3: Implement.** Keep `fetch_sources.py` unchanged: a Wikipedia source is another `fetchUrl` + `localFile` + `sha256`.
- [ ] **Step 4: Run** `uv run pytest -q tests` — PASS (all 131+ as before plus the new ones).
- [ ] **Step 5: Commit** `Pipeline: a pinned Wikipedia revision as a source; guided positions picked by fixed criteria`.

### Task 5: The fork lesson's content

**Files:**
- Modify: `content/sources.json`, `content/concepts.json`, `content/verification/lessons.json` (regenerated)
- Create: `content/lessons/wikipedia-fork.json`
- Modify: `src/content/types.ts`, `src/content/index.ts`, `src/app/store.ts`
- Test: `src/content/content.test.ts`, `src/content/topic.test.ts` (new)

**Interfaces:**
- Consumes: Task 2 (`attackedTargets`, `isForkMove`), Task 4 (gate and picker).
- Produces (TypeScript):
  - `Concept.task?: string`.
  - `PositionStep` gains `caption?: string`, `arrows?: [string, string][]`, `diagramFen?: string`.
  - `HandStep` gains `reply?: string` and `pattern?: 'fork'`.
  - `Lesson` gains `licence?: 'CC-BY-SA-4.0'`, `attribution?: { article: string; revision: number; url: string; licenceUrl: string }`, `guided?: HandStep[]`, `guidedAgain?: HandStep[]`, `readMore?: { title: string; url: string }[]`.
  - `Source.permission` gains `'cc-by-sa'`.
  - `LESSON_PUZZLES: Set<string>` — every `puzzle` id in any lesson's `byHand`, `guided`, `guidedAgain`.
  - `topicLesson(c: Concept): Lesson | null` — the first of `c.localLessons` that has `guided`.
  - In `store.ts`, `seen` also holds `LESSON_PUZZLES` (a lesson's positions are never asked again as unseen); `topicPuzzles` drops them too.

- [ ] **Step 1: Pin the revision.** `curl -s -A 'chess-trainer-pipeline/0.1' 'https://en.wikipedia.org/w/api.php?action=query&prop=revisions&titles=Fork_(chess)&rvprop=ids|timestamp&format=json'` → `revid`, timestamp. Source entry `wikipedia-fork-chess`: `title` "Fork (chess)", `author` "Wikipedia contributors", `provider` "Wikipedia", `url` `https://en.wikipedia.org/w/index.php?title=Fork_(chess)&oldid=<revid>`, `sourceType` "wikipedia", `permission` "cc-by-sa", `licenseUrl` `https://creativecommons.org/licenses/by-sa/4.0/`, `licenseNotes` "CC BY-SA 4.0. Cut, never reworded; the lesson file is under the same licence.", `fetchUrl` `https://en.wikipedia.org/w/index.php?title=Fork_(chess)&oldid=<revid>&action=raw`, `localFile` `wikipedia-fork-chess-<revid>.wiki`, `sha256` (of the fetched file: `shasum -a 256`), `onlineRequired` false. Run `uv run python -m trainer_pipeline.fetch_sources` → `ok` for every source.
- [ ] **Step 2: Pick the guided positions.** `uv run python -m trainer_pipeline.guided --theme fork --task "Find the fork." --count 6`; the first three are `guided`, the next three `guidedAgain`. Positions 3 and 6 lose their `rings` (the spec rings positions 1 and 2 only).
- [ ] **Step 3: Write `content/lessons/wikipedia-fork.json`**: `id` "wikipedia-fork", `conceptId` "tactics.double-attack", `sourceId` "wikipedia-fork-chess", `title` "Fork", `locator` "the lead, and the example Tissir vs. Dreev, 2004", `revision` 1, `estMinutes` 5, `licence`, `attribution`, `review` `{textCheck: "verbatim against the pinned revision, whitespace-insensitive", moveCheck: "asked move legal and confirmed by Stockfish; guided positions by the fork rule and Stockfish", ownerReview: "pending"}`, and `steps`:
  1. `board`: `fen` `r7/3k4/1N6/8/6p1/5R1R/8/2K5 b - - 0 1`, `orientation` white, `diagram` (its number in the revision, expected 1), `caption` "The white knight forks Black's king and rook. Black's pawn forks the white rooks.", `arrows` `[["b6","d7"],["b6","a8"],["g4","f3"],["g4","h3"]]`.
  2. `text`: `["The attacker usually aims to capture one of the forked pieces. The defender often cannot counter every threat."]`
  3. `try`: `fen` `r5k1/1p1q1pbp/6p1/2Pp4/p4Q2/P4P2/B2B1nPP/2R3K1 b - - 2 34`, `orientation` black, `diagram` (Tissir's number), `diagramFen` `r5k1/1p1q1pbp/6p1/2Pp4/p3nQ2/P4P2/B2B2PP/2R4K b - - 0 33`, `afterDiagramMoves` `["Nf2+","Kg1"]`, `moves` `["f2d3"]`, `before` `["Tissir vs. Dreev, 2004"]`, `after` `["In the final position the black knight forks White's queen and rook; after the queen moves away, Black will win the exchange."]`.
  Then `guided`, `guidedAgain` from Step 2, and `readMore`: the Predator fork chapter only if `curl -sL` of the chesstactics.org page for forks returns 200 and its title names forks; otherwise `[]`.
- [ ] **Step 4: Concept.** `tactics.double-attack`: `task` "Find the fork.", `localLessons` `["wikipedia-fork", "lasker-double-attack"]`, `revision` 2.
- [ ] **Step 5: Write the failing tests** (`src/content/topic.test.ts`):
  - every guided and again step of every lesson with `pattern: 'fork'` passes `isForkMove(step.fen, step.accept[0])`, and where it has `rings`, `rings` equals `attackedTargets(after, to)` sorted;
  - every `arrows` pair of a board step is an attack: `attackedTargets(step.fen, from)` contains `to`;
  - every board/try FEN parses with `positionFromFen`;
  - `LESSON_PUZZLES` holds the six guided puzzle ids and `WiaJA`;
  - the six guided puzzles are not in each other's sets and the two sets do not share a puzzle;
  - `topicLesson(fork)?.id === 'wikipedia-fork'`.
- [ ] **Step 6: Run** `npx vitest run src/content` — PASS after the types are added.
- [ ] **Step 7: Run the gate** `cd pipeline && uv run python -m trainer_pipeline.lessons` — every lesson `ok`, `content/verification/lessons.json` rewritten; `uv run pytest -q tests` — PASS. Commit the regenerated evidence with the lesson.
- [ ] **Step 8: Commit** `Fork: Wikipedia's lesson (CC BY-SA), six guided forks from Lichess (CC0)`.

### Task 6: The topic lesson on screen

**Files:**
- Create: `src/learn/topicLesson.ts`, `src/ui/TopicLesson.tsx`
- Modify: `src/ui/HandLesson.tsx`, `src/ui/LessonPlayer.tsx`, `src/ui/Learn.tsx`, `src/styles.css`
- Test: `src/learn/topicLesson.test.ts`

**Interfaces:**
- Consumes: Task 5 types, `attackedTargets` (Task 2).
- Produces:
  - `topicScreens(lesson: Lesson): TopicScreen[]` where `TopicScreen = { kind: 'read'; board: PositionStep; paragraphs: string[]; step: number } | { kind: 'ask'; step: number }` — a `board` step and the `text` step after it make one read screen; a `try` step is an ask screen.
  - `topicStart(o: { stage: Stage; again: boolean; comeback: boolean; finished: Set<string>; lessonId: string }): { start: 'read' | 'guided'; set: 'first' | 'again' }` — `start` is `'guided'` when `again || comeback`; `set` is `'again'` when this lesson was finished before.
  - `TopicLesson(props: { lesson: Lesson; sessionId: string | null; start: 'read' | 'guided'; set: 'first' | 'again'; onFinished: () => void; onExit: () => void; showExit?: boolean; onOpenLesson?: (id: string) => void })`. Progress under meta `topicProgress:<id>@<revision>` = `{ part: 'read' | 'guided'; index: number }`. Records `local-started` on first open and `local-completed` after the last guided position.
  - `HandLesson` gains `steps?: HandStep[]` (default `lesson.byHand`), `progressKey?: string`, `record?: boolean` (default true). A step with `reply`: after the asked move (or "Show me") the reply is played 400 ms later, then arrows (`who: 'best'`) go from the moved piece's square to `attackedTargets(fenAfterReply, to)`; no sentence.
  - `LessonTry` gains `prompt?: string` (used for "Find the fork."; default as now).
  - `LessonPlayer`: `lesson.guided` → `TopicLesson`.
  - `ConceptStudy` gains `comeback?: boolean`; embedded, it opens the topic lesson when `again`, `comeback`, or not yet taught, with `topicStart`'s answer; `onOpenLesson` switches to that lesson.

  On screen (mockups `Loop-Read`, `Loop-Turn`, `Loop-Guided`): the bar with the part count over all screens (read + ask + guided); read screen: kicker = the concept title, heading = the lesson title, the concept's Lichess line (`THEMES[descriptionTheme].description`) on the first screen only, the board at full width (not movable) with `arrows`, the caption small under it, the paragraphs, at the foot `Wikipedia · CC BY-SA` as a `<details>` whose body gives "“Fork (chess)”, Wikipedia contributors, revision <n> (<date>), CC BY-SA 4.0. An excerpt." with links to the revision and the licence; ask screen: `LessonTry` with `prompt` = concept `task`; guided: `HandLesson` with the set's steps. With `start: 'guided'` a quiet button "Read again" sits in the bar and opens the read screens; their last Continue returns to the guided position where it was. After the last guided position, on the same screen, a folded "Read more" lists the concept's other local lessons (buttons → `onOpenLesson`) and `readMore` links (`target="_blank"`), then Continue → `onFinished`.

- [ ] **Step 1: Write the failing tests** (`topicLesson.test.ts`): `topicScreens(wikipedia-fork)` is `[read(step 0, one paragraph), ask(step 2)]`; `topicStart` for a new topic → read/first; failed test after this lesson → guided/again; game comeback after only the book lesson → guided/first.
- [ ] **Step 2: Run** `npx vitest run src/learn/topicLesson.test.ts` — FAIL.
- [ ] **Step 3: Implement** the pure module, then the components. Reuse `Board`'s `arrows` and `rings`; no new CSS colours (the arrows use the existing `best` style).
- [ ] **Step 4: Run** the test, `npm run typecheck`, and open `#/learn/tactics.double-attack` in `npm run dev` at 390×844: two read screens fit with no scroll; guided rings on positions 1–2 only.
- [ ] **Step 5: Commit** `Topic lesson: read from Wikipedia, then three guided forks`.

### Task 7: The plan: practice named after the lesson, and a topic that comes back

**Files:**
- Modify: `src/db/types.ts` (SessionBlock), `src/schedule/session.ts`, `src/schedule/dayLine.ts`, `src/ui/Today.tsx` (planning calls and the notice over the lesson)
- Create: `src/learn/comeback.ts`
- Test: `src/schedule/session.test.ts`, `src/schedule/dayLine.test.ts`, `src/learn/comeback.test.ts`

**Interfaces:**
- Produces:
  - `SessionBlock.topic?: true` (practice: named practice of the day's lesson) and `SessionBlock.comeback?: 'test' | 'games'` (lesson: back on evidence).
  - `PlanInput.comeback?: { conceptId: string; notice: string } | null`.
  - In `planSession`: `again` → `learn.comeback = 'test'` (notice `LESSON_AGAIN` as now); otherwise, when `input.comeback` names a topic, that topic takes the lesson's place with `comeback: 'games'` and its notice; `apply.topic = true` when the practice target is the lesson's topic and it has a `task`.
  - `isComeback(b: SessionBlock): boolean` — `!!b.comeback || isLessonAgain(b.notice)`; `Today` shows the notice over the lesson when it is true; `dayLine` says `learn.notice` (after the test sentence when a test leads) for `comeback === 'games'`.
  - `COMEBACK = { GAMES: 20, MIN_MISSED: 3, WEEK_MS: 7 * 86_400_000 }`, `MOTIF_PLURAL: Partial<Record<Motif, string>> = { fork: 'forks' }`.
  - `gameComeback(o: { games: GameRecord[]; statuses: ConceptStatus[]; sessions: SessionRecord[]; now: number }): { conceptId: string; notice: string } | null` — candidates: topics taught or demonstrated, with a `topicLesson` and a motif with a plural; per candidate, the last `GAMES` analysed games (`rated !== false`) that ended after its `lastTaughtAt`; chances (`clearChances`) whose `chanceMotif` is the topic's: `missed` = not taken, `taken`; fires when `missed >= MIN_MISSED && missed > taken`; the most missed wins, then course order; never when a session of the last `WEEK_MS` has a lesson block with `comeback: 'games'`. Notice: `` `${missed} ${plural} missed in your last ${g} games.` `` with `g` the games looked at.
  - `Today` passes `comeback: gameComeback({ games: myGames ?? [], statuses: learner.statuses, sessions: history, now })` to both `planSession` calls.

- [ ] **Step 1: Write the failing tests**
  - `session.test.ts`: a fork pick with `task` → `apply.topic === true`; a pick without `task` → undefined; a failed test → `learn.comeback === 'test'`; `comeback` input → its topic in the lesson's place, `comeback: 'games'`, its notice; a demonstrated fork and no comeback → the next new topic, not fork (Review Focus 5).
  - `comeback.test.ts` (games built from `src/games/fixtures` shapes; no personal data): 3 missed and 1 taken fork chances → fires with "3 forks missed in your last N games."; 3 missed and 3 taken → null; misses only in games before `lastTaughtAt` → null; a `comeback: 'games'` session 3 days ago → null; one 8 days ago → fires.
  - `dayLine.test.ts`: a games comeback says its notice.
- [ ] **Step 2: Run** `npx vitest run src/schedule src/learn/comeback.test.ts` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `Planner: practice named after a topic's lesson; a topic comes back on evidence, with its reason`.

### Task 8: The practice part of a topic day

**Files:**
- Create: `src/schedule/topicPractice.ts`
- Modify: `src/ui/Today.tsx` (practice turns, summary), `src/ui/runners.tsx` (`PuzzleStream`, `topicPicker`), `src/ui/PuzzlePlayer.tsx`, `src/ui/Games.tsx` (`OwnGameDrill`)
- Test: `src/schedule/topicPractice.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 2, 3, 7.
- Produces:
  - `TOPIC_SHARE = 2 / 3`.
  - `topicTurn(o: { spentSec: number; budgetSec: number; puzzlesLeft: boolean; drillsLeft: boolean; movesLeft: boolean }): 'named' | 'games' | 'move' | null` — `named` while `spentSec < budgetSec * TOPIC_SHARE` and puzzles are left; then `games` if drills are left, else `move` if moves are left, else `named` if puzzles are left, else `null`.
  - `topicDrills(games: GameRecord[], concept: Concept): DrillPosition[]` — `drillPositions(games)` whose event's `chanceMotif` is `CONCEPT_MOTIF`'s for the concept (none when it has no motif), newest first.
  - `topicPicker(pool: Puzzle[], concept: Concept, level: number, attempts: Attempt[], seed: string): Picker` — `selectPuzzles(topicPuzzles(pool, concept), { ...topicAim(...), count: 1, exclude, seed })`.
  - `PuzzleStream` / `PuzzlePlayer` gain `task?: string`: the heading is the task and under it "<side> to move."; the attempt is recorded with `named: true`.
  - `OwnGameDrill` gains `topic?: { conceptId: string; task: string }`: the heading is the task; the game reference (`gameRef`) is said under it before the answer; the attempt carries that `conceptId` and `named: true`.
  - In `Today`, when `block.kind === 'apply' && block.topic` the turn comes from `topicTurn` (latched per `testIndex` like the others): `named` → `PuzzleStream` with `topicPicker` and `task`; `games` → `OwnGameDrill` with the next untried `topicDrills` and `topic`; `move` → `OwnMoveDrill` as now (unnamed); no sense questions. A block without `topic` runs as today.
  - Summary: `levelMoved` leaves named answers out; the "<topic> read" row becomes `<title> read · <s> of <n> on your own, up to <r>` (named puzzles of the session on that concept; `r` the highest rating solved, the clause left out when none was solved) and, when any, a row `<s> of <n> from your games`.

- [ ] **Step 1: Write the failing tests** (`topicPractice.test.ts`): `topicTurn` at 0 s of 600 → `named`; at 400 s with drills → `games`; at 400 s, no drills, moves → `move`; at 400 s with nothing but puzzles → `named`; at 100 s with no puzzles and drills → `games` (Review Focus 2); everything empty → `null`. `topicDrills` keeps a fork chance and drops a pin chance; a concept with no motif → `[]`.
- [ ] **Step 2: Run** `npx vitest run src/schedule/topicPractice.test.ts` — FAIL.
- [ ] **Step 3: Implement**, then wire `Today`. When `topicTurn` returns `null`, the practice part ends (`finish()`).
- [ ] **Step 4: Run** the test, `npm run typecheck`, `npm test` (all unit tests).
- [ ] **Step 5: Commit** `A topic day's practice: named forks from easy, then forks from his games`.

### Task 9: The loop in the browser

**Files:**
- Create: `e2e/topic-loop.spec.ts`
- Modify: `e2e/helpers.ts`

**Interfaces:**
- Produces: `seedLessonEvents(page, events: { conceptId: string; lessonId: string | null; type: LessonEventType; ts: number }[])` — writes rows (with `uuid`, `deviceId`, `tzOffsetMin`, `url: null`) into the `lessonEvents` store of the `chess-trainer` IndexedDB database, then reloads.

- [ ] **Step 1: Write the tests**
  - `a fork day: read, three guided, named practice from easy, the summary`: a guest who knows the moves; seed `local-completed` and `check-passed` two days ago for `safety.hanging-pieces`, `safety.counting`, `safety.threat-scan`, `mate.in-one`, `opening.principles`; Today names "Double attack and fork"; start; the read screen shows the Lichess line and "Wikipedia · CC BY-SA"; the ask screen says "Find the fork." and accepts Nd3; three guided positions with rings on the first two, each solved with "Show me" or the move (`data-answer`); a reload on the second guided position comes back to it; practice: the heading is "Find the fork." and the first puzzle's rating (`data-rating` on the puzzle, add it if absent) is under 900; end the day; the summary row says "Double attack and fork read · " and "on your own".
  - `a guest without games: the practice part is forks to the end` (no own-game drill appears).
  - `offline after one visit: the fork lesson and its practice run` (pattern of `e2e/offline.spec.ts`).
  - `a test not passed brings the topic back on new guided positions, the reading one tap away`: seed the fork lesson completed and `check-failed` after it; the lesson part opens on a guided position whose puzzle is in `guidedAgain`; "Its test was not passed." over it; "Read again" opens the read screen.
- [ ] **Step 2: Run** `npx playwright test e2e/topic-loop.spec.ts` — PASS on both projects (iphone-webkit, desktop-chromium); fix what fails in the task that owns it.
- [ ] **Step 3: Run** `npm run check` — all green (record the counts).
- [ ] **Step 4: Commit** `End to end: a fork day, a guest without games, offline, and a topic back after a test`.

### Task 10: Decisions, sources, release

**Files:**
- Modify: `docs/DECISIONS.md` (ADR-083), `docs/CONTENT_POLICY.md`, `docs/CONTENT_INVENTORY.md`, `src/ui/About.tsx`, `docs/STATE.md`, `docs/ROADMAP.md` if it lists the slice

- [ ] **Step 1: ADR-083** "The topic loop, first for forks — accepted 2026-12-08": the owner's words; what reverses ADR-054 (named positions right after a lesson), what moves ADR-074 (missed moves at the end of the practice, matched to the topic), ADR-076/078 (book lessons become "Read more"), ADR-067 (a failed test brings the topic back on new guided positions); §6a's rule with its numbers (`COMEBACK`) and `TOPIC_LADDER`'s, as the builder's calls; named answers out of the level and evidence.
- [ ] **Step 2: Sources.** CONTENT_POLICY: CC BY-SA 4.0 as a source class (cut, never reworded; attribution on screen; the file under the same licence). CONTENT_INVENTORY: the article, its revision, sha256, what was taken. About: one sentence after the books: the lesson on forks is cut from the Wikipedia article "Fork (chess)" (Wikipedia contributors, CC BY-SA 4.0), and its file is under the same licence.
- [ ] **Step 3: Verify.** `npm run check`; `cd pipeline && uv run pytest -q tests`. Record the exact counts.
- [ ] **Step 4: Release** (the owner's standing instruction: ship and report): merge `feat/topic-loop-fork` into `main`, push, `scripts/deploy-pages.sh kyranstar`, wait until the live `index-*.js` is the new build, run `npx playwright test --config data/playwright.smoke.config.ts live-082 live-081 live-080 live-067 live-066 live-079`, a throwaway live check of `#/learn/tactics.double-attack` (read screen, credit, guided rings), then "Update now" in his Chrome and check level and course are unchanged.
- [ ] **Step 5: STATE.md** row with the commands and counts, the next slice (the other topics of the spec's table), and a note that his own fork topic is already learned, so he meets the new lesson in Course, not in his day.
- [ ] **Step 6: Commit and push** `ADR-083 and state: the topic loop for forks, released`.
