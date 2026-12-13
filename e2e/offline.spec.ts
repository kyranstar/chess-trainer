import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { failPuzzle, openApp, practiceUntil, solvePuzzle } from './helpers';

test('after one online visit the app runs with no network: launch, practise, persist, restart', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await openApp(page);
  // Wait until the service worker is active, which means the app shell is cached.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // The app says so itself, so the learner knows when it is safe to go underground.
  await expect(page.getByTestId('offline-ready')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('offline-ready')).toHaveText('Ready offline');

  const requests: string[] = [];
  await context.setOffline(true);
  page.on('requestfailed', (r) => requests.push(r.url()));

  // Cold reload with no network.
  await page.reload();
  await expect(page.getByTestId('today')).toBeVisible();
  await expect(page.getByTestId('offline-strip')).toBeVisible();
  await expect(page.getByTestId('pack-error')).toHaveCount(0);

  // The first concept of the curriculum has a lesson stored on the device, so nothing has to
  // be put off for lack of a connection.
  await expect(page.getByTestId('block-learn')).toHaveAttribute('data-status', 'pending');
  await expect(page.getByTestId('block-learn')).toContainText('Hanging pieces');
  await expect(page.getByTestId('notice-learn')).toHaveCount(0);

  // Practice works and is stored.
  await page.goto('./#/practice/run?concept=tactics.double-attack');
  await solvePuzzle(page);
  await page.getByTestId('next').click();
  await failPuzzle(page);

  // The local lesson opens offline; linked lessons say they need a connection.
  await page.goto('./#/learn/tactics.double-attack');
  await expect(page.getByTestId('more-lessons').locator('summary')).toContainText('need a connection');
  await page.getByTestId('more-lessons').locator('summary').click();
  await expect(page.getByTestId('offline-links')).toBeVisible();
  // The lesson in today's words (ADR-083) is on the device too: its reading and its guided forks.
  await page.getByTestId('start-lesson').filter({ hasText: 'Start the lesson' }).click();
  await expect(page.getByTestId('topic-read')).toContainText('The attacker usually aims to capture one of the forked pieces.');
  await page.getByTestId('lesson-next').click();
  await expect(page.getByTestId('lesson-try')).toContainText('Find the fork.');
  await page.goto('./#/today');
  await page.goto('./#/learn/tactics.double-attack');
  await page.getByTestId('more-lessons').locator('summary').click();
  await page.getByTestId('start-lesson').filter({ hasText: 'How the different men cooperate' }).click();
  await expect(page.getByTestId('lesson')).toContainText('There are two kinds of elementary attack.');

  // Restart while still offline: attempts survived.
  await page.goto('./#/progress/all');
  await page.reload();
  await expect(page.getByTestId('card-unseen')).toContainText('1 of 2');
  await page.goto('./#/progress/more/data');
  await expect(page.getByTestId('pack-info')).toContainText('practice positions');

  // No request to a third party was attempted during the offline session.
  expect(requests.filter((u) => !u.startsWith(origin))).toEqual([]);
});

test('no personal data leaves the device: only same-origin GET requests are made', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const foreign: string[] = [];
  const writes: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(origin) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) foreign.push(r.url());
    if (r.method() !== 'GET') writes.push(`${r.method()} ${r.url()}`);
  });
  await openApp(page, '#/practice/run?concept=mate.in-one');
  await solvePuzzle(page);
  await page.goto('./#/progress/all');
  await expect(page.getByTestId('card-unseen')).toContainText('1 of 1');
  await page.getByTestId('tab-learn').click();
  await page.getByTestId('tab-today').click();
  expect(foreign).toEqual([]);
  expect(writes).toEqual([]);
});

