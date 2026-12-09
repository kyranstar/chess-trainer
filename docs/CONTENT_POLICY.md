# Content provenance and legal-use policy

## Rights boundaries
- Chess.com/Chessreps premium courses: LINKS and user-controlled completion tracking only, unless a documented, authorized export or permission applies. Membership does not imply scraping, mirroring, bulk download, or reuse rights.
- Chess.com own game records: prefer official permitted exports or documented PubAPI public-game access with a legal-use review and rate limits. Respect AI-usage restrictions; never train a proprietary ML model from Chess.com course material or scrape protected lesson content.
- Lichess open puzzle database and relevant released database exports: CC0 as stated at https://database.lichess.org/ . Puzzle data is not the same as annotated/human-written instruction. A public Lichess Study's human-written annotation does **not** automatically inherit the puzzle DB's CC0 license.
- Lichess practice and Learn interfaces: use official links. Do not infer that a website's program source license automatically covers third-party course annotations or all written content.
- Steps Method: reference for progression; workbook/manual exercises are copyrighted and not bundled without license.
- Source links, identifiers, course titles, and user-entered notes may be stored as provenance; never bypass paywalls or membership controls.
- Wikipedia (and Wikibooks): CC BY-SA 4.0 (ADR-083). A pinned revision only (its id and the sha256 of its wikitext in `content/sources.json`), fetched once by the pipeline, never at run time. Sentences and captions are cut, never reworded, and found word for word in the revision by `pipeline/trainer_pipeline/lessons.py`; diagrams must equal the article's. The lesson file that holds an excerpt is itself CC BY-SA 4.0 (`licence` in the file); the screen credits it ("Wikipedia · CC BY-SA", with the article, "Wikipedia contributors", the revision, the licence and "An excerpt." one tap away).
- *Predator at the Chessboard* (Ward Farnsworth, CC BY-NC-ND 2.5): linked only, never copied (ADR-083).

## Source registry fields
`source_id, title, author, provider, url, source_type, permission_type(link|cc0|licensed|user-authored|public-domain-reviewed|cc-by-sa), license_url, license_notes, content_version, teaching_level, concepts, access_requirement, online_required, last_reviewed_at`.

## Lesson publishing gate
Before 'Ready for learning' status: human-written verified text or a linked external course; specific lesson objective; prerequisite match; legal content permission; worked/linked example; at least one unseen assessment; correct alternate solutions; sensible hint/feedback; reviewer and date. Drafts don't silently ship.

## Proposed source catalog (verify links, entitlements and levels in Phase 0)
- Chess.com Learn Path: https://www.chess.com/learn (linked, membership access varies).
- Chess.com beginner courses: https://www.chess.com/lessons/skill-level/beginner (linked).
- Chess.com coach study guides: https://www.chess.com/article/view/study-plan-directory (linked; rating-specific guidance, not automatically reusable text).
- Chessreps: https://www.chessreps.com/ (linked; opening course details provided by user).
- Lichess Practice: https://lichess.org/practice (linked; rights separately checked).
- Steps Method: https://www.stappenmethode.nl/en (reference, purchase optional, no bundled chapters).
- Lichess puzzle database: https://database.lichess.org/ (CC0 exercises).

## AI analysis policy
No generative AI required. Never generate teaching text with an LLM as production content by default. **One bounded exception (ADR-079, owner's request of 2026-12-02):** the three lessons in which the rules of the game are learned by making the move are the app's own words, written with an AI model. They state rules only (how a piece moves, check, mate, castling, en passant), one or two sentences a step, each held against the rules library by a test, and the lesson says they are not from a book. Nothing about how to play well may be written this way. Stockfish and tablebases support concrete validation and verifiable PVs; they do not provide psychological explanations. Optional future local LLM may produce non-authoritative drafts behind an explicit opt-in and human review gate, with zero impact on correctness or assessment. **A second (ADR-080, the owner's approval of mockups on 2026-12-02):** the first lesson to solve, "Capture an unprotected piece", says its tasks and what each answer did in fixed sentences about the one position on the board: which piece is unprotected, which piece takes back, what was given for what, what was won. Each is filled in and checked by the rules library (`src/learn/capture.ts`), the positions are Lichess puzzles (CC0) kept by criteria counted from the board and confirmed by Stockfish (`pipeline/trainer_pipeline/lessons.py`), and the lesson says the words are the app's. A sentence that gives advice, says why a plan is good, or is composed when it is shown is still not allowed.

## Known teaching-content gap
The project cannot guarantee a fully offline, comprehensive **human-written course library** without identifying appropriately licensed texts or producing human-reviewed original material. This is a Phase 0 blocking discovery and a labeled product limitation; do not quietly replace missing text with generated material.
