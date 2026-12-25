"""The Maia curve pipeline, without the model (ADR-113)."""

import chess

from trainer_pipeline.maia_curves import RATINGS, build, curves, fake_predict, right_answers, row, solver_position

# Verbatim rows of the Lichess puzzle database (CC0), as the pack stores them.
P_00008 = {"id": "00008", "fen": "r6k/pp2r2p/4Rp1Q/3p4/8/1N1P2R1/PqP2bPP/7K b - - 0 24", "moves": "f2g3 e6e7 b2b1 b3c1 b1c1 h6c1"}
P_0000H = {"id": "0000H", "fen": "r4rk1/pp3ppp/8/2bqp2b/3N4/P2Bn2P/1PPN1P2/R1BQ1RK1 w - - 1 15", "moves": "d1h5 d5g2"}


def test_solver_position_is_after_the_setup_move():
    fen, answer = solver_position(P_00008["fen"], P_00008["moves"])
    assert chess.Board(fen).turn == chess.WHITE
    assert answer == "e6e7"


def test_a_long_puzzle_has_one_right_first_move():
    assert right_answers(P_00008["fen"], P_00008["moves"]) == {"e6e7"}


def test_mate_in_one_accepts_every_mate():
    right = right_answers(P_0000H["fen"], P_0000H["moves"])
    assert "d5g2" in right
    fen, _ = solver_position(P_0000H["fen"], P_0000H["moves"])
    board = chess.Board(fen)
    for m in right:
        board.push_uci(m)
        assert board.is_checkmate()
        board.pop()


def test_curves_sum_the_right_moves_and_keep_the_most_played_wrong_one():
    per = [{"a": 0.1, "b": 0.6, "c": 0.3}, {"a": 0.5, "b": 0.3, "c": 0.2}]
    c = curves(per, {"a"})
    assert c["s"] == [0.1, 0.5]
    assert c["alt"] == "b" and c["a"] == [0.6, 0.3]
    c2 = curves(per, {"a", "c"})
    assert c2["s"] == [0.4, 0.7]


def test_a_rare_wrong_move_is_not_kept():
    c = curves([{"a": 0.95, "b": 0.05}], {"a"})
    assert "alt" not in c


def test_row_is_compact_thousandths():
    assert row("x", {"s": [0.1234, 0.5], "alt": "b", "a": [0.6, 0.3]}) == ["x", [123, 500], "b", [600, 300]]
    assert row("y", {"s": [1.0]}) == ["y", [1000]]


def test_build_runs_end_to_end_with_a_stand_in_model():
    rows = build([P_00008, P_0000H], fake_predict, batch=5, log=lambda _: None)
    assert [r[0] for r in rows] == ["00008", "0000H"]
    for r in rows:
        assert len(r[1]) == len(RATINGS)
        assert all(0 <= x <= 1000 for x in r[1])
