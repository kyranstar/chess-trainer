import { expect, test } from '@playwright/test';
import { openApp } from './helpers';

// Every request of the page is answered by the test, the made-up player's included.
test.use({ serviceWorkers: 'block' });

const ME = 'Fixture_Learner';
const now = Date.now();
const day = 24 * 60 * 60 * 1000;

function pgn(white: string, black: string, result: string) {
  return [`[Event "Rated blitz game"]`, `[Site "https://lichess.org/x"]`, `[White "${white}"]`, `[Black "${black}"]`, `[Result "${result}"]`, `[Variant "Standard"]`, `[TimeControl "180+2"]`, '',
    `1. e4 { [%clk 0:03:00] } e5 { [%clk 0:03:00] } 2. Qh5 { [%clk 0:02:58] } Nc6 { [%clk 0:02:57] } 3. Bc4 { [%clk 0:02:55] } Nf6 { [%clk 0:02:50] } 4. Qxf7# { [%clk 0:02:54] } ${result}`].join('\n');
}
const players = (white: string, black: string) => ({ white: { user: { name: white }, rating: 1500 }, black: { user: { name: black }, rating: 1480 } });
const GAMES = [
  { id: 'aaaa1111', rated: true, variant: 'standard', speed: 'blitz', createdAt: now - 2 * day, lastMoveAt: now - 2 * day + 300_000, status: 'mate', winner: 'white', players: players(ME, 'Opponent_One'), clock: { initial: 180, increment: 2 }, pgn: pgn(ME, 'Opponent_One', '1-0') },
  { id: 'bbbb2222', rated: true, variant: 'standard', speed: 'rapid', createdAt: now - day, lastMoveAt: now - day + 600_000, status: 'resign', winner: 'white', players: players('Opponent_Two', ME), clock: { initial: 600, increment: 0 }, pgn: pgn('Opponent_Two', ME, '1-0') },
  // Against the computer: left out.
  { id: 'cccc3333', rated: false, variant: 'standard', speed: 'blitz', createdAt: now - day, lastMoveAt: now - day + 60_000, status: 'mate', winner: 'white', players: { white: { user: { name: ME } }, black: { aiLevel: 3 } }, clock: { initial: 180, increment: 2 }, pgn: pgn(ME, 'lichess AI level 3', '1-0') },
];

test('a Lichess name brings that player’s games and ratings, one request at a time', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const calls: { path: string; accept: string }[] = [];
  const foreign: string[] = [];
  let inFlight = 0;
  let overlapped = false;
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:') && !u.startsWith('https://lichess.org/')) foreign.push(u);
  });
  await page.route('https://lichess.org/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...headers, 'access-control-allow-headers': 'accept' } });
    if (inFlight) overlapped = true;
    inFlight++;
    calls.push({ path: url.pathname, accept: req.headers()['accept'] ?? '' });
    await new Promise((r) => setTimeout(r, 50));
    inFlight--;
    if (url.pathname === `/api/user/${ME}`) return route.fulfill({ headers, contentType: 'application/json', json: { id: ME.toLowerCase(), username: ME, perfs: { blitz: { rating: 1512, games: 300 }, rapid: { rating: 1600, games: 20 } } } });
    if (url.pathname === `/api/games/user/${ME}`) return route.fulfill({ headers, contentType: 'application/x-ndjson', body: GAMES.map((g) => JSON.stringify(g)).join('\n') + '\n' });
    return route.fulfill({ status: 404, headers, json: {} });
  });

  await openApp(page, '#/progress/more/data');
  const card = page.getByTestId('card-games-import');
  await page.getByTestId('games-site-lichess').click();
  await expect(card).toContainText('Lichess username');
  await page.getByTestId('chesscom-username').fill(ME);
  await page.getByTestId('save-username').click();

  await expect(card).toHaveAttribute('data-sync', 'ok', { timeout: 30_000 });
  await expect(page.getByTestId('games-count')).toContainText('2 games on this device');
  await expect(page.getByTestId('sync-now')).toHaveText('Check Lichess now');
  expect(calls.map((c) => c.path)).toEqual([`/api/user/${ME}`, `/api/games/user/${ME}`]);
  expect(calls[1]!.accept).toBe('application/x-ndjson');
  expect(overlapped).toBe(false);

  await page.goto('./#/progress/more/games');
  await expect(page.getByTestId('live-ratings')).toContainText('Lichess now: Rapid 1600, Blitz 1512');

  // The site and the name are remembered.
  await page.goto('./#/progress/more/data');
  await expect(page.getByTestId('games-site-lichess')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('chesscom-username')).toHaveValue(ME);
  expect(foreign).toEqual([]);
});
