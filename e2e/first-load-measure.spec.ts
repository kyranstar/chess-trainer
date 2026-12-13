// Measurement only (not for main): a first visit on a throttled phone-like connection.
import { expect, test } from '@playwright/test';

for (const [name, kbps, rtt, cpu] of [['slow 4G', 1600, 150, 4], ['fast 4G', 9000, 60, 4]] as const) {
  test(`first visit, ${name}`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'CDP throttling');
    test.setTimeout(180_000);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: rtt, downloadThroughput: (kbps * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    const bytes = new Map<string, number>();
    const urls = new Map<string, string>();
    cdp.on('Network.responseReceived', (e) => urls.set(e.requestId, e.response.url));
    cdp.on('Network.loadingFinished', (e) => bytes.set(e.requestId, e.encodedDataLength));
    const t0 = Date.now();
    const marks: Record<string, number> = {};
    await page.goto('./');
    await expect(page.getByTestId('app').or(page.getByTestId('welcome')).first()).toBeVisible({ timeout: 120_000 });
    marks.firstScreen = Date.now() - t0;
    const at = (Date.now() - t0);
    const before = [...bytes].map(([id, b]) => [urls.get(id) ?? id, b] as const);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    marks.offlineReady = Date.now() - t0;
    await expect(page.getByTestId('app')).toHaveAttribute('data-pack', 'installed', { timeout: 150_000 }).catch(() => {});
    marks.packInstalled = Date.now() - t0;
    const nav = await page.evaluate(() => {
      const n = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
      const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null;
      const res = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map((r) => [r.name.replace(location.origin, ''), Math.round(r.transferSize / 1024), Math.round(r.responseEnd)]);
      return { dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), fcp: fcp && Math.round(fcp), res };
    });
    const kb = (xs: readonly (readonly [string, number])[]) => Math.round(xs.reduce((a, [, b]) => a + b, 0) / 1024);
    console.log(`MEASURE ${name}: firstScreen ${marks.firstScreen} ms (page bytes before it ${kb(before)} KB, at ${at}), fcp ${nav.fcp}, dcl ${nav.dcl}, load ${nav.load}, offlineReady ${marks.offlineReady}, packInstalled ${marks.packInstalled}`);
    console.log(`MEASURE ${name} before first screen: ${before.map(([u, b]) => `${u.replace(/^https?:\/\/[^/]+/, '')} ${Math.round(b / 1024)}KB`).join(', ')}`);
    console.log(`MEASURE ${name} page resources: ${nav.res.map((r) => r.join(':')).join(', ')}`);
  });
}
