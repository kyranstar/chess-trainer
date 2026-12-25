"""How often players of each rating play each puzzle's answer, by Maia-2 (ADR-113).

    uv run --with maia2==0.11.0 python -m trainer_pipeline.maia_curves          # full build
    uv run python -m trainer_pipeline.maia_curves --limit 50 --fake             # pipeline only

For every puzzle of the Lichess pack, the position the solver faces (after the opponent's setup
move) is given to Maia-2's rapid model at eleven ratings, both players at the same rating. Maia-2
is a model of human play (Tang, Jiao, McIlroy-Young, Kleinberg, Sen, Anderson, NeurIPS 2024),
trained on Lichess rapid games; it returns the probability that a player of that rating plays
each legal move. Two curves are kept per puzzle:

- ``s``: the probability of playing a right answer (the pack's solver move, plus any other mate
  where the answer is mate in one, which the app also accepts), at each rating;
- ``a``: the same for the most played wrong move (the wrong move whose probability peaks highest
  over the ratings), with that move, when it reaches at least ``ALT_MIN``.

Every wrong move here is a real mistake: the pack keeps only puzzles whose answer beats every
other move by at least 20 expected-score points (see ``build_puzzle_pack``). The curves are
evidence about people, not about the position: they are never used to decide what is right.

Deterministic: Maia-2 in eval mode on CPU, fixed order, fixed ratings, probabilities rounded to
thousandths. The model file is checked against the sha256 the maia2 package pins.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from pathlib import Path
from typing import Callable, Sequence

import chess

REPO = Path(__file__).resolve().parents[2]
PACK = REPO / "public" / "packs" / "lichess-core.json"
OUT = REPO / "public" / "packs" / "maia-curves.json"
MANIFEST = REPO / "public" / "packs" / "maia-curves.manifest.json"

CURVES_ID = "maia-curves"
SCHEMA = 1

#: The ratings asked, one inside each of Maia-2's eleven rating groups (under 1100, each hundred
#: from 1100 to 1999, 2000 and over). The app reads a curve between these points.
RATINGS = [1000, 1150, 1250, 1350, 1450, 1550, 1650, 1750, 1850, 1950, 2100]
#: A wrong move is kept only when some rating plays it at least this often.
ALT_MIN = 0.10

#: (fen, rating) pairs in, one {uci: probability} per pair out.
Predict = Callable[[Sequence[tuple[str, int]]], list[dict[str, float]]]


def solver_position(fen: str, moves: str) -> tuple[str, str]:
    """The position the solver faces and the pack's answer in it."""
    ucis = moves.split()
    board = chess.Board(fen)
    board.push_uci(ucis[0])
    return board.fen(), ucis[1]


def right_answers(fen: str, moves: str) -> set[str]:
    """The moves the app accepts as the first answer: the pack's, and any mate where it is mate in one."""
    ucis = moves.split()
    board = chess.Board(fen)
    board.push_uci(ucis[0])
    right = {ucis[1]}
    if len(ucis) == 2:
        answer = chess.Move.from_uci(ucis[1])
        board.push(answer)
        mate = board.is_checkmate()
        board.pop()
        if mate:
            for m in board.legal_moves:
                board.push(m)
                if board.is_checkmate():
                    right.add(m.uci())
                board.pop()
    return right


def curves(per_rating: list[dict[str, float]], right: set[str]) -> dict:
    """The two curves of one puzzle from its move probabilities at each of ``RATINGS``."""
    s = [round(sum(p.get(m, 0.0) for m in right), 3) for p in per_rating]
    peak: dict[str, float] = {}
    for p in per_rating:
        for m, q in p.items():
            if m not in right and q > peak.get(m, 0.0):
                peak[m] = q
    out: dict = {"s": s}
    if peak:
        # Highest peak first; ties by the move's name, so the build is deterministic.
        move, top = sorted(peak.items(), key=lambda kv: (-kv[1], kv[0]))[0]
        if top >= ALT_MIN:
            out["alt"] = move
            out["a"] = [round(p.get(move, 0.0), 3) for p in per_rating]
    return out


def row(pid: str, c: dict) -> list:
    """The compact row written to the file: id, the answer's curve in thousandths, then the wrong move and its curve."""
    r: list = [pid, [round(x * 1000) for x in c["s"]]]
    if "alt" in c:
        r += [c["alt"], [round(x * 1000) for x in c["a"]]]
    return r


