"""Guided positions are chosen by fixed criteria (ADR-083)."""

import json

import chess

from trainer_pipeline.guided import PACK, candidates
from trainer_pipeline.lessons import fork_targets


def test_fork_targets_match_the_rule():
    board = chess.Board("8/8/4kp2/8/N7/1r4P1/6K1/8 w - - 11 63")
    assert fork_targets(board, chess.Move.from_uci("a4c5")) == ["b3", "e6"]
    assert fork_targets(board, chess.Move.from_uci("g2f2")) == []


def test_pick_is_deterministic_and_easy():
    pack = json.loads(PACK.read_text())
    a = [s["puzzle"] for _, s in candidates(pack, "fork")[:8]]
    b = [s["puzzle"] for _, s in candidates(pack, "fork")[:8]]
    assert a == b and len(a) == 8
    ratings = [r for r, _ in candidates(pack, "fork")[:8]]
    assert ratings == sorted(ratings) and ratings[-1] < 900
    for _, s in candidates(pack, "fork")[:8]:
        assert len(s["rings"]) >= 2
        assert s.get("reply", "")[2:4] != s["accept"][0][2:4]
