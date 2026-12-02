# A redesign of what is shown and how (ADR-069)

Date: 2026-12-01. The owner:

> I want to do a full redesign of the information and how we lay it out. right now the app is cluttered and confusing. I'd like us to take a look to see where we can remove unimportant elements or reorganize conceptually or visually to be easier to understand. I also think the home page is an eyesore and I don't even read all of the wall of text, nor would I expect a customer to. We should sell the value prop of the app better and give people indications of their progress/gamification. Our end product should be a high quality elegant app with a clear purpose and product that is communicated well and easy to use

## What was found

Every main screen was captured at 390 by 664 with his data and as a new person, and what is on it counted (`data/shots/r21audit.spec.ts`):

| Screen | Height | On it |
|---|---|---|
| Progress | 6.6 screens | 170 numbers, 16 text sizes, more than 20 cards |
| Practice | 3.7 screens | 28 links in 6 groups |
| Learn | 4.9 screens | 12 headings, 33 links |
| Today after training | 1.7 screens | a table of 8 rows, then the plan again |
| Today before training | 1.5 screens | a plan of 4 numbered rows, 3 buttons, 4 notes |

Learn and Practice both list the topics, one by state and one by "N of M solved first try". Today showed a plan and nothing about how the person is doing. The first screen said what the app contains.

## Decisions asked of him

1. **Signs of progress.** Offered: days trained and the run of them; the course as a path; a level that rises; results in real games. He chose all four. The first and third reverse lines of `AGENTS.md` (no streak-chasing, no ability scores), which were reworded.
2. **Visual scope.** Restructure and keep the three looks (not a new identity).
3. **Process.** Mockups first: a private design canvas with four screenshots of the app as it was and six proposed screens.

His reactions to the canvas: "easy and fun!"; then, to the first version, "I like the mockups, but we should still have more visual variety. Right now the headers clash with the numbers. The black is really aggressive. I find my eyes lost on the pages, but I should be directed."; and to the revision, "Wow, looks way better. Love it".

## Approaches considered

*Where the eye goes.*
1. **Everything in cards of equal weight** (the first mockups): tidy, and nothing leads.
2. **One filled block a screen for the one thing to do or know; the rest white and quiet.** Chosen after his second reaction.
3. **A different layout per screen with illustration.** A new identity, which he did not ask for.

*How progress is shown.*
1. **Numbers in a row of like tiles**, all in the text colour: this is what clashed with the headings.
2. **One colour per meaning, and a different form for each**: a chip with a flame and ticked days (amber), a number with the week's change (blue), a ring (green), a number with the last game's change (violet). Chosen. The colours are the same in every look, like the verdict marks.

*What becomes of the plan.*
1. Keep the four rows open (what there was).
2. **A title, one sentence and a strip of the parts; the rows with their reasons one tap away in the same block.** Chosen: "users can see why a task is scheduled" (`AGENTS.md`) still holds.
3. Drop the reasons. Not chosen.

## Design rules for every screen

- One filled block: the look's main colour (`--felt` on `--felt-ink`), radius 22, with the one button inside it in the reverse colours.
- Headings at weight 600, an h1 of 1.4rem; a page's title never outweighs what is on the page. Studio's ink is a slate.
- In a tile: a small regular label, one bold number in its meaning colour, a small line under it.
- Amber is the run of days, blue the puzzle level, green the course, violet real games; each has a soft ground and an ink, tested for contrast in every look and mode.
- Secondary actions are links. Anything a person does not need every day is one tap away, not removed.

## The screens

1. **First screen**: "Get better at chess in ten minutes a day.", one sentence, the board, Learn / Practise / Improve, "Try a position".
2. **Today** before training, after it, on a play day and on a new person's first day (built in the first part; see ADR-069).
3. **Course**: Learn and Practice as one screen. A ring and "N of 29 learned"; "Up next" as the filled block; the topics in six groups with a count each, the open group listing its topics with a tick, a half or nothing and a label only where something is due; the ways to practise as three chips. Three tabs: Today, Course, Progress.
4. **Progress**: the filled block is real games (rating, its line, one sentence on early blunders); three tiles (run of days, puzzle level, course); the last four weeks as a strip; one thing to look at; "All statistics" for every card that exists today.

## Order

Today and the first screen; Course and the three tabs; Progress. Each is shipped when its tests pass.
