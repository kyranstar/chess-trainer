from trainer_pipeline.lesson_builder import Source, from_start, ucis, write

s = Source("blue-book-of-chess-1910")
# The "Preliminary Game" of Chapter I, which the book annotates for a beginner from the first
# move. It has no diagrams, so every position is replayed from the start with the book's moves.
rook_taken = ["e4", "e5", "Bc4", "Bc5", "c3", "Nc6", "d4", "exd4", "cxd4", "Bxd4", "Nf3", "Qf6", "Nxd4", "Qxd4",
              "Nd2", "Nf6", "f3", "Ne5", "b3", "Qxa1"]
pawn_c5 = rook_taken + ["O-O", "Nxc4", "Nxc4", "O-O", "Qd2", "c5"]
queen_a2 = pawn_c5 + ["Bb2", "Qxa2"]
knight_e8 = queen_a2 + ["Qg5", "Ne8"]
pawn_h6 = knight_e8 + ["Qe3", "h6"]
pawn_b6 = pawn_h6 + ["h3", "Kh8", "f4", "b6"]
ROWS_11_13 = "11. Castles, (_i.e._, plays"

write({
    "id": "bluebook-queen-shut-in",
    "conceptId": "tactics.trapped-piece",
    "sourceId": s.meta["id"],
    "title": "A Queen that takes a Rook in the corner and cannot get out",
    "locator": "Chapter I, “Preliminary Game”, moves 10 to 18 and the notes to them",
    "revision": 1,
    "estMinutes": 6,
    "notationNote": "This book of 1910 writes its moves in words and names each square from the side of the player who moves: “Queen to her 2d” is Qd2 for White, and “Q. B's Pawn to B's 4th” is c5 for Black. Kt. is the knight.",
    "steps": [
        {"type": "board", "fen": from_start(rook_taken), "fromMoves": rook_taken, "orientation": "white"},
        {"type": "text", "paragraphs": [s.para("10. Pawn to Q. Kt's 3d."), s.para("This is a serious blunder indeed.")]},
        # The row of move 11 is printed in two columns with White's castling explained over three
        # lines, which the e-text runs into Black's move; the rows are quoted from move 12.
        # Left out: the first words of the note to move 13, "Your last move is very subtle;".
        # Stockfish prefers 13. Qc2 (about -4.6 against -6.1 for 13. Qd2), and after 13. Qd2 Ne8
        # the Queen gets out. The move is shown as the game went and is not asked.
        {"type": "board", "fen": from_start(pawn_c5), "fromMoves": pawn_c5, "orientation": "white"},
        {"type": "text", "paragraphs": [
            s.para(ROWS_11_13, begin="12. Kt. takes Kt."),
            s.para("Your last move is very subtle;", begin="finding the mistake that Black had committed"),
        ]},
        {"type": "try", "fen": from_start(pawn_c5), "fromMoves": pawn_c5, "orientation": "white", "moves": ucis(from_start(pawn_c5), ["Bb2"]),
         "after": [s.para("14. Bishop to Q. Kt's 2d."), s.para("This move of the Bishop is well timed;")]},
        # Left out: "Very well played on both sides." For White it was not: Stockfish gives 15. Qg5
        # about -7.8, against -3.5 for 15. Nd6 and -4.4 to -4.8 for 15. Na5. The rest of the note is
        # kept: the threat it describes is real, 15. Na5 is better than the move played, and after
        # it and Ra1 the Queen cannot get away, though she is given up for the Bishop and the
        # Knight (15. Na5 b6 16. Ra1 Qxb2 17. Qxb2 bxa5) and Black stays well ahead. Neither move
        # is asked.
        {"type": "board", "fen": from_start(knight_e8), "fromMoves": knight_e8, "orientation": "white"},
        {"type": "text", "paragraphs": [
            s.para("15. Q. to K. Kt's 5th."),
            s.para("Very well played on both sides.", begin="By playing the Queen to K. Kt's 5th"),
        ]},
        {"type": "board", "fen": from_start(pawn_h6), "fromMoves": pawn_h6, "orientation": "white"},
        {"type": "text", "paragraphs": [s.para("16. Q. to King's 3d."), s.para("You prudently retreated your Queen")]},
        # The move the game missed. The book names it in the note to move 15 ("moving the Rook to
        # Q. Rook's square"); here, with the Queen on K3 guarding the Knight's Pawn, it wins the
        # Queen for the Rook and is Stockfish's first choice by far.
        {"type": "try", "fen": from_start(pawn_h6), "fromMoves": pawn_h6, "orientation": "white", "moves": ucis(from_start(pawn_h6), ["Ra1"]),
         "after": [s.para("17. K. R's P. to R's 3d."), s.para("Here are two instances of what is called")]},
        # Left out: the first sentence of the note to move 18, which calls 18. Q takes K. R's Pawn
        # (check) "a most important move". Stockfish: about -6.3, where 18. Ra1 still wins the Queen.
        {"type": "board", "fen": from_start(pawn_b6), "fromMoves": pawn_b6, "orientation": "white"},
        {"type": "text", "paragraphs": [
            s.para("18. K. B's Pawn to B's 4th."),
            s.para("Again you have failed to see a most important move;", begin="All this time, too, your opponent omits"),
        ]},
    ],
})
