# Audits after opening the app to anyone (2026-12-01, ADR-066)

Seven read-only audits were run by subagents after the release, as the owner asked ("keep
looking for more issues… to make this an app I can allow people to use with no problems").
What they found and what was fixed the same day is in ADR-066 (`docs/DECISIONS.md`). This
file keeps what was **not** fixed, so that a later session can pick it up, and the calls the
builder made on the owner's behalf during the round.

## Left from the wording audit (read as a stranger)

| Now | Proposed | Where |
|---|---|---|
| "Skip what you know" opens a run titled `Baseline`; `Continue the baseline`; column `Reading` with `provisional`, `untested`, `pre-test to skip`; `0 of 15 early topics sampled` | title `Skip what you know`; columns `Topic`, `Solved`; no footnote | `src/ui/Today.tsx` (BaselineRun) |
| `Take the check`, `Check due`, `Skip ahead with a pre-test` (the tour and the block say `Test`) | `Take the test`, `Test due` | `src/ui/Learn.tsx` |
| More: eight rows, six empty for a new person; `Insufficient data: no scheduled reviews yet.`; `The scheduler aims for 90% once an item is established`; `Endgame technique, exact`; `Puzzle level 1200 … from 0 unseen positions`; `All time controls` | show a row once it has content; `No X yet.`; drop the scheduler sentence; `Ratings by time control` | `src/ui/ProgressMore.tsx` |
| "Your data and backup" prints the sources' internal notes (`Excerpts are stored without Project Gutenberg branding.`, `positions must be re-derived and proven…`), the engine's node counts and `3 attempts, 0 lesson records` | title, author, year, licence only; `3 answers` | `content/sources.json` via `src/ui/Data.tsx` |
| `Counted from 17 November, when the clock began to be announced…` | remove | `src/ui/ProgressMore.tsx`, `src/schedule/pace.ts` |
| `Using the clock`: "No lesson for this yet; it can still be practised." on a page with no button | hide the topic | `src/ui/Learn.tsx` |
| The two repertoire topics and the repertoire page's `Your courses` / Chessreps wording, shown to everyone | owner decision (STATE) | `content/concepts.json`, `src/ui/Openings.tsx`, `src/ui/Learn.tsx` |
| `100% of games at this level reach it`, `most played at your level` (the level is a default band) | `among players rated 800–999 on Lichess` | `src/ui/Openings.tsx` |
| `New concept`; column `Concept`; `of 29 concepts`; `Concept not found`; `Open the curriculum` | `topic` throughout; `Open Learn` | `Today.tsx`, `ProgressMore.tsx`, `ProgressDetail.tsx`, `Learn.tsx` |
| `This concept now counts as demonstrated`; `Already demonstrated.` | remove; `Passed.` | `src/ui/runners.tsx`, `Today.tsx` |
| `Evidence: Untested`; `untested` on 19 rows | nothing until tested | `Learn.tsx`, `ProgressMore.tsx` |
| `Mixed unseen positions`; `Unseen puzzles`; `unseen left` | `New positions, mixed topics`; `New puzzles`; `new left` | `Today.tsx`, `Progress.tsx`, `Practice.tsx` |
| `Session length`, `Session finished`, `End session` (beside "training") | `Length`, `Training finished`, `End training` | `Today.tsx` |
| `Review what is due: 0 due now, 0 in the queue` | hide until something waits | `Practice.tsx` |
| `Start` on Learn's "Up next" (opens the topic page, not the lesson) | `Open` | `Learn.tsx` |
| `−2.40 for you; the best move gives +5.10.` | add `pawns` | `PuzzlePlayer.tsx` |
| `full attention. Close other tabs first.`; `Your own words, written now, before any engine has looked.` | remove | `PlayDay.tsx` |
| `Three-move solutions` opens a run titled `Long puzzle` | one name | `Practice.tsx` |
| `Major errors`, `decisions`, `plausible range` | `Big mistakes`, `moves`, `95% range` | `Games.tsx`, `Learn.tsx` |
| `New puzzles` and `New positions` for the same count | `New positions` | `Today.tsx`, `Mix.tsx` |
| `Defense and conversion` beside `Caro-Kann Defence`, `Colour` | one spelling | `content/concepts.json`, `Practice.tsx` |
| Day one's plan opens with `1 Review … nothing due` and ends `Test 1 min` | owner's planner decision | `src/schedule/session.ts` |

Topic titles a beginner may not parse (flagged only; they are content): Deflection and
attraction; The skewer; Discovered attack and double check; Removing the defender; Candidate
moves; Forcing moves: checks, captures, threats; King and pawn endings: the opposition;
Passed pawns and the rule of the square; Converting extra material; Meeting the Caro-Kann as
White. 13 of 29 topics have no description line.

## Left from the first-run and accessibility audits

- Back in the tour leaves the site (one history entry per step would fix it); a Chess.com name typed on its last step is then lost.
- "Next part" drops a whole block without a question; three taps end a training at "0 of 10 minutes", and an ended training cannot be started again that day. In a lesson, "Leave" opens the topic page inside the block.
- "Black to move. Find the book's move." on a lesson page that asks no question; "man" for a piece in the 1918 text (the book's word).
- Landscape phone: the wrong-answer message sits under the pinned buttons. At 200% text on a 390-wide phone the pinned buttons cover the question on a puzzle and the run's title is cut to "3.".
- The board cannot be played by keyboard or screen reader anywhere in the app (the tour now has a way through; exercises do not).
- Focus goes to the top of the document on every route change in the app (the tour's steps now take it); the page title is always "Chess Trainer".
- Admin page: a chart's days are reachable by pointer only (3.6 px wide at 90 days); the two bar colours differ by hue only (1.06:1 in dark); the picked-day bar is faint.
- Still true from earlier rounds: white text on the dark looks' red; back links 35 px tall; length chips 40 px.

## Left from the scale, rules and lifecycle audits

- The admin page reads up to 6,000 count rows on each open (12% of a day's free reads). Days older than eight can never change (the rules refuse them), so they could be kept on the owner's device and only the last nine read. At 67 daily people sustained for 90 days the cap starts hiding the oldest days; at 1,000 daily people it hides all but six.
- Count rows carry about 34 automatic index entries each; exempting the unqueried fields from indexing would cut their stored size about tenfold.
- Anonymous sign-in entries accumulate in Firebase Auth (auto clean-up is off, so a returning guest keeps their id).
- No quota alert of any kind: the owner learns of an exhausted day only by opening the console.
- A second sign-in redirect that fails while a guest is open says nothing (the error shows only on the welcome screen).
- The day's tally of sessions, minutes and tour step belongs to the device, so a guest after a sign-out inherits the day's figures; tallies dated in the future linger after a wrong clock is corrected.
- No client-side check of the 16-chunk limit (a copy that large gets "insufficient permissions"); how many rule lookups a many-chunk copy costs is not proven on the live service.
- The blocked screen offers no "delete my data" (the rules now allow it).
- `REVIEW_REPO` (the name of the owner's private backup repository) is built into the public bundle as the default of the admin's "Private copy" field (ADR-048).

## Calls the builder made during the round (every "Ruling" in the work ledger, in order)

- Pre-flight T4→T5: Tour imports `setTourStep` before Task 5 exists — Ruling: create `usage.ts` with the tally functions in Task 4 when the tour needs them (test first there), Task 5 adds the rest — costs nothing if wrong.
- Task 1: Ruling: firebase/service.test.ts stays red until Task 2 rewrites the service (it exercises invites) — Task 1 is gated on rules.test.ts alone — nothing if wrong, Task 2's gate runs both.
- Task 2: Ruling: the anonymous id is kept in ct.anon when it is obtained (countId), not at sign-in — no hook into popup/redirect needed, survives redirects — if wrong, a guest and their account count as two people.
- Task 2: Ruling: a pending deletion (ct.deleting) survives being found "deleted" by a recheck; it is cleared only when the sign-in entry is really removed — a person who never signs in again keeps their entry in Firebase Auth (address only).
- Task 2: Ruling: Gate maps 'blocked' to the old NotInvited screen and AdminPage is a stub until Tasks 4 and 6; e2e/accounts.spec.ts is red until Task 4 rewrites it — tasks 2-3 are gated on unit + emulator tests.
- Task 3: Ruling: a guest is adopted only when the account's database here is the one named after it and holds no practice; the admin's old database and an earlier adopted database are always merged into — a name in storage cannot outrank ct.legacyOwner — costs a copy of the guest's rows in the rare second case.
- Task 3: Ruling: accountToGuest also clears the database's copy.* bookkeeping — a later sign-in as another account could otherwise skip a copy with the same revision number.
- Task 3: Ruling: eraseDevice takes a full Storage (it has to list keys) and leaves ct.fake* — the stand-in server is not the device's.
- Task 4: Ruling: "Today offers 10 minutes" is asserted in Task 9, where the first-day length is built — the plan's Task 4 test named it early — nothing if wrong.
- Task 4: Ruling: "Skip" leaves the tour altogether from any screen (spec: "can be left at any point"); it does not step forward — if wrong, a person who wanted the next screen lands on Today instead.
- Task 4: Ruling: the welcome screen shows the tour's position as a small still board (the owner's chosen fix says "with a board"); the spec's sketch had none.
- Task 4: Ruling: AccountService gains pending() (a redirect sign-in not yet answered) so a guest's app is not drawn and then replaced on the way back from Google.
- Task 4: Ruling: installPack shares one run per database (src/db/pack.ts) because the tour and the app both start one — tested in src/db/pack.test.ts.
- Task 4: Ruling: where the browser refuses storage, the guest lives for the page only (deviceStorage) and the welcome screen says progress will not be kept.
- Task 4: Ruling: a blocked account also gets "Go on without an account" (signs out, back to the guest or the welcome screen) — otherwise a guest who signed in to a blocked address could not reach their own practice.
- Task 4: Ruling: the install card on Today is shown to signed-in non-admins only, once, with "Not now" for good; a guest sees it on Account with "Sign in first".
- Task 4: Ruling: review-focus 5 — the pack is in the service worker's cache, so a first open offline installs it; the test asserts the tour and Today work, not a "needs a connection" note.
- Task 4: found by the gate: the router read the address at first render and listened for changes only after mount, so a change in between was lost (a test that signed in and went straight to another page landed on Today, 1 run in ~3 under load). Fixed in src/app/router.ts. Ruling: no failing test first — the window cannot be driven deterministically; evidence is e2e/accounts.spec.ts repeated 3 times, 135 passed, 0 failed (was 1-3 failures per run) — if the cause was something else, the flake returns and the full-suite runs of later tasks will show it.
- Task 4: Ruling: from here task-done is run with a command whose exit status is the tests' own (no trailing grep).
- Task 5: Ruling: a finished session is tallied once per session id (sessionFinished), where the run screen sees its status become done — the plan said "where a session's status becomes done" without saying the summary can be reopened.
- Task 5: Ruling: `since` is the earlier of the first answer in the database and the first day the device was seen, clamped to the row's day (the rules require since <= dayNum) — so the owner is not "new" on the day counting starts.
- Task 5: Ruling: rows are written one at a time; a refused row is marked sent, an offline one is not — a wrong clock cannot make a retry loop.
- Task 6: Ruling: src/ui/Share.tsx and its unit tests were built here, because the admin page shows the button; Task 7 keeps the placements elsewhere and the link preview.
- Task 6: Ruling: new people are a second chart colour, --ch-b (light #c2660a, dark #d07a1c), beside --ch-a; the grey first tried failed the dataviz validator (chroma, contrast). The pair passes all checks on every look's surface, light and dark.
- Task 6: Ruling: accountRows takes the viewer's uid (to mark "you") in place of an admin flag the profiles do not carry.
- Task 6: Ruling: the cohort table tints a cell by its share (one hue) and always prints the count; the share is in the cell's title, not printed, to keep eight rows readable at 390 px.
- Task 7: Ruling: the tags are built by a tested pure function (src/app/socialTags.ts) that vite.config.ts calls; the plan named only the config.
- Task 8: Ruling: after "Delete for good" the app restarts on the same page as a guest (the delete block is gone); no separate confirmation screen — if wrong, a person is unsure it happened; the Account page says "Not signed in".
- Task 8: Ruling: the Firebase service runs one erase at a time (a fresh sign-in finishes a waiting deletion by itself, and the page asks for it as well).
- Task 8: Ruling: "Erase this device" closes the database, deletes it and every ct.* key, signs an account out, and restarts on the first screen; the data page's text for a guest no longer says a copy is saved to an account.
- Task 9: Ruling: a card with nothing in it is hidden for everyone, not only for new people (one rule; the owner's cards all have data) — local-mode tests that asserted the empty cards now assert the starter card or the card's absence.
- Task 9: Ruling: on Progress a member with no games sees one row (link Chess.com, or "your games are being read"); the admin and local mode keep the ratings card with the owner's starting ratings.
- Task 9: Ruling: "Fresh puzzles" became "New puzzles" and "by concept" became "by topic" where they stood beside "New positions only"; "skipped" on a review block with nothing due reads "nothing due".
- Task 9: Ruling: the length chosen is kept in the device's database under today.length (not carried to other devices); Today waits for it before drawing, so the length does not flip from 30 to 10.
- Task 9: Ruling: the lesson's source line is "author, year, in the book's words"; the title moved into the note behind the i.
- Task 9: Ruling: my new test id `about` clashed with the measure pages' "About this measure"; the page's is `what-is-saved`.
- Final: Ruling: any sign-out the person did not ask for, with a kept answer, is treated as "account gone" and the practice becomes a guest's — also true of a session lost for another reason; that person signs in again and the guest is taken back as theirs — cost if wrong: on a shared device the next person sees that practice until someone signs in.
- Final: Ruling: the reviewer's doubt about the router fix (the flake may have been the double reload) stands as possible; both causes are now removed.
- Final: Ruling: I did not sign the owner back in on his desktop Chrome (choosing his Google account is his to do); the tab is left on the Account page of the fixed build.
- Task 12: Ruling: ten minutes stays the offer until a length is chosen (the plan and spec said 30 after the first finished session) — the tour says "Ten minutes a day"; cost: the two existing friends are offered 10 until they pick.
- Task 12: Ruling: the profile holds 'linked', not the Chess.com name — the admin page needs only yes/no and "What is saved" says the name is not counted; existing names are overwritten at the next open.
- Task 12: Ruling: no change made to the helper repository, the Chess.com import, the Chessreps topics, App Check, a contact line or an age line — each is the owner's decision; listed in STATE "Open decisions".

## Minor findings of the pre-release review, deferred

- Final: minor (deferred): the day's tally (sessions, minutes, tour) and ct.since / ct.anon belong to the device, so a guest after a sign-out inherits the day's figures.
- Final: minor (deferred): no message for a redirect sign-in that failed while a guest is open.
- Final: minor (deferred): no client-side check of the 16-chunk limit (a copy that large gets "insufficient permissions").
- Final: minor (deferred): the blocked screen offers no "delete my data" (the rules allow it).
- Final: minor (deferred): tallies dated in the future linger after a wrong clock is corrected.
- Final: minor (deferred): rule-lookup count of a very large copy is unproven on the live service.
