# The topic loop: lessons in modern words, practice that follows the lesson

Status: approved by the owner on 2026-12-08 ("Otherwise looks good", after the mockups and his answer in §6a). First of three projects; the
other two (Progress by topic, with a replay of the weeks; beginner polish of the session bar
and topic page) get their own design later.

## Why

The owner, 2026-12-08: "Currently I feel like the lessons experience are not great - the
text is first in older english which is a huge barrier. Second, the puzzles are pretty hard
considering we haven't really learned the concept yet. Third, the practice is unrelated. …
I want the app to be a lot more usable and easy for a beginner/a customer. I want the app to
be delightful and insightful."

On sources, the same day: Wikipedia-style open text "sounds good if possible, only if it's
really good"; sentences generated from the position (the ADR-080 pattern, extended) "can
work if we need to, seems unnecessarily expensive"; and, after *Predator at the Chessboard*
(CC BY-NC-ND) was proposed: "Try to use as much fully open stuff as possible".

What the review found (2026-12-08, the live app as a new guest on an iPhone-size screen):

1. 24 of 29 topics open on a 1909–1921 book excerpt ("hostile men… mustered for defense"),
   then a full middlegame position with "Find the book's move".
2. The practice after a lesson is aimed at the overall puzzle level (`ladderAim`: 200 under
   it, climbing). For the owner (level 1625) the first fork puzzle after the fork lesson is
   about 1425. The pack holds 196 fork puzzles under 1100 (94 under 800) that are never
   reached.
3. The practice part alternates the day's topic with "Your move", own-game questions and
   review, and no puzzle names its topic (ADR-054). After a fork lesson about half the
   positions are something else, and the forks do not say they are forks.

## Goals

- A new topic is met in modern English, in at most three short screens of reading, with
  the position on the board.
- Between reading and solving alone there is a guided step: the pattern is named and, on
  the first positions, its targets are ringed.
- The practice that follows a lesson is that topic, and starts easy: most people solve the
  first ones (aim: nine in ten), then it climbs quickly to where they are.
- Where the person's own games hold a moment of the same pattern that they missed, they meet
  it right after, in the same run.
- As much of the content as possible is fully open: CC0, public domain, CC BY-SA.

## Non-goals

- Progress by topic and its animation (project 2). This design only records what project 2
  will need (named practice answers tagged by topic).
- Polishing the session bar, the topic page or Today beyond what the new run needs
  (project 3).
- New topics, or a new order of topics.
- Lessons for the six topics without a good open text (below): they keep what they have.

## Anti-goals (a failure even if it works)

- Any lesson sentence written or reworded by a language model, or by the builder. Open text
  is cut, never reworded (the rules lessons and ADR-080's fixed sentences stay the only
  exceptions, unchanged).
- Copying anything from *Predator at the Chessboard* (CC BY-NC-ND): it is linked only.
- Named, guided practice counting toward the puzzle level or toward a topic being "learned":
  a topic still moves on only by its unnamed test.
- A wall of text: more than three reading screens a topic, or a paragraph that needs
  scrolling on an iPhone-size screen.
- Sentences that explain the screen or the app (the standing copy rule).

## Constraints

- `CLAUDE.md` invariants: no LLM in the teaching path; rights-cleared human-authored
  content; correct rules; engine output as evidence only; offline-first (the lesson, its
  positions and its practice must work with no network once installed); progress never
  destroyed by a new content version.
- `AGENTS.md`: every curriculum item has source, revision, licence, objective,
  prerequisites, assessment; lessons pass the content quality gate before they are active.