def build(puzzles: list[dict], predict: Predict, batch: int = 512, log: Callable[[str], None] = print) -> list[list]:
    jobs: list[tuple[str, str, set[str]]] = []
    for p in puzzles:
        fen, _ = solver_position(p["fen"], p["moves"])
        jobs.append((p["id"], fen, right_answers(p["fen"], p["moves"])))
    pairs = [(fen, r) for _, fen, _ in jobs for r in RATINGS]
    probs: list[dict[str, float]] = []
    started = time.time()
    for i in range(0, len(pairs), batch):
        probs += predict(pairs[i : i + batch])
        if (i // batch) % 20 == 0:
            log(f"{min(i + batch, len(pairs))}/{len(pairs)} positions x ratings, {time.time() - started:.0f} s")
    n = len(RATINGS)
    return [row(pid, curves(probs[k * n : (k + 1) * n], right)) for k, (pid, _, right) in enumerate(jobs)]


def maia_predict(device: str = "cpu", root: Path = REPO / "data" / "models") -> tuple[Predict, dict]:
    """Maia-2's rapid model as a ``Predict``, and what to record about it."""
    import maia2  # noqa: F401  (imported here: the pipeline's other steps do not need torch)
    import torch
    from importlib.metadata import version
    from maia2 import model as maia_model
    from maia2.inference import _masked_softmax, preprocessing
    from maia2.utils import create_elo_dict, get_all_possible_moves, mirror_move

    torch.set_num_threads(max(1, torch.get_num_threads()))
    net = maia_model.from_pretrained(type="rapid", device=device, save_root=str(root))
    net.eval()
    weights = root / "rapid_model.pt"
    sha = hashlib.sha256(weights.read_bytes()).hexdigest()
    moves = get_all_possible_moves()
    moves_dict = {m: i for i, m in enumerate(moves)}
    elo_dict = create_elo_dict()

    def predict(pairs: Sequence[tuple[str, int]]) -> list[dict[str, float]]:
        boards, selfs, oppos, legal = [], [], [], []
        for fen, r in pairs:
            b, e1, e2, lm = preprocessing(fen, r, r, elo_dict, moves_dict)
            boards.append(b)
            selfs.append(e1)
            oppos.append(e2)
            legal.append(lm)
        with torch.no_grad():
            logits, _, _ = net(torch.stack(boards).to(device), torch.tensor(selfs).to(device), torch.tensor(oppos).to(device))
            probs = _masked_softmax(logits, torch.stack(legal).to(device)).cpu()
        out = []
        for k, (fen, _) in enumerate(pairs):
            black = fen.split(" ")[1] == "b"
            idx = torch.stack(legal)[k].nonzero().flatten().tolist()
            out.append({(mirror_move(moves[j]) if black else moves[j]): float(probs[k, j]) for j in idx})
        return out

    info = {
        "model": "Maia-2 rapid",
        "package": f"maia2 {version('maia2')}",
        "torch": torch.__version__,
        "weights": "rapid_model.pt",
        "weightsSha256": sha,
        "weightsLicense": "MIT (CSSLab, University of Toronto)",
        "paper": "https://arxiv.org/abs/2409.20553",
        "device": device,
    }
    return predict, info


def fake_predict(pairs: Sequence[tuple[str, int]]) -> list[dict[str, float]]:
    """A stand-in with no model: legal moves weighted by rating, so the pipeline can be run and tested without torch."""
    out = []
    for fen, r in pairs:
        board = chess.Board(fen)
        legal = sorted(m.uci() for m in board.legal_moves)
        w = [(1 + (i * 7919 + r) % 13) for i in range(len(legal))]
        t = sum(w)
        out.append({m: x / t for m, x in zip(legal, w)})
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--limit", type=int, default=None, help="only the first N puzzles of the pack")
    ap.add_argument("--fake", action="store_true", help="a stand-in model, to check the pipeline without torch")
    ap.add_argument("--batch", type=int, default=512)
    args = ap.parse_args(argv)
    pack_bytes = PACK.read_bytes()
    puzzles = json.loads(pack_bytes)
    if args.limit:
        puzzles = puzzles[: args.limit]
    pack_manifest = json.loads((PACK.parent / "lichess-core.manifest.json").read_text())
    if args.fake:
        predict, info = fake_predict, {"model": "fake (pipeline check, not Maia)"}
    else:
        predict, info = maia_predict()
    started = time.time()
    rows = build(puzzles, predict, batch=args.batch)
    body = json.dumps({"schema": SCHEMA, "ratings": RATINGS, "rows": rows}, separators=(",", ":")).encode()
    OUT.write_bytes(body)
    with_alt = sum(1 for r in rows if len(r) > 2)
    manifest = {
        "id": CURVES_ID,
        "schema": SCHEMA,
        "file": OUT.name,
        "bytes": len(body),
        "contentHash": "sha256:" + hashlib.sha256(body).hexdigest(),
        "count": len(rows),
        "withWrongMove": with_alt,
        "buildDate": time.strftime("%Y-%m-%d", time.gmtime()),
        "seconds": round(time.time() - started),
        "positions": {"pack": f"{pack_manifest['id']}@{pack_manifest['version']}", "packSha256": hashlib.sha256(pack_bytes).hexdigest()},
        "ratings": RATINGS,
        "settings": {"bothPlayersAt": "the rating asked", "rounding": "thousandths", "wrongMoveMin": ALT_MIN},
        "maia": info,
        "policy": "Curves describe how often people play a move, never whether it is right: right is the pack's answer (and any mate in a mate in one), checked by Stockfish when the pack was built.",
    }
    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"{len(rows)} curves, {with_alt} with a wrong move, {len(body)} bytes -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
