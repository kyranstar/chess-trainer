# Lines you walk, puzzles worth asking (ADR-065)

Date: 2026-11-30. Feedback passed on by the owner, to be addressed "in an elegant and best way possible":

- "reviewing the lines is very confusing - its way too fast, and frustrating to work with. I skip reviewing or leave in frustration."
- "some of the puzzles are trivial, like ones where there's only one forced move or something, or they're just not great, and the progression is not great"

The owner's standing instruction is to work autonomously and ship, so the design is my call throughout; it is recorded here so it can be corrected. Two readings were mine: "the lines" are the lines of moves under a result (the only thing in the app that runs at a pace), and "puzzles" covers every position asked, the ones from his own games included.

## What was found

**Lines.** Since ADR-051 a line played itself, one move every 650 ms, to where it is decided: on a tapped chip, after a wrong puzzle move, and when a solution was shown. On the phone (screenshots at 390 by 664 before the change): six moves of both sides pass in under four seconds and the board comes to rest on a position that no longer resembles the one asked, with only the last move marked. Tapping the chip again does not play it again; it returns to the start. The step buttons were the smallest controls on the screen and the forward one was faint. After a wrong puzzle move with a two-line note, the stepper lay under the pinned buttons.

**Puzzles**, on his 213 new puzzles (backup of 30 November) and the pack:

| What | Count |
|---|---|
| Check positions (fixed band 900–1299; his level 1602) | 38 asked, 35 solved, about 20 s each |
| Puzzles with almost no choice (first move from under six legal moves, or a later only-move) | 579 of 8,219 in the pack |
| Puzzles that start by taking back what was just taken | 387 more |
| His puzzles that were one or the other | 25 of 213 |
| One-move puzzles (all mates in one) asked outside "mate in one" | 6 |
| Share solved by concept | hanging pieces 91% at an average rating of 1228; pin 53% at 1354 |
| "Your move" positions already won by about three pawns or more (expected score over 75) | 54 of 183; both of his recent "Good" flags were among them |
| "Your move" positions where the opponent had just taken and his game move took back | 27 of 183 |
| "Your move" positions left to ask under the new rules | 125 of 183, 80 of them not yet asked |

Difficulty was drawn within 150 points either side of (level − 100) with no shape inside a sitting, and when a theme ran short near his level the window doubled downwards as readily as upwards.

## Approaches considered (lines)

1. **Slower autoplay** (say 1.5 s a move). One constant. Any fixed pace is wrong for someone: too fast at the move that needs thought, too slow at the recapture. It leaves the learner a spectator.
2. **A speed setting.** A control for a problem the design should not have; he asked for less, not more.
3. **Chosen: nothing plays itself; one tap is one move.** The pace is the learner's, each move can be looked at for as long as it takes, and the next move can be guessed before it is shown. The forward step becomes the one filled control under the board. The single move that still plays unasked is the one that answers something just done: the engine's reply to a wrong puzzle move or to a move tried by hand, and the first move of a solution that was asked for, each after a beat of 900 ms.

## Design: lines

- A chip tapped puts its move on the board and waits. Tapped again, the position asked is back. A chip carries a small `›` (opens) or `×` (is open).
- The stepper under the chips: back, the moves (each still a button), and forward as a filled button in the line's colour, 68 by 40 points. Disabled and pale at the end of the line.
- After a wrong puzzle move: the move stays, the engine's reply is played after the beat, and it stops. What follows is stepped through. Standing on the move that decides the line, what happened there is said in the place of the number, so nothing under it moves. "Show the answer" and "Try again" share one row there, which gives the line the room it lacked.
- A solution shown: the position with the solution's arrow, then its first move after the beat, then the learner's steps. "Play it yourself" as before (ADR-058).
- A move tried by hand: the engine's reply is played when it is in, and no further.
- A line still ends where it is decided (ADR-045), and going on from there is done by making a move (ADR-055).
- The position stands 700 ms before the opponent's move is played into a puzzle (was 450), and the answer to a right move comes after 550 ms (was 380).
- Under the reduced-motion setting the one unasked move is shown at once, as before.

Not built: autoplay as an option. If it is missed, it is one control beside the stepper and one constant.

## Design: puzzles worth asking

Found by generating legal moves, never from an engine's opinion or a rating (`src/puzzles/quality.ts`):

- **Forced**: the first move is one of fewer than six legal moves, or some later move of the solution is the only legal one.
- **Recapture**: the opponent's move into the puzzle took something and the solution starts by taking back on that square.

Such a puzzle is never drawn as new. It stays in the pack, so one that was missed before still comes back in review. A **one-move puzzle** (a mate in one) is drawn only where mate in one is asked for.

The same for **"Your move"** (`nothingToChoose`, `src/games/ownmove.ts`): a position with fewer than six legal moves, or where the opponent has just taken and he can take back there, is passed over, and the next position of the same moment is asked instead. Positions are asked while the game is within about three pawns either way (expected score 25 to 75; the upper limit was 90).

## Design: progression

`src/puzzles/ladder.ts`. The level (unchanged) says where the learner stands. Inside a sitting the next new puzzle is aimed at level + offset:

- the offset starts at −150;
- +50 after a puzzle solved first try, −100 after a miss;
- kept within −250 and +150;
- drawn from 60 points either side (was 150), widening only as needed, and never from more than 300 under the level while anything else is left;
- a sitting ends with 45 minutes without a puzzle.

It rests where two in three are solved and climbs past the level on a run of solves. It is read from the answers; nothing is stored. The test block keeps its fixed aim at the level (it measures), with the same floor. The baseline is unchanged.

**Checks** are drawn from a band that begins 600 under the level, in steps of 100, never under 900 and never over 1500, once the level rests on 20 answers (`checkBand`). For the owner today: 1000–1399. By the rating formula about nine in ten are solved 400 under one's level, so 4 of 5 remains a pass for someone who has the idea. The band is written into the result's rubric (`check-v2`).

## Not changed

The pack file, the level estimate, review, what is recorded for an attempt, every Progress definition. Answers given before today were drawn under the old rules; the share solved in "Fresh puzzles" will move with the difficulty, as it always has with the level.

## Verification

Unit: the filter on four pack puzzles and on the whole pack (579, 387, 7,253); selection (one-move rule, window, floor, passing over); the ladder (start, steps, limits, sittings, what moves it); the check band; "Your move" limits and the exchange rule; the ring beside a good move. Browser: the tests that waited for a line to stop now step it, and check that nothing but the one reply plays. By eye at 390 by 664 before and after.
