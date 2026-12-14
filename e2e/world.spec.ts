import { readFileSync } from 'node:fs';
import { expect, type Page, test, type TestInfo } from '@playwright/test';
import { openApp, seedLessonEvents, solvePuzzle } from './helpers';

/**
 * The Upstream Sea (ADR-106): the course drawn as a river of twelve stops. The pawn stands at the
 * first stop not yet walked, the day's crossing is the ferry or the bridge, the day ends at dusk,
 * and the Map tab holds the river over the topics. Each test also attaches pictures of the
 * screens at phone size, for a person to look over in the report.
 */

const CONCEPTS = (JSON.parse(readFileSync(new URL('../content/concepts.json', import.meta.url), 'utf8')).concepts as { id: string; order: number; audience?: string }[])
  .filter((c) => !c.audience)
  .sort((a, b) => a.order - b.order)
  .map((c) => c.id);
/** The topics of the first `n` stops, shared as the app shares them (src/world/season.ts, stopTopics). */
function firstStops(n: number): string[] {
  const stops = 12;
  const base = Math.floor(CONCEPTS.length / stops);
  const extra = CONCEPTS.length % stops;
  let count = 0;
  for (let i = 0; i < n; i++) count += base + (i >= stops - extra ? 1 : 0);
  return CONCEPTS.slice(0, count);
}
const learned = (ids: string[], ts: number) => ids.flatMap((conceptId) => [
  { conceptId, lessonId: null, type: 'local-completed', ts },
  { conceptId, lessonId: null, type: 'check-passed', ts: ts + 60_000 },
]);

async function picture(page: Page, info: TestInfo, name: string, fullPage = false) {
  // Let the scene's first motion settle so the picture shows the place, not the fade-in.
  await page.waitForTimeout(1_500);
  await info.attach(name, { body: await page.screenshot({ fullPage }), contentType: 'image/png' });
}

const noSideScroll = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollWidth - window.innerWidth);

test('the first stop, the crossing kept for the day and asked again the next, and the map with the pawn at the kitchen', async ({ page }, info) => {
  await page.clock.install({ time: new Date(2026, 11, 2, 18, 0, 0) });
  await openApp(page, '#/today');
  const head = page.getByTestId('world-head');
  await expect(head).toHaveAttribute('data-stop', '1');
  await expect(page.getByTestId('world-scene')).toBeVisible();
  await expect(page.getByTestId('world-stop')).toHaveText('Stop 1 of 12 · The kitchen');
  await expect(page.getByTestId('world-line')).not.toBeEmpty();
  // Two cards, the ferry chosen until he says otherwise; the choice holds for the day (owner, 14 December).
  await expect(page.getByTestId('route-choice')).toHaveAttribute('data-route', 'ferry');
  await expect(page.getByTestId('route-ferry')).toHaveAttribute('aria-checked', 'true');
  expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
  await picture(page, info, 'today-stop-1');
  await page.getByTestId('start-session').scrollIntoViewIfNeeded();
  await picture(page, info, 'today-route-cards');
  await page.getByTestId('route-bridge').click();
  await expect(page.getByTestId('route-choice')).toHaveAttribute('data-route', 'bridge');
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('route-bridge')).toHaveAttribute('aria-checked', 'true');
  // The next day starts on the ferry again.
  await page.clock.setSystemTime(new Date(2026, 11, 3, 18, 0, 0));
  await page.reload();
  await expect(page.getByTestId('app')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('route-ferry')).toHaveAttribute('aria-checked', 'true');

  await page.getByTestId('tab-learn').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Map');
  const map = page.getByTestId('world-map');
  await expect(map).toHaveAttribute('data-road', '0');
  await expect(map).toHaveAttribute('data-lights', '0');
  await expect(page.getByTestId('map-stop-1')).toHaveAttribute('data-state', 'here');
  await expect(page.getByTestId('map-stop-2')).toHaveAttribute('data-state', 'next');
  await expect(page.getByTestId('map-stop-12')).toHaveAttribute('data-state', 'fog');
  await expect(page.getByTestId('learn-counts')).toHaveText('0 of 29 learned');
  expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
  await picture(page, info, 'map-start');
});

test('five stops walked: the pawn on the coast, five on the road, the lamps of what was learned', async ({ page }, info) => {
  await openApp(page, '#/today');
  const topics = firstStops(5);
  await seedLessonEvents(page, learned(topics, Date.now() - 2 * 86_400_000));
  await expect(page.getByTestId('world-head')).toHaveAttribute('data-stop', '6');
  await expect(page.getByTestId('world-stop')).toHaveText('Stop 6 of 12 · Drowned city');
  await picture(page, info, 'today-stop-6');

  await page.getByTestId('tab-learn').click();
  const map = page.getByTestId('world-map');
  await expect(map).toHaveAttribute('data-road', '5');
  await expect(map).toHaveAttribute('data-lights', String(topics.length));
  for (let i = 1; i <= 5; i++) await expect(page.getByTestId(`map-stop-${i}`)).toHaveAttribute('data-state', 'walked');
  await expect(page.getByTestId('map-stop-6')).toHaveAttribute('data-state', 'here');
  await expect(page.getByTestId('count-road')).toContainText('5');
  await picture(page, info, 'map-stop-6');
});

test('the last act, then every stop walked: the promotion chosen and the way home', async ({ page }, info) => {
  await openApp(page, '#/today');
  await seedLessonEvents(page, learned(firstStops(9), Date.now() - 2 * 86_400_000));
  await expect(page.getByTestId('world-head')).toHaveAttribute('data-stop', '10');
  await picture(page, info, 'today-stop-10');

  await seedLessonEvents(page, learned(CONCEPTS, Date.now() - 86_400_000));
  await expect(page.getByTestId('world-stop')).toHaveText('Home');
  await page.getByTestId('tab-learn').click();
  await expect(page.getByTestId('world-map')).toHaveAttribute('data-road', '12');
  await picture(page, info, 'map-finale');
  await page.getByTestId('promote-Q').click();
  await expect(page.getByTestId('homecoming')).toBeVisible();
  await page.getByTestId('homecoming').scrollIntoViewIfNeeded();
  await picture(page, info, 'map-homecoming');
});

test('the day done: the arrival at dusk, with its lamp lit when a test was passed', async ({ page }, info) => {
  await page.clock.install({ time: new Date(2026, 11, 2, 18, 0, 0) });
  await openApp(page, '#/today');
  await page.getByTestId('start-session').click();
  const run = page.getByTestId('session-run');
  for (const part of ['learn', 'apply']) {
    await expect(run).toHaveAttribute('data-block', part);
    await expect(async () => {
      await page.getByTestId('end-block').click({ timeout: 2_000 });
      await expect(run).not.toHaveAttribute('data-block', part, { timeout: 5_000 });
    }).toPass({ timeout: 20_000 });
  }
  await solvePuzzle(page);
  await page.getByTestId('next').click();
  await page.getByTestId('end-block').click();
  await page.getByTestId('end-confirm-yes').click();
  await expect(page.getByTestId('summary')).toContainText('Done for today');
  // No test passed today, so the lamp stays dark.
  await expect(page.getByTestId('world-arrival')).toHaveAttribute('data-lit', 'false');
  await expect(page.getByTestId('world-lamp')).toHaveAttribute('data-lit', 'false');
  expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
  await picture(page, info, 'done-day');
});
