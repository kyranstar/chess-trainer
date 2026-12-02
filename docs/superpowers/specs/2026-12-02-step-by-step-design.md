# "Step by step": a way to look at a position before moving

Date: 2026-12-02. Decision: ADR-071. Asked for by the owner on 1 December; the three steps chosen by him on 2 December.

## Why
His misses are the positions he sat on (40 to 90 seconds: 45% right), not the ones he rushed (under 20 seconds: 78%), and in his own ten-minute games 81 of 103 big mistakes came with five minutes or more left. More time alone does not help; a way to use it might.

## What a person sees
On a puzzle, once it has stood 30 seconds (where hints are allowed), and after any miss: "Step by step". Three steps under the board, the one in hand as the screen's one filled block.

1. Their move: "Does it attack something of yours?" (No / Yes), then "Did it leave something of theirs unprotected?" (No / Yes). The answer is shown on the board and said in one sentence.
2. Your checks and captures: "How many checks do you have?", "How many captures do you have?" (0, 1, 2, 3, 4+). The moves are then shown as arrows and named.
3. Your move, then their reply: the move is chosen on the board and not played; the person plays the other side's best reply; the reply (the puzzle's own line, else the engine's) is shown; "Play …" or "Another move".

"Without the steps" leaves at any point.

## Rules
- Every answer is a fact read from the board or the engine's move. No sentence says what to play or why. No generated text.
- Begun before an answer: the position counts as assisted; the attempt carries `steps` and one tag per question (`steps:<question>:ok|miss`). Begun after a miss: nothing more is recorded.
- Not offered before an answer where a run measures.

## Approaches considered
- Checks, captures, threats alone: nothing asks about one's own move; a threat needs a search to verify.
- A safety check alone: finds no wins.
- Longer systems (Purdy, Kotov) and positional questions (Aagaard): too long for a ten-minute game, or not checkable by the app.
- Chosen: three steps, the first with the owner's own second question ("what does their piece no longer protect").

## Added the same day (ADR-072)
- A further question opens when each of the four first questions is right 8 of its last 10 times: of the move chosen, "Does it leave something of yours unprotected?".
- In the mix the steps are offered before an answer only after a full minute.
- No source is named (the owner: "No source needed").

## Left to later
- Further questions after that one.
- The steps on "Your move" and on own-game questions.