- Licences:
  - **Wikipedia and Wikibooks: CC BY-SA 4.0.** Attribution (title, "Wikipedia
    contributors", link to the revision, link to the licence, "excerpt" to say it was cut)
    must be given in a way reasonable to the medium. A cut is a modification, so the lesson
    file that holds an excerpt is itself CC BY-SA 4.0. CC BY-SA 4.0 is one-way compatible
    with GPL-3.0 (the app's licence), and the repository is public, so share-alike is met
    by the file in the repository.
  - **Lichess puzzles and their theme names and one-line descriptions: CC0** (already in
    `content/themes.json` and the pack).
  - **The five books: public domain** (unchanged).
  - **Predator at the Chessboard: CC BY-NC-ND 2.5:** link only.
- Copy rules (memory and ADR-081): no sentence that says what the person can see or how the
  app works; a heading, the task, the position.
- The owner's design rules (ADR-069): one filled block a screen, headings lighter than the
  content, meaning colours (green = course).

## Approaches considered

1. **Swap the text only.** Put a Wikipedia excerpt where the book excerpt is, keep the rest.
   Cheap. Leaves complaints 2 and 3: the practice is still pitched at the overall level and
   still mixed. Rejected.
2. **Keep lesson and practice as separate parts; retarget the practice.** Practice after a
   lesson draws only that topic, from easy. Fixes 2 and 3 mostly, but the person still goes
   from reading straight to solving alone, with a part change between them. Close second.
3. **One run per new topic (chosen).** Read → guided → on your own → from your games, as
   one continuous run inside the day, with the test on a later day as now. Fixes all three;
   reuses the existing lesson player, guided steps (`byHand`), puzzle runner and own-game
   exercises.

On words: the owner chose open human text over generated sentences (A) and over writing by
the app (C), and preferred fully open text to *Predator* (NC-ND).

## Design

### 1. The day

A study day with a new topic becomes:

| Part | What | Unchanged? |
|---|---|---|
| Review | positions due | yes |
| Test | a due topic's test (second, ADR-070) | yes |
| **Lesson** | **Read**, then **Guided** (below) | new content |
| **Practice** | **On your own** on the lesson's topic, then **From your games** | new composition |

The parts strip on Today keeps "Lesson · Practice · Test". A day with no new topic ready
(everything taught, or the next topic offline-only) keeps today's mixed practice.

"Your move" runs and own-game questions that were half of the practice part move to the
end of it ("From your games") and stay in "Just practise" and in the Test part's mix as
now.

### 2. Read (one to three screens)

Each screen is one position on the board and at most about 60 words under it:

- Screen 1: the topic's name as the heading, the Lichess one-line description under it
  (CC0, exact wording from `content/themes.json`: "A move where a piece attacks two or
  more opposing pieces simultaneously."), then the Wikipedia article's first diagram
  on the board with its caption and one to three sentences of the article's lead, cut not
  reworded; a sentence that only repeats the Lichess definition is left out.
- Screens 2–3 (optional per topic): a further diagram of the article with the sentences that
  narrate it; where the article narrates a move in that diagram, the screen is a "Your turn"
  (the existing `try` step): the move is asked, the article's sentence comes after.
- A small credit at the foot of the reading screens: "Wikipedia · CC BY-SA" linking to the
  topic's attribution (title, revision, contributors, licence, "excerpt"). The owner removed
  source lines from board lessons as clutter (96ef097); this one is required by the licence
  and is kept to two words and a link.
- At the end of the lesson, "Read more" (folded, never in the way): the topic's
  public-domain book chapter (on the device, as today) and a link to *Predator at the
  Chessboard* where it has the topic (online).

### 3. Guided (three positions)

Three Lichess puzzles of the topic's theme, chosen once by the pipeline by fixed criteria,
stored as `byHand` steps (the format of `first-capture-unprotected`):

- the theme tag of the topic; the lowest ratings available (aim under 900);
- the learner's first move is the pattern move, confirmed by `src/games/motifs.ts` on the
  board (a fork: afterwards the moved piece attacks two or more pieces, each the king,
  undefended or worth more) and by Stockfish as the best move by a clear margin;
- at least six legal moves, not the middle of an exchange (ADR-065).

The task line is one fixed line per topic, kept in a table in the content (builder's call,
after the builder check: a template on the Lichess theme name gives "Find the capture the
defender."). The lines are instructions, not teaching: "Find the fork.", "Find the pin.",
"Find the skewer.", "Find the discovered attack.", "Mate in one.", "Mate in two.",
"Find the back-rank mate.", "Remove the defender.", "Find the deflection.", "Find the
in-between move.", "Trap a piece.", "Win the unprotected piece." Endgame and opening topics
have no task line and no guided step.

Where the pattern can be confirmed on the board by the rules library, the first move must
pass that test and positions 1 and 2 ring what it is about (builder's call):

| Pattern | Test on the first move | Ringed |
|---|---|---|
| Hanging piece | `motifs.ts` hanging | the unprotected piece |
| Fork | `motifs.ts` fork | the pieces it will attack |
| Pin, skewer | `motifs.ts` pin | the two pieces on the line |
| Discovered attack | `motifs.ts` discovered | the piece the revealed line attacks |
| Mates (in one, in two, back rank, patterns) | the solution ends in mate (rules library); back rank: the mated king on its first rank, its flight squares held by its own pieces | the king |

Topics without such a test (removing the defender, deflection, the in-between move, a
trapped piece) take the Lichess theme tag and the engine check of the pack, and ring
nothing. A hanging-piece pool leaves out puzzles tagged as mates. Position 3 rings nothing.
After the right move: arrows from the moved piece to what it attacks (where computed) and
the reply played, no sentence. After another move: the existing "Try again" / "Show me" of
the guided steps. Nothing is scored.

Recorded as lesson steps (as `byHand` is today), not as puzzle attempts.

### 4. On your own (the practice part, first)

Puzzles of the topic's theme from the pack, named with the topic's task line, no rings,
with the usual result screen. The pool is the guided pool's rule without the rating cap:
the theme tag, and where §3 has a test, a first move that passes it. Topics without a task
line (the six kept topics, endgames, openings) keep today's practice. A topic ladder
replaces the level ladder for these puzzles:

- the first puzzle of a topic's first sitting is aimed well under the person's level and
  never over about 900 (proposal: `min(level − 600, 900)`, floored at the pack's bottom);
- each solve first try steps up by 150 and each miss down by 100 until about eight answers
  on the topic, then by the ladder's usual 50/100;
- the top stays `level + 150` (the ladder's HI);
- a later sitting on the same topic starts where the last one rested.

These answers are tagged `named` and `topic:<conceptId>`, kept, shown in the day's summary
and kept for project 2, and **left out** of the puzzle level (`estimateLevel`) and of the
topic's unseen evidence (`evidenceFor`). Mixed practice and tests stay unnamed and are what
move the level and the course (ADR-054 holds there).

They take the practice part's minutes until two thirds are used, then "From your games".

### 5. From your games (the practice part, last)

Moments from the person's analysed games where `motifs.ts` names the topic's motif
(hanging, fork, pin/skewer, discovered, mate) and the person missed it, newest first,
asked in the missed-move form that exists (own missed moves, ADR-074), named the same way
("Find the fork."). When there are none, or the topic has no motif, the minutes go to the
"Your move" positions as now (unnamed). Guests without games: the topic's practice fills
the part.

### 6. Which topics get which text

Fully open text for about 20 of the 29 topics; the other topics keep their lesson today.
The article is a candidate until its excerpt passes the gate (good, short, accurate, its
diagrams correct on the board).

| Topic | Open text (candidate) |
|---|---|
| Hanging pieces | Wikipedia "Glossary of chess" (hanging / en prise); keeps ADR-080's lesson first |
| Checkmate in one | Wikipedia "Checkmate" |
| Opening principles | Wikipedia "Chess opening" (aims of the opening) |
| Double attack and fork | Wikipedia "Fork (chess)" |
| The pin | Wikipedia "Pin (chess)" |
| Back-rank mate | Wikipedia "Back-rank checkmate" |
| The skewer | Wikipedia "Skewer (chess)" (no lesson today) |
| Mate in two | Wikipedia "Checkmate pattern" |
| Mating with queen or rook | Wikipedia "Checkmate" (basic checkmates) |
| Discovered attack and double check | Wikipedia "Discovered attack", "Double check" |
| Removing the defender | Wikipedia "Undermining (chess)" |
| The Italian Game | Wikipedia "Italian Game" |
| Deflection and attraction | Wikipedia "Deflection (chess)", "Decoy (chess)" |
| The in-between move | Wikipedia "Zwischenzug" |
| Checkmate patterns | Wikipedia "Checkmate pattern" |
| Trapping a piece | Wikipedia "Glossary of chess" (trapped piece) |
| The opposition | Wikipedia "Opposition (chess)" |
| Passed pawns | Wikipedia "Passed pawn" |
| Basic rook endgames | Wikipedia "Rook and pawn versus rook endgame" (Lucena, Philidor) |
| Meeting the Caro-Kann | Wikipedia "Caro–Kann Defence" |
| Piece activity | Wikipedia "Chess strategy" (piece activity) |
| Pawn structure | Wikipedia "Pawn structure" |
| **Kept as today** | Counting attackers and defenders; Seeing the opponent's threat; Defending; Forcing moves; Candidate moves; Using the clock |

Wikibooks *Chess* is used only where an excerpt is better than the Wikipedia one and has no
error; its tactics chapter has errors ("Black will be down the exchange of a queen for a
knight") and is not leaned on.

Guided and on-your-own positions need a Lichess theme for the topic; topics without one
(opening principles, piece activity, pawn structure, the Caro-Kann, the Italian) get Read
only, and their practice stays as today (opening puzzles where the concept has them).

### 6a. Topics already read, and a topic that comes back

The owner, 2026-12-08: "Generally only new topics, unless we need to relearn a lesson
(shown by data) and this should be explained so it doesn't feel repetitive."

- A topic already taught with a book lesson is not taught again because its lesson changed.
- A topic comes back only on evidence, one at a time, in the lesson's place in the day:
  1. its test was not passed (as today, ADR-067);
  2. in the person's analysed rated games, the topic's motif (`motifs.ts`) was missed at
     least 3 times in the last 20 games, and more often missed than taken (builder's call on
     the numbers; never more than one topic a week from this rule).
- It says why in one line of fact, over the run and in "What is in it": "Its test was not
  passed." or "3 forks missed in your last 20 games." No other sentence.
- It does not repeat itself: it opens on the guided positions, new ones (not the ones of
  the first time); the reading is one tap away ("Read again"), not shown; then on your own
  and from your games, as a new topic. Its test follows on a later day as usual.

### 7. Content pipeline and checks

- A new source kind `wikipedia` in `content/sources.json`: article title, pinned revision
  id, retrieval date, licence CC BY-SA 4.0, the rendered plain text of that revision saved
  with its sha256 like the books (fetched once by the pipeline, politely, with a generic
  user agent; never at run time).
- `pipeline/trainer_pipeline/lessons.py` extended: each excerpt sentence is a substring of
  the checksummed revision text (templates such as `{{chessgloss|…}}` rendered to their
  words first); each diagram equals the article's `{{Chess diagram}}` position; each asked
  move is legal and agrees with Stockfish; side to move is stated by the caption or
  narration and confirmed.
- Guided positions selected by a deterministic script from the CC0 pack by the criteria of
  §3; each checked by `motifs.ts` in a unit test and by the engine gate.
- Lesson files that hold an excerpt carry `licence: CC-BY-SA-4.0` and the attribution
  fields; the About page and "What is saved" list Wikipedia as a source.
- A content version bump that keeps every attempt and lesson event (lessons are new ids;
  the old book lessons stay, as "Read more").

### 8. Decisions this changes (for the ADR)

- ADR-054 ("nothing before"): reversed for the guided and on-your-own positions right after
  a lesson; it holds for mixed practice, review and tests.
- ADR-074 (missed moves in the day's practice): kept, moved to the end of the practice part
  and matched to the topic first.
- ADR-076, ADR-078 (book lessons first for their topics): the book chapters become
  "Read more" where an open text passes the gate. A topic already taught with a book
  lesson is not taught again for it (§6a).
- ADR-067 (a test not passed brings the lesson back first): the lesson comes back as in
  §6a, from the guided positions, with its reason in one line.
- `docs/CONTENT_POLICY.md` and `docs/CONTENT_INVENTORY.md`: CC BY-SA added as a source
  class (cut, never reworded; share-alike by the file's licence).

## Verification

- Unit: the topic ladder (start, steps, top, later sitting); `named` answers out of the
  level and the evidence; target rings from the rules library; the planner's new practice
  composition; the excerpt and diagram checks; a topic already taught is not offered again
  for its new lesson, and comes back only on a failed test or the game rule of §6a, with
  its one line of fact and new guided positions.
- Pipeline: `uv run python -m trainer_pipeline.lessons` passes for every new lesson.
- Browser: a new guest who knows the moves goes through a fork day end to end (read, three
  guided, named practice starting under 900, the summary); a guest without games; offline
  after one visit.
- Manual at iPhone size, then the live site in a throwaway browser and in the owner's
  Chrome, as every release.

## Order of release (builder's call)

The fork topic first, end to end, released once the owner has answered on the mockup
row; then the other topics in one round. Each excerpt goes live once it passes the
pipeline gate, marked `ownerReview: pending` like the lessons of ADR-076 and ADR-078.

## Left to the builder

The exact ladder numbers within the aims above; the numbers of the game rule in §6a; which one to three diagrams and sentences
each excerpt takes (judged against the anti-goals); file and component names; how the
attribution link opens; the order the 20 topics are converted in (fork first, as the
mockup).

## Mockups

A row "The topic loop" on the owner's design canvas (2026-12-08): Today with a fork day;
Read (screen 1 with the real Wikipedia excerpt); a "Your turn" from the article; Guided with
rings; On your own, named; From your games; the end of the day. Its four points to decide
(Wikipedia's text good enough; named practice after a lesson; a position from your games
says so in this stretch; six topics keep their lesson) were accepted with "Otherwise looks
good".
