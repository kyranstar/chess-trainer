import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { openApp, playThrough, PRACTICE_OVER, PRACTICE_TURN, practiceUntil } from './helpers';

// The fixture archive, plus four 10-minute games as White in 1.e4 e5 2.Nf3 Nc6 that go wrong by move 4
// (4.Nxe5? Qg5): four games in one line with big errors by move 10, enough for an opening run (ADR-087).
const archive = JSON.parse(readFileSync('src/games/fixtures/chesscom-archive.fixture.json', 'utf8')) as { games: Record<string, unknown>[] };
const API = 'https://api.chess.com/pub/player/fixture_learner';
const MOVES = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1';
const early = [1, 2, 3, 4].map((n) => {
  const id = 900000100 + n;
  const day = `2026.11.${String(20 + n).padStart(2, '0')}`;
  const pgn = [
    '[Event "Live Chess"]', '[Site "Chess.com"]', `[Date "${day}"]`, '[Round "-"]', '[White "fixture_learner"]', `[Black "opponent_e${n}"]`,
    '[Result "0-1"]', '[Timezone "UTC"]', '[ECO "C50"]', `[UTCDate "${day}"]`, '[UTCTime "18:00:00"]', '[WhiteElo "470"]', '[BlackElo "480"]',
    '[TimeControl "600+5"]', `[Termination "opponent_e${n} won by checkmate"]`, '[StartTime "18:00:00"]', `[EndDate "${day}"]`, '[EndTime "18:03:00"]',
    `[Link "https://www.chess.com/game/live/${id}"]`, '', MOVES,
  ].join('\n');
  return {
    url: `https://www.chess.com/game/live/${id}`, pgn, time_control: '600+5', end_time: 0, rated: true, rules: 'chess', time_class: 'rapid',
    white: { username: 'fixture_learner', rating: 470, result: 'checkmated' }, black: { username: `opponent_e${n}`, rating: 480, result: 'win' },
  };
});

test('a day\'s practice from his games: the play-out, then the opening run from move 1, each played through and recorded with the day (ADR-086, ADR-087)', async ({ page }) => {
  test.setTimeout(240_000);
  await page.route('https://api.chess.com/**', async (route) => {
    const url = route.request().url();
    const headers = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (url === `${API}/stats`) return route.fulfill({ headers, json: { chess_rapid: { last: { rating: 455, date: 1794000000 } } } });
    if (url === `${API}/games/archives`) return route.fulfill({ headers, json: { archives: [`${API}/games/2026/11`] } });
    if (url === `${API}/games/2026/11`) return route.fulfill({ headers, json: { games: [...archive.games, ...early] } });
    return route.fulfill({ status: 404, headers, json: {} });
  });
  await openApp(page, '#/progress/more/data');
  await page.getByTestId('chesscom-username').fill('fixture_learner');
  await page.getByTestId('save-username').click();
  await expect(page.getByTestId('games-count')).toHaveText(/^(\d+) games on this device, \1 analysed\.$/, { timeout: 180_000 });
  await expect(page.getByTestId('games-count')).toHaveText(/^10 games/);

  await page.goto('./#/today');
  await page.getByTestId('start-session').click();
  const run = page.getByTestId('session-run');
  for (let i = 0; i < 3 && (await run.getAttribute('data-block')) !== 'apply'; i++) {
    const part = await run.getAttribute('data-block');
    await expect(async () => {
      await page.getByTestId('end-block').click({ timeout: 2_000 });
      await expect(run).not.toHaveAttribute('data-block', part!, { timeout: 5_000 });
    }).toPass({ timeout: 20_000 });
  }
  await expect(run).toHaveAttribute('data-block', 'apply');

  // The play-out is the first turn from his games, and the opening run the one after it.
  const seen = await practiceUntil(page, 'playout', 8);
  expect(seen[seen.length - 1]).toBe('playout');
  const playout = page.getByTestId('playout');
  await expect(playout).toContainText('10-minute game');
  // The practice dots before the play-out: one for each turn answered so far (ADR-093 counts the runs by their moves).
  const dots = page.getByTestId('run-progress');
  const before = seen.length - 1;
  await expect(dots).toHaveAttribute('data-done', String(before));
  const ended = await playThrough(page, 'playout');
  expect(['passed', 'retried', 'no-engine']).toContain(ended);

  const orun = page.getByTestId('opening-run');
  await expect(orun).toBeVisible({ timeout: 30_000 });
  // From move 1, as White, in the line his games go wrong in.
  await expect(orun.locator('.board').first()).toHaveAttribute('data-fen', /^rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/RNBQKBNR w /);
  await expect(orun.locator('.board').first()).toHaveAttribute('data-orientation', 'white');
  const runEnded = await playThrough(page, 'opening-run');
  expect(['passed', 'retried', 'no-engine']).toContain(runEnded);
  // The practice goes on, or ends when the runs have filled its count.
  await expect(page.locator(PRACTICE_TURN).or(page.locator(PRACTICE_OVER)).first()).toBeVisible({ timeout: 30_000 });

  // Each is recorded once, in the day's practice, with the day.
  const rows = await page.evaluate(() => new Promise<{ exerciseKind: string; context: string; sessionId: string | null }[]>((resolve, reject) => {
    const open = indexedDB.open('chess-trainer');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const all = open.result.transaction('attempts').objectStore('attempts').getAll();
      all.onsuccess = () => { open.result.close(); resolve(all.result); };
    };
  }));
  // Each run's worth: its moves (a play-out's of his, an opening run's past the repertoire), two to a position, 1 to 3.
  const worth = (r: { exerciseKind: string; played: string[]; themes: string[] }) => {
    const moves = r.exerciseKind === 'playout' ? Math.ceil(r.played.length / 2) : Number(r.themes.find((t) => t.startsWith('past:'))!.slice(5));
    return Math.min(3, Math.max(1, Math.ceil(moves / 2)));
  };
  const runs = rows.filter((r) => r.exerciseKind === 'playout' || r.exerciseKind === 'opening-run') as unknown as { exerciseKind: string; played: string[]; themes: string[] }[];
  const filled = runs.reduce((n, r) => n + worth(r), 0);
  console.log(`runs: ${runs.map((r) => `${r.exerciseKind} ${r.themes.join(' ')} -> ${worth(r)}`).join('; ')}`);
  // On a day with a lesson too (its positions come first), each run fills its worth (ADR-102): the
  // turns after the runs give way, and when the count is full the practice is over.
  if (before + filled < 8) {
    await expect(dots).toHaveAttribute('data-done', String(before + filled));
    await expect(page.locator(PRACTICE_TURN).first()).toBeVisible();
  } else {
    await expect(page.locator(PRACTICE_OVER).first()).toBeVisible();
  }
  for (const kind of ['playout', 'opening-run']) {
    const mine = rows.filter((r) => r.exerciseKind === kind);
    expect(mine.length, kind).toBeGreaterThanOrEqual(1);
    for (const r of mine) {
      expect(r.context).toBe('apply');
      expect(r.sessionId).not.toBeNull();
    }
  }
});
