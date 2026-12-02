# An easier start, tests that say what they are, one hard one to finish (ADR-067)

Date: 2026-12-01. The owner, the day the app opened to anyone (ADR-066):

> can you make the puzzle levels more accessible? It should start easier for players who are new to the game, and maybe have one "hard" puzzle at the end or something. Can we take a look and think about how to make this app work for all demographics?

and, flagged from the Test part of that morning's session, on the last of five pawn endings:

> all of these tests had like no feedback and felt out of place, i don't remember learning this and its a bit frustrating

He was shown what was found and a proposal in three parts, with the rest of "all demographics" listed as separate projects in an order, and answered "go for it". The question put to him (does "new to the game" include someone who does not know how the pieces move) was answered by that: yes, as a second slice.

## What was found

**The flag.** A test on "the opposition" (five king-and-pawn endings against the exact table) stood in the Test part of a ten-minute session, which has one minute on its clock; the bar read "4. Test · time is up · Check 5 of 5". He had read the lesson on 21 November in three minutes, failed its test on 23 November, and met the same test again on 1 December with no lesson in between: 1 of 5. After a miss in a test the screen gave one sentence ("Kb5 lets the win go… Only Ka5 kept the win.") and "Next": no second go, nothing on the board, unlike every other exercise. Three defects: a failed test came back without its lesson; a miss in a test taught nothing; a five-position test was begun unnamed under a clock it could not fit.

**A new person's first puzzles.** Everyone started at an assumed level of 1200, so the first puzzle asked was rated about 1050 (the ladder of ADR-065 starts 150 under the level). Simulated over 4,000 runs of the first ten puzzles under those rules (a person of strength *s* solves a puzzle rated *r* with probability 1 / (1 + 10^((r − s) / 400)), the formula the level itself uses):

| Strength | Solves the first puzzle | Misses the first three | Passes a topic test (900–1299, 4 of 5) |
|---|---|---|---|
| 500 | 4% | 66% | 0% |
| 700 | 12% | 32% | 0% |
| 900 | 29% | 8% | 1% |
| 1200 | 70% | 0% | 41% |
| 1600 (the owner) | 96% | 0% | 97% |

The estimate does come down (to about 650 after ten answers for someone at 500), after a run of failures in the first minutes. A topic's test never began under 900, and the topics that wait on a passed test never opened for someone under about 1100. The pack holds 1,489 puzzles rated 400–799, unevenly: 214 mates in one under 600, seven hanging-piece puzzles.

**Nothing teaches the rules.** The first lesson (Lasker, "attack, defense and the unprotected man") assumes them. Lasker's book, the source already cleared and in use, opens with them: Part I, "Board and Men" and "The Moves of the Men".

## Approaches considered

*Where a new person starts.*
1. **Ask before the first puzzle** ("How much chess have you played?") and start from the answer. Puts a person in the right place at once, and is also what decides whether the rules are taught. Costs a screen in a tour that was asked to be concise.
2. **Ask nobody; start everyone low and climb fast.** No screen. A strong player pays with a handful of quick solves; a beginner is spared the failures. The asymmetry is the argument: three misses in the first minute lose a beginner, four easy solves in a row lose nobody.
3. **Read it from the tour's mate in one** (first try, or shown). One observation, and the tour records nothing by decision (ADR-066).

Chosen: 2 as the default for everyone new, and 1 on top of it, as one screen of the tour, because the rules slice needs the answer anyway. Skipping the tour, or the question, leaves the default.

*What a failed test leads to.*
1. **Ask it again on a later day** (what there was). The owner's flag.
2. **Bring the lesson back first, then the test.** Chosen. The risk is that a person who fails everything, or who will not read a lesson twice, is only ever shown old lessons; so a returned lesson that was opened and left gives way to a new one the next day, and the day of the second test always has a new lesson.
3. **Stop gating later topics on a passed test.** A curriculum decision of its own (ADR-029, the prerequisite graph); not taken. With the test's difficulty following the person down, a test is passable at every level, which was the actual wall.

*The hard one.*
1. **The ladder, left to climb.** It already goes past the level on a run of solves, and nobody notices.
2. **One position over the level as the last of a session, said to be so.** Chosen: it is what he asked for, a miss costs the level almost nothing (the formula expects it), and saying it beforehand changes what a miss means. It is about difficulty, not about the position, so "nothing before the answer" (ADR-054) stands.
3. **A separate "challenge" mode.** More surface; not asked for.

## Design

