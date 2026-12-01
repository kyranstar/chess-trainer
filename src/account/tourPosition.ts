/**
 * The one position of the tour (ADR-066): a mate in one from the installed practice pack
 * (Lichess puzzle database, CC0), written here so the tour needs no download. `fen` is the
 * position the solver sees, after the opponent's move; `answer` is the only mating move.
 * Held to the pack by tourPosition.test.ts.
 */
export const TOUR_POSITION = { id: 'uDzqM', fen: '6k1/p1q3pp/1p6/2p5/3p2PP/3P4/PPP1Q1K1/8 w - - 3 38', answer: 'e2e8' } as const;
