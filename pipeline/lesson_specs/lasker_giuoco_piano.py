from trainer_pipeline.lesson_builder import Source, from_start, write

s = Source("lasker-chess-strategy-1915")
# The notes to the opening of Game No. 4 (Tarrasch v. Capablanca), up to Black's ninth move.
giuoco = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"]
pawn_c3 = giuoco + ["c3"]
knight_out = pawn_c3 + ["Nf6"]
check = knight_out + ["d4", "exd4", "cxd4", "Bb4+"]
bishop_d2 = check + ["Bd2"]
freed = bishop_d2 + ["Bxd2+", "Nbxd2", "d5"]
isolated = freed + ["exd5", "Nxd5"]
s.diagram(103, "w", "KQkq")  # Diagram 103 is the position after 6. ... B-Kt5ch; the gate compares the two


def game4(k: int, *, end: str | None = None) -> str:
    """Paragraph k of Game No. 4, counted from its heading; the same move rows open other games,
    so they are addressed by position rather than by their opening words."""
    hits = [i for i, p in enumerate(s._paras) if p.strip() == "GAME NO. 4"]
    if len(hits) != 1:
        raise ValueError("Game No. 4 heading not found exactly once")
    out = s._join(s._paras[hits[0] + k])
    return out[: out.index(end) + len(end)] if end else out


write({
    "id": "lasker-giuoco-piano",
    "conceptId": "opening.italian",
    "sourceId": s.meta["id"],
    "title": "The Giuoco Piano: 4. c3 and 5. d4",
    "locator": "Part II, Game No. 4 (Tarrasch v. Capablanca), notes to moves 1–9, Diagram 103",
    "revision": 1,
    "estMinutes": 4,
    "notationNote": "This 1915 translation uses descriptive notation. Files are named after the piece that starts on them and each side counts ranks from its own back rank, so P-K4 is e4 for White and e5 for Black, and B-B4 is Bc4 or Bf4 for White and Bc5 or Bf5 for Black. Kt is the knight, x is a capture, ch is check.",
    "steps": [
        {"type": "board", "fen": from_start(giuoco), "fromMoves": giuoco, "orientation": "white"},
        {"type": "text", "paragraphs": [game4(2), game4(3), game4(4)]},
        {"type": "board", "fen": from_start(pawn_c3), "fromMoves": pawn_c3, "orientation": "white"},
        # Only the note's first sentence: the rest goes into Black's other line and then refers to
        # another game and a page of the book.
        {"type": "text", "paragraphs": [game4(5), game4(6, end="by playing his Queen to K2.")]},
        {"type": "board", "fen": from_start(check), "diagram": 103, "fromMoves": check, "orientation": "white"},
        {"type": "text", "paragraphs": [game4(7), game4(10)]},
        # Left out: the note that prefers the pawn sacrifice 7. Kt-B3, KtxKP; 8. Castles (the Moller
        # attack) and its footnote of two games. Stockfish prefers the move played, 7. B-Q2.
        {"type": "board", "fen": from_start(bishop_d2), "fromMoves": bishop_d2, "orientation": "white"},
        {"type": "text", "paragraphs": [game4(14), game4(15, end="P-Q4!")]},
        {"type": "board", "fen": from_start(freed), "fromMoves": freed, "orientation": "white"},
        {"type": "text", "paragraphs": [game4(15, end="KKtxP")[game4(15, end="KKtxP").index("9. PxP"):]]},
        {"type": "board", "fen": from_start(isolated), "fromMoves": isolated, "orientation": "white"},
    ],
})