### Where a level starts (`src/metrics/metrics.ts`)
- `startLevel(attempts, chosen, now)`: 1200 for a history whose first counted puzzle answer is before 2 December 2026 (a level already worked out is never moved by a new rule; the owner's is the same number, 1625 on 223 answers); otherwise what the person chose on the way in (500, 800 or 1200); otherwise 800. It is read from the answers, so two devices of one account agree and nothing is migrated. With no answer yet the history begins now.
- `estimateLevel(attempts, start)` is otherwise unchanged.
- The choice is the setting `level.start`, which travels with the account like the look.

### The ladder (`src/puzzles/ladder.ts`, `ladder-v2`)
- A sitting starts 200 under the level (was 150): solved about three times in four.
- While the level rests on fewer than 12 answers, a solve is worth 150 (not 50) and the top is 400 over the level (not 150); a miss takes 100 as ever. What was climbed is kept when the level becomes sure; it only stops rising above 150.
- Simulated with a start of 800: someone at 500 solves the first puzzle 37% of the time (4% before) and misses the first three 12% of the time (66%); someone at 1600 is asked a puzzle rated about 1385 as the fifth.
- `stretchAim`: the session's last position, 200 over the level and never under 100 over it.

### A topic's test (`src/learn/curriculum.ts`, `src/puzzles/select.ts`, `src/ui/runners.tsx`, `src/ui/Today.tsx`)
- **The band follows the level down**: from 600 under it, in steps of 100, never over 1500 and never under 400 (the bottom of the pack). A level resting on fewer than 20 answers may make a test easier and never harder than 900–1299.
- **Positions are looked for** around the middle of the band, or 200 under the level where that is lower (at the bottom of the pack the band cannot be 600 under the level).
- **Where the band holds too few** unseen positions on the topic, it reaches upward 100 at a time, by 600 at most; the band it ended with is the one recorded (`check-v3`).
- **It says what it is and waits**: inside a session a test opens on a card with the topic's name, "5 positions you have not seen, no hints. 4 right passes.", when the lesson was read, "Start the test" and "Not today" (the test is offered again in the next session). This reverses one clause of ADR-029, that a test does not name its topic: the positions still say nothing about it.
- **Its clock counts up** and never says the time is up, like a lesson's (ADR-066).
- **Not passed**: the test is not asked again until the lesson has been gone through again (`again`), and then not on the day of the reading. The lesson is the next thing the day's plan teaches ("Its test was not passed. The lesson once more; the test comes on a later day."), before a new topic. Each failed test brings the lesson back once: opened on an earlier day and left unfinished, it gives way to a new lesson and waits in Learn. On Learn the topic is labelled "Lesson again".
- **A missed pawn ending** (`src/ui/Kpk.tsx`) goes back to the position the move was played in and shows the move and every move that kept the result as arrows, in the colours of "You" and "Best" (ADR-052), under the sentence it always gave. "Try again" is offered in a test too; a second go is not recorded, as elsewhere.
- **The word**: "check" for a topic's five positions is "test" everywhere a person reads it ("Test due", "Take the test", "Test 2 of 5"). The record types keep their names (`check-passed`).

### One hard one to finish (`src/ui/Today.tsx`)
When the Test part's minutes are used up, the answer on screen is followed by one more position instead of the summary: drawn by `stretchAim` from the topic the mixed test would ask next, with "Last one, harder" in the bar and a clock that does not say the time is up. It can be skipped like any puzzle. It is recorded as any new puzzle in the test part is.

### The rules, for someone new to chess (second slice)
- The tour asks once, after its position: "How much chess have you played?" Three answers, each saying what follows: "None, or almost none" (the rules come first; 500), "I know how the pieces move" (800), "I play often" (1200). It shares the tour's second counted step, so the daily count and the server rules are unchanged. Someone new to chess is not asked about Chess.com.
- A topic can have an `audience`. Three topics come before the course, each one lesson from Part I of Lasker's book: the board and the men; how the pieces move; the pawn, and castling. The day's session plans them only for someone who answered "none"; anyone can open them in Learn (first group for that person, last for everyone else). No test; not counted in "N of 29".
- A day of the rules is the lesson and nothing else: practice and test read "after the rules". When a lesson is read the next can follow at once or the day ends. After the third the course begins, at 500.
- The lessons ask nothing. Approaches weighed: (1) ask the moves the chapter narrates: only two pass the lesson gate, and both follow a list of several legal squares, so the question would be a guess that records a miss; (2) a free board to move the men about on: an exercise of the app's own, not the book's, and not built; (3) reading pages with the book's diagrams: chosen.
- The text is 1918's and says so. What is dated ("the object of the game is to capture the opposing King") is listed in ADR-067 and left as printed.

## Not changed
The pack, review, what is recorded for an attempt, every Progress definition, the prerequisite graph. The share solved under "Fresh puzzles" will move with the difficulty, as it does with the level, and now includes one harder position a session.

## The rest of "all demographics"
Separate projects, in the order proposed to the owner: games from Lichess for people who do not play on Chess.com; text at 200% and contrast on the dark looks; the board for a screen reader; the 1918 prose for children and for people who do not read English (the lessons cannot be rewritten or machine-translated under the content rule).

## Verification
Unit: where a level starts and that an old history keeps its number; the ladder while unsure and after; the band at every level and its rubric; a test drawn for every topic at every level from the real pack; lesson-again after a failed test, its turn-taking with new lessons, and when the test returns. Browser: the first five puzzles of a new person; the session's last position; a failed pawn-ending test from the intro card to the lesson coming back; "Not today". By eye at 390 by 664.
