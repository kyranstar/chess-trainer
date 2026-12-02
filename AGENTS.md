# Permanent engineering and educational quality standards

## Product decisions
- The objective is improvement in *real games* through a systematic course, practice and feedback loop; the objective is not maximizing streaks, puzzle counts or time spent. Since ADR-069 (owner, 2026-12-01) the app does show a person how they are doing, as four signals with one colour each: the run of days trained, the puzzle level, the course, and results in real games. They are there to make progress visible, not to be the goal: a day counts only when training was done, nothing is awarded for time spent, and no signal is invented (each is read from recorded answers, tests passed or games played).
- Product must teach new concepts regularly and test retention on unfamiliar positions, not just replay solved exercises.
- For the user's current ratings (Daily 772, Rapid 457, Blitz 423, Chess.com Puzzles 1617), begin with a diagnostic, not assumptions about proficiency. Puzzle and game ratings are not interchangeable.
- Treat Rapid and Daily as distinct cohorts; Blitz performance is valuable but noisy and not the sole optimization target.

## Chess integrity
- Use a mature chess library as the source of truth for legality, FEN, SAN/PGN, castling, promotions, draw rules and repetition; do not implement your own rules engine.
- Test position orientation, import/export round trips, tablebase game outcomes, alternative valid tactical solutions, and chess puzzle 'opponent setup move' semantics.
- For a puzzle, accept any verifiably equivalent winning/checkmating move where multiple answers exist, with an explicit policy for ambiguous exercises.
- Engine evaluation and error classification must record engine version, settings, analysis depth/nodes, position, point of view, and reproducible evidence. Never equate a centipawn swing with a definitive psychological or conceptual error.

## Teaching and content
- Every curriculum item must have a source or author, revision, license/permission, learning objective, prerequisites, and valid assessment(s).
- Distinguish source *link* (course stays on provider site) from rights-cleared *local content* (app can store and render). No extraction or paraphrase of protected lessons into a substitute course.
- New lessons only become active after passing the content quality gate: factual correctness, teachability, level appropriateness, prerequisites, concrete transfer task, useful feedback and provenance.
- The rules of the game (how the pieces move, check, mate, castling, en passant) are taught by making the move on the board, in the app's own words (ADR-079, owner 2026-12-02): rule facts only, a line or two a step, each held against the rules library by a test, and said in the lesson not to be a book's. The first positions to solve are also said in the app's own words (ADR-080, owner 2026-12-02, from mockups): fixed sentences about one position (which piece is unprotected, what takes back, what was won), each worked out on the position by the rules library and held by a test; the positions are Lichess puzzles (CC0) chosen by fixed criteria and confirmed by the engine. Everything else about how to play well stays a book's words or a linked course.
- No invented instructional facts, synthetic citations, or unverified engine-based claims. An unsupported position is 'needs review', not a published teaching example.

## UX and reliability
- One-tap resume for today's session. Three clear destinations since ADR-069: Today, Course (what Learn and Practice were: the topics, and every way to practise from there), Progress (what a person follows, with every statistic one tap away). Users can see why a task is scheduled and replace it if needed.
- When a linked course opens in another app/site, show an honest return/complete/check-understanding flow; don't claim to auto-observe partner-platform completion.
- Mobile touch targets, accessible contrast, board coordinates, flip option, undo only where pedagogically appropriate, no forced hints, clear explanation before/after according to lesson policy.
- Offline available content, attempts, review scheduler and dashboards must work with no network and no local Mac worker. Linked protected courses may be unavailable offline; label them clearly.
- Every IndexedDB schema migration is tested against a real previous schema. Explicit backup/export and restore are required before significant user data accumulates.

## Measurement
- Immutable practice attempt and game-analysis records; separate observed values, inferred labels and unsupported hypotheses.
- Cohort filters, sample-size/uncertainty badges, analysis coverage, definitions and drill-down provenance for every game-quality metric.
- Avoid scalar 'overall mastery' and unexplained percentages. Repeated-item success is not generalizable to unseen-item skill. The puzzle level shown since ADR-069 is the existing estimate from unseen puzzles, always called a puzzle level and never a playing strength.
- Review policies are versioned. A change to scheduling algorithm must never retroactively corrupt history.

## Security and cost
- No credential harvesting, membership cookies, paid API keys or private user data in source control or remote logging. The one thing sent for the owner's dashboard is the daily count of ADR-066 (`UsageDay` in `src/account/types.ts`): counts only, its fields listed and bounded in the server rules; it is not a place for anything else.
- Optional future sync needs conflict-safe append-only event identity, retries, idempotency, authentication, encryption in transit, and exportability.
- Test plan must be runnable locally without cloud credentials or hosted endpoints.