test('on the subway: games fetched earlier, the engine, own-game questions and a whole session work with no network', async ({ page, context }) => {
  const archive = JSON.parse(readFileSync('src/games/fixtures/chesscom-archive.fixture.json', 'utf8'));
  const API = 'https://api.chess.com/pub/player/fixture_learner';
  await page.route('https://api.chess.com/**', async (route) => {
    const url = route.request().url();
    const headers = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    if (url === `${API}/stats`) return route.fulfill({ headers, json: { chess_rapid: { last: { rating: 455, date: 1794000000 } } } });
    if (url === `${API}/games/archives`) return route.fulfill({ headers, json: { archives: [`${API}/games/2026/11`] } });
    if (url === `${API}/games/2026/11`) return route.fulfill({ headers, json: archive });
    return route.fulfill({ status: 404, headers, json: {} });
  });
  // At home, online: games arrive and are analysed.
  await openApp(page, '#/progress/more/data');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.getByTestId('chesscom-username').fill('fixture_learner');
  await page.getByTestId('save-username').click();
  await expect(page.getByTestId('games-count')).toHaveText('6 games on this device, 6 analysed.', { timeout: 120_000 });

  // Underground: no network (the test's stand-in for Chess.com is gone too), app started cold.
  await page.unroute('https://api.chess.com/**');
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('offline-strip')).toBeVisible();
  await expect(page.getByTestId('games-count')).toHaveText('6 games on this device, 6 analysed.');
  await page.goto('./#/progress/all');
  await expect(page.getByTestId('headline-rating')).toContainText('455');
  await expect(page.getByTestId('recent-games').getByTestId('game-row').first()).toBeVisible();
  await page.goto('./#/progress/more/data');
  // Asking for a refresh says plainly that it could not be done, and nothing is lost.
  await page.getByTestId('sync-now').click();
  await expect(page.getByTestId('sync-status')).toContainText('offline');
  await expect(page.getByTestId('games-count')).toHaveText('6 games on this device, 6 analysed.');

  // A whole session: a lesson stored on the device, then practice that opens with the lesson's
  // own positions and then takes turns with the learner's games (ADR-084).
  await page.goto('./#/today');
  await page.getByTestId('start-session').click();
  await expect(page.getByTestId('session-run')).toHaveAttribute('data-block', 'learn');
  // Starting the session opens the lesson itself, not a page of ways to study.
  await expect(page.getByTestId('hand-lesson')).toBeVisible();
  await page.getByTestId('end-block').click();
  await expect(page.getByTestId('session-run')).toHaveAttribute('data-block', 'apply');
  await expect(page.getByTestId('puzzle').locator('.say')).toHaveText(/^(White|Black) to move$/);
  // The built-in engine answers a wrong move without any network; then the position is tried again.
  await failPuzzle(page);
  await expect(page.getByTestId('engine-reply')).toHaveAttribute('data-line', /\S+/, { timeout: 30_000 });
  await page.getByTestId('try-again').click();
  // The lesson's positions, then his games' turns (the play-out first since ADR-086, played on the
  // device's own engine) until a question of sense.
  const seen = await practiceUntil(page, 'sense-drill', 10);
  expect(seen.slice(0, 3)).toEqual(['puzzle', 'puzzle', 'puzzle']);
  // On a day with a lesson the runs count by their moves (ADR-102), so the practice can be over before
  // a question of sense: then one is asked from his games on the practice page, still offline.
  const inDay = seen[seen.length - 1] === 'sense-drill';
  if (!inDay) {
    expect(seen[seen.length - 1]).toBe('over');
    await page.goto('./#/practice/run?mode=sense');
    await expect(page.getByTestId('sense-drill')).toHaveAttribute('data-phase', 'ask');
  }
  const sense = page.getByTestId('sense-drill');
  // Where the position is from is said after the answer, not before (ADR-054).
  await expect(sense).not.toContainText('Your game,');
  await page.getByTestId('sense-no').click();
  await expect(page.getByTestId('sense-verdict')).toBeVisible(); // the answer is followed by the engine's stored line
  await expect(page.getByTestId('about')).toContainText('Your game,');
  await page.getByTestId('sense-next').click();

  // In the day, it goes on to its next turn, or to the end of the part.
  if (inDay) await expect(page.locator('[data-testid=sense-drill]')).toHaveCount(0);
});

