import chess

from trainer_pipeline.lesson_builder import Source, write

s = Source("lasker-chess-and-checkers-1918")
# The e-text's drawing of Diagram 1 prints "#K" on g8 (a second black King) where the Knight
# stands, so it cannot be read as a position. The array is given as what it is: the starting
# position, proven by replaying no moves from it (fromMoves: []).
start = chess.STARTING_FEN
d2 = s.diagram(2, "w")

write({
    "id": "lasker-board-and-men",
    "conceptId": "rules.board",
    "sourceId": s.meta["id"],
    "title": "Board and men",
    "locator": "Part I, chapter “The Rules of the Game”, section “Board and Men”, Diagrams 1–2",
    "revision": 1,
    "estMinutes": 4,
    "steps": [
        {"type": "text", "paragraphs": [
            s.para("The game of Chess is played by two armies"),
            s.para("The object of the game is to capture the opposing King."),
        ]},
        {"type": "board", "fen": start, "fromMoves": [], "orientation": "white"},
        {"type": "text", "paragraphs": [
            s.para("To start with, the board must be placed"),
            s.para("The Rooks occupy the corner squares"),
            s.para("The white Queen must be on the white square"),
        ]},
        {"type": "board", "fen": start, "fromMoves": [], "orientation": "white"},
        {"type": "text", "paragraphs": [s.para("The lines of squares now occupied by the men")]},
        {"type": "board", "fen": d2, "diagram": 2, "orientation": "white"},
        {"type": "text", "paragraphs": [
            s.para("To describe the moves of the men on the board", end="by a short symbol."),
            s.para("In the algebraic notation the files are lettered"),
        ]},
        {"type": "text", "paragraphs": [s.para("As symbols for the men the first letters")]},
    ],
})
