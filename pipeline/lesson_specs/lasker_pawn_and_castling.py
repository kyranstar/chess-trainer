from trainer_pipeline.lesson_builder import Source, after, write

s = Source("lasker-chess-and-checkers-1918")
d2 = s.diagram(2, "w")
d3w = s.diagram(3, "w", "KQkq")
d3b = s.diagram(3, "b", "KQkq")
d4 = s.diagram(4, "w")
PASSANT = "There is one peculiar rule to be remembered"
CASTLE = "White, in \"castling King's side\""

write({
    "id": "lasker-pawn-and-castling",
    "conceptId": "rules.pawn-castling",
    "sourceId": s.meta["id"],
    "title": "The moves of the men: the Pawn; castling",
    "locator": "Part I, chapter “The Rules of the Game”, section “The Moves of the Men” (The Pawn; Castling), Diagrams 2–4",
    "revision": 1,
    "estMinutes": 6,
    "steps": [
        {"type": "board", "fen": d2, "diagram": 2, "orientation": "white"},
        {"type": "text", "paragraphs": [s.para("It remains to describe the move of the Pawn")]},
        {"type": "board", "fen": d2, "diagram": 2, "orientation": "white"},
        {"type": "text", "paragraphs": [s.para("The Pawn may capture only diagonally")]},
        {"type": "text", "paragraphs": [s.para(PASSANT, end="captured just the same.")]},
        {"type": "board", "fen": after(d2, ["h5", "g5"]), "diagram": 2, "diagramFen": d2, "afterDiagramMoves": ["h5", "g5"], "orientation": "white"},
        {"type": "text", "paragraphs": [s.para(PASSANT, begin="For instance, in Diagram 2, if the white Pawn stood on h5", end="capture him with his Pawn.")]},
        {"type": "board", "fen": after(d2, ["h5", "g5", "hxg6"]), "diagram": 2, "diagramFen": d2, "afterDiagramMoves": ["h5", "g5", "hxg6"], "orientation": "white"},
        {"type": "text", "paragraphs": [s.para(PASSANT, begin="This way of capturing is called")]},
        {"type": "text", "paragraphs": [
            s.para("Lastly must be mentioned the power of the Pawn"),
            s.para("Although a Pawn has comparatively little value"),
        ]},
        {"type": "board", "fen": d3w, "diagram": 3, "orientation": "white"},
        {"type": "text", "paragraphs": [s.para("Only once in a game is a player allowed")]},
        {"type": "board", "fen": after(d3w, ["O-O"]), "diagram": 3, "diagramFen": d3w, "afterDiagramMoves": ["O-O"], "orientation": "white"},
        {"type": "text", "paragraphs": [s.para(CASTLE, end="would take his stand on d1.")]},
        {"type": "board", "fen": after(d3b, ["O-O"]), "diagram": 3, "diagramFen": d3b, "afterDiagramMoves": ["O-O"], "orientation": "white"},
        {"type": "text", "paragraphs": [s.para(CASTLE, begin="Likewise Black would castle")]},
        {"type": "board", "fen": d4, "diagram": 4, "orientation": "white"},
        {"type": "text", "paragraphs": [s.para("Castling is permitted only when neither King nor Rook")]},
    ],
})
