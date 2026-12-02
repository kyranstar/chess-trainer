from trainer_pipeline.lesson_builder import Source, write

s = Source("lasker-chess-strategy-1915")
# The text does not say who is to move in either diagram and asks for no move; White is entered.
d13 = s.diagram(13, "w")
d14 = s.diagram(14, "w")

write({
    "id": "lasker-mobility",
    "conceptId": "positional.piece-activity",
    "sourceId": s.meta["id"],
    "title": "Mobility: what the pieces are worth depends on where they can go",
    "locator": "Part I, Chapter III “General Principles of Chess Strategy”, Diagrams 13–14",
    "revision": 1,
    "estMinutes": 4,
    "steps": [
        # "The first chapter" is the book's chapter on elementary combinations (counting attackers
        # and defenders); the paragraph is quoted whole so that "that balance" keeps its meaning.
        {"type": "text", "paragraphs": [
            s.para("In the first chapter, when considering special cases"),
            s.para("Except in certain positions, which are brought about"),
        ]},
        {"type": "board", "fen": d13, "diagram": 13, "orientation": "white"},
        # The e-text prints Diagram 13 inside this sentence, so the sentence is quoted in its two
        # parts, as printed on either side of the board; nothing is joined.
        {"type": "text", "paragraphs": [
            s.para("We will consider one instance from end-game play"),
            s.para("In Diagram 13, White derives no advantage from being"),
            s.para("the exchange to the good, for the Rook has no file"),
        ]},
        {"type": "board", "fen": d14, "diagram": 14, "orientation": "white"},
        {"type": "text", "paragraphs": [
            s.para("In Diagram 14, the numerical equality of forces"),
            s.para("White will assail the Black King’s position on the Queen side"),
        ]},
    ],
})
