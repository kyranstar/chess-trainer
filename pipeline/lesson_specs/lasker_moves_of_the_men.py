from trainer_pipeline.lesson_builder import Source, write

s = Source("lasker-chess-and-checkers-1918")
d2w = s.diagram(2, "w")
BISHOP = "The Bishop moves along an oblique line"
QUEEN = "The Queen has the power of both Rook and Bishop"
KNIGHT = "The Knight moves neither in rank nor file nor diagonal"

write({
    "id": "lasker-moves-of-the-men",
    "conceptId": "rules.moves",
    "sourceId": s.meta["id"],
    "title": "The moves of the men: Rook, Bishop, Queen, King, Knight",
    "locator": "Part I, chapter “The Rules of the Game”, section “The Moves of the Men” (The Rook; The Bishop; The Queen; The King; The Knight), Diagram 2",
    "revision": 1,
    "estMinutes": 8,
    "steps": [
        {"type": "text", "paragraphs": [s.para("Each of the six kinds of men moves in a different way.")]},
        {"type": "board", "fen": d2w, "diagram": 2, "orientation": "white"},
        {"type": "text", "paragraphs": [
            s.para("The Rook may move forward, backward or sideways"),
            s.para("In Diagram 2, for instance, the Rook could move"),
        ]},
        {"type": "board", "fen": d2w, "diagram": 2, "orientation": "white"},
        # Not asked as a move: the text lists five squares for the Bishop and a reader cannot know
        # which one "the book's move" is (and the engine prefers a Queen move here). The last
        # sentence of the paragraph is left out: the e-text prints "fi" for f1 in it.
        {"type": "text", "paragraphs": [
            s.para(BISHOP, end="by capturing the Knight, to f7."),
            s.para(BISHOP, begin="He may not move, however, to g8", end="after capturing the Knight."),
        ]},
        {"type": "text", "paragraphs": [s.para("As the Bishop is confined to squares of the same color")]},
        # The sentence between these two lists the Queen's squares in Diagram 2 and is left out:
        # the e-text prints squares the Queen on d6 cannot reach ("e3", "f1", "b5", "ds").
        {"type": "text", "paragraphs": [
            s.para(QUEEN, end="as long as her path is clear."),
            s.para(QUEEN, begin="Like the Rook and Bishop she has the power"),
            s.para("The Queen is by far the most powerful of the pieces."),
        ]},
        {"type": "board", "fen": d2w, "diagram": 2, "orientation": "white"},
        {"type": "text", "paragraphs": [
            s.para("The King, like the Queen, moves and captures in any direction"),
            s.para("To save the King from untimely death"),
            s.para("The white King in Diagram 2 has only three squares"),
        ]},
        {"type": "board", "fen": d2w, "diagram": 2, "orientation": "white"},
        # Not asked as a move either: six squares are listed before the one the text goes on with.
        {"type": "text", "paragraphs": [
            s.para(KNIGHT, end="square of different color."),
            # the book's footnote to that sentence, without the e-text's "[Footnote: ...]" bracket
            s.para(KNIGHT, begin="It may be helpful to consider", end="at right angles to them."),
            s.para(KNIGHT, begin="For instance, in Diagram 2 the Knight", end="In moving to d6 he would capture the Queen."),
        ]},
        {"type": "text", "paragraphs": [
            s.para("His move would be in no way obstructed"),
            s.para("The strength of the Knight is ordinarily regarded"),
        ]},
    ],
})
