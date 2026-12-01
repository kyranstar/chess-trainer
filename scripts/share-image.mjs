// Draws public/share.png, the 1200 by 630 picture a shared link shows (ADR-066): the app's
// mark and name, one sentence, and the position of the tour on the Clubroom board.
//   node scripts/share-image.mjs
// Needs Playwright's Chromium (a dev dependency). Run again when the name or sentence changes.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const FEN = '6k1/p1q3pp/1p6/2p5/3p2PP/3P4/PPP1Q1K1/8';
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const mark = readFileSync(new URL('../public/icon.svg', import.meta.url), 'utf8');

let squares = '';
FEN.split('/').forEach((row, r) => {
  let f = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) { f += Number(ch); continue; }
    const white = ch === ch.toUpperCase();
    squares += `<span class="pc ${white ? 'w' : 'b'}" style="left:${f * 12.5}%;top:${r * 12.5}%">${GLYPH[ch.toLowerCase()]}</span>`;
    f++;
  }
});

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; background: #F3F1EA; color: #1B241E; font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; display: grid; grid-template-columns: 1fr 470px; align-items: center; gap: 56px; padding: 0 80px; }
  .mark svg { width: 104px; height: 104px; display: block; border-radius: 22px; }
  h1 { font-size: 92px; line-height: 1; letter-spacing: -2.5px; font-weight: 800; margin: 34px 0 26px; }
  p { font-size: 35px; line-height: 1.32; color: #4d5850; max-width: 560px; }
  .free { margin-top: 30px; font-size: 27px; font-weight: 700; color: #1F4D36; }
  .board { position: relative; width: 470px; height: 470px; border-radius: 18px; overflow: hidden; box-shadow: 0 30px 60px -30px rgba(20, 40, 28, 0.55);
    background: conic-gradient(#6F9468 90deg, #ECE6CF 90deg 180deg, #6F9468 180deg 270deg, #ECE6CF 270deg) 0 0 / 25% 25%; }
  .pc { position: absolute; width: 12.5%; height: 12.5%; display: grid; place-items: center; font-size: 50px; line-height: 1; font-family: 'Apple Symbols', 'Segoe UI Symbol', 'Noto Sans Symbols2', serif; }
  .pc.w { color: #fff; -webkit-text-stroke: 2.2px #1b1b1b; paint-order: stroke fill; }
  .pc.b { color: #111; }
</style></head><body>
  <div><div class="mark">${mark}</div><h1>Chess Trainer</h1><p>Ten minutes a day. A short lesson, positions to solve, and a check on what stuck.</p><div class="free">Free · works offline</div></div>
  <div class="board">${squares}</div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.screenshot({ path: new URL('../public/share.png', import.meta.url).pathname });
await browser.close();
console.log('public/share.png written');
