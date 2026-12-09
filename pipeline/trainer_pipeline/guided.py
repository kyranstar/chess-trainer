"""Choose the guided positions of a topic (ADR-083) from the app's puzzle pack (Lichess, CC0).

    uv run python -m trainer_pipeline.guided --theme fork --task "Find the fork." --count 8

Fixed criteria, in this order: the theme; no mate theme; the solver's first move is the pattern
on the board (fork_targets, the rule of src/games/motifs.ts); the solver has at least six legal
moves; the first move does not take on the square the setup move landed on (not the middle of
an exchange); the answer does not take the piece that forks; then the lowest ratings, ties by id. Prints the positions as the lesson's hand
steps; the lesson gate (lessons.py) then asks the engine whether each move is the best by a
clear margin, and a position it rejects is replaced by the next.
"""

from __future__ import annotations

import argparse
import json
import sys

import chess

from .lessons import REPO, fork_targets

PACK = REPO / "public" / "packs" / "lichess-core.json"
MIN_LEGAL = 6


def candidates(pack: list[dict], theme: str) -> list[dict]:
    out = []
    for p in sorted(pack, key=lambda p: (p["rating"], p["id"])):
        if theme not in p["themes"] or any("mate" in t.lower() for t in p["themes"]):
            continue
        moves = p["moves"].split()
        board = chess.Board(p["fen"])
        setup = chess.Move.from_uci(moves[0])
        board.push(setup)
        first = chess.Move.from_uci(moves[1])
        if first not in board.legal_moves or board.legal_moves.count() < MIN_LEGAL:
            continue
        if board.is_capture(first) and first.to_square == setup.to_square:
            continue
        # The answer must not take the piece that forks: the lesson stops after the answer, and a
        # fork whose piece is taken back would end on a position that looks lost.
        if len(moves) > 2 and chess.Move.from_uci(moves[2]).to_square == first.to_square:
            continue
        targets = fork_targets(board, first)
        if len(targets) < 2:
            continue
        step = {
            "orientation": "white" if board.turn == chess.WHITE else "black",
            "fen": board.fen(),
            "say": [],
            "task": None,
            "accept": [first.uci()],
            "rings": targets,
            "puzzle": p["id"],
            "lastMove": setup.uci(),
            "pattern": "fork",
        }
        if len(moves) > 2:
            step["reply"] = moves[2]
        out.append((p["rating"], step))
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--theme", default="fork")
    ap.add_argument("--task", default="Find the fork.")
    ap.add_argument("--count", type=int, default=6)
    a = ap.parse_args(argv)
    pack = json.loads(PACK.read_text())
    steps = []
    for rating, step in candidates(pack, a.theme)[: a.count]:
        step["task"] = a.task
        print(f"{step['puzzle']} {rating}", file=sys.stderr)
        steps.append(step)
    print(json.dumps(steps, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
