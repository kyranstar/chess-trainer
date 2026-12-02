# Chess Trainer — Claude session contract

Read `AGENTS.md`, `docs/STATE.md`, `docs/PRODUCT.md`, `docs/ROADMAP.md`, and the currently relevant design specification before editing code. These files, not conversation memory, are authoritative. Resolve discrepancies in the decision log; don't silently overwrite decisions.

## On every session
0. **Before anything else, whatever was asked: look for what the owner flagged.** Run `scripts/fetch-practice.sh && node scripts/flags.mjs`. It pulls the latest backup copy from his phone and lists the positions he marked with the flag in the run bar (ADR-059), each with what his screen said. For every flag listed: look at the position and at what the app showed him (deep engine search, `tools/audit`), tell him what you found at the start of your answer, fix it if it is a defect, and mark it with `node scripts/flags.mjs --done <id> "<note>"`. A flag is a request, not a hint. If the fetch fails (no `gh` access, no copy yet), say so in your answer and carry on. Flags and the backup stay under `data/` (git-ignored): the repository is public and they hold his games.
1. Identify git branch, commit, dirty state, executable project status, and current milestone. Reconcile `docs/STATE.md` with the repository.
2. Read the active milestone's acceptance tests and relevant content/legal restrictions.
3. State the smallest useful vertical slice and its verification steps; then implement it.
4. Run tests, type checks, builds and, for UX changes, manual iPhone-size/browser tests. Record actual commands and results.
5. Update `docs/STATE.md`, roadmap acceptance status, design docs when decisions change, and ADRs when architectural changes occur.
6. Leave the repository in a reproducible state: changed files, passing/failing checks, known issues, next explicit task. Do not hide failing tests or claim unverified success.

## Non-negotiable product invariants
- Open to anyone since ADR-066 (2026-11-30): nobody needs an account to start, Google sign-in is optional and keeps progress across devices, and the owner is the admin. Built for a phone first; 15 minutes/day offered to the owner since ADR-070 (it was 30; a longer day can be chosen), 10 to a new person; offline-first PWA; no mandatory paid API; hosting free.
- Privacy: practice stays on the device and, when a person signs in, in a copy in their own account. Nothing else leaves the device except the daily count (ADR-066): counts and a few facts about the device, listed and bounded in `firebase/firestore.rules`, never a position, a move, a game, a Chess.com name or an address, and stated to the person on the "What is saved" page. Any new field in that count is a decision for the owner and a change to that page.
- Real new learning each day, from rights-cleared human-authored content; avoid an endless-only-review experience.
- Chess.com/Chessreps membership content is LINKED, not mirrored; imports require permitted exports or explicit permission. Never scrape, bypass controls, or fabricate course content.
- No LLM in the teaching, content-labeling, correctness, or feedback critical path. Engine output is evidence for concrete positions, not a substitute for an instructor. One bounded exception since ADR-079 (owner, 2026-12-02): the three lessons on the rules of the game, done on the board, are the app's own words; rule facts only, each held against the rules library by a test. A second since ADR-080 (owner, 2026-12-02, from mockups): fixed sentences about one position in the first lessons to solve ("Capture the unprotected bishop.", "No black piece can take back on d4. White has won a bishop."), each worked out on the position by the rules library, the positions chosen by fixed criteria and confirmed by the engine. No advice, no explanation of why, nothing written at the time of use.
- Preserve correct chess rules: all legal moves, check, castling, en passant, underpromotion, draw conditions; never score a sound non-book move as objectively wrong.
- Show sample size, time control, time window and confidence/coverage with derived metrics; don't invent ability scores.
- All attempts and learning events persist locally, survive restart, and can be exported/restored before cloud sync exists.
- New data or app versions never silently destroy progress; test migration and backup/restore.

## Implementation process
Build end-to-end slices, not placeholder pages. Verify the lesson-to-quiz-to-daily-session-to-dashboard loop with seeded fixture data. Use pinned versions. Keep external source access behind adapters and respect documented rate limits. Treat source failures and licensing uncertainty as explicit product states. Do not quietly substitute unreviewed AI-generated curriculum.

## Compaction handoff
Maintain `docs/STATE.md` after each durable milestone; it must contain branch/commit, implemented behavior, verification evidence, blockers, next slice and exact local commands. Any new Claude session can rebuild context solely from this repository.
