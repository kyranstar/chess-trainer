/**
 * The day's card as a 1080×1080 picture (ADR-089), drawn on the device: the date, the count,
 * one row of squares per part of the day, and the board of the hardest Lichess puzzle solved,
 * as its solver saw it. A square carries a mark as well as a colour (a ring for a hint, a dot for
 * a miss), so the rows read without colour. The layout is a list of shapes (`cardShapes`), tested
 * on its own; `drawCard` paints it with the board pieces the app already uses.
 */
import { cardDate, type DayCard, gridLines, STREAK_FROM } from './day';

export const SIZE = 1080;
const PAD = 72;
const C = { paper: '#F3F1EA', ink: '#1B241E', muted: '#5B665E', felt: '#1F4D36', rule: '#D6D1C3', hit: '#26734a', help: '#e0a526', miss: '#1B241E', light: '#ECE6CF', dark: '#6F9468', mark: '#F3F1EA' };
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export type Shape =
  | { t: 'rect'; x: number; y: number; w: number; h: number; fill: string; r?: number }
  | { t: 'ring'; x: number; y: number; r: number; stroke: string; width: number }
  | { t: 'dot'; x: number; y: number; r: number; fill: string }
  | { t: 'text'; x: number; y: number; text: string; size: number; weight: number; fill: string; align?: 'left' | 'right' | 'center' }
  | { t: 'piece'; key: string; x: number; y: number; size: number };

/** A board's pieces, from the placement field of a FEN, as seen from `from`. */
export function boardSquares(fen: string, from: 'white' | 'black'): { file: number; rank: number; key: string }[] {
  const out: { file: number; rank: number; key: string }[] = [];
  const NAME: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  fen.split(' ')[0]!.split('/').forEach((row, i) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { file += Number(ch); continue; }
      const col = ch === ch.toUpperCase() ? 'white' : 'black';
      // Row 0 of the FEN is rank 8; from Black's side the board turns round.
      const x = from === 'white' ? file : 7 - file;
      const y = from === 'white' ? i : 7 - i;
      out.push({ file: x, rank: y, key: `${NAME[ch.toLowerCase()]}.${col}` });
      file++;
    }
  });
  return out;
}

export function cardShapes(card: DayCard, o: { address: string; board?: { fen: string; from: 'white' | 'black' } | null }): Shape[] {
  const s: Shape[] = [{ t: 'rect', x: 0, y: 0, w: SIZE, h: SIZE, fill: C.paper }];
  s.push({ t: 'text', x: PAD, y: 128, text: 'Chess Trainer', size: 46, weight: 800, fill: C.felt });
  s.push({ t: 'text', x: SIZE - PAD, y: 128, text: cardDate(card.date), size: 42, weight: 600, fill: C.muted, align: 'right' });
  s.push({ t: 'text', x: PAD, y: 270, text: `${card.right} of ${card.total}`, size: 120, weight: 800, fill: C.ink });
  const under = ['right first time'];
  if (card.streak >= STREAK_FROM) under.push(`${card.streak} days in a row`);
  s.push({ t: 'text', x: PAD, y: 330, text: under.join(' · '), size: 36, weight: 600, fill: C.muted });
  const board = card.hardest && o.board ? o.board : null;
  // The rows: a part's name, then its squares, ten to a line.
  const cell = board ? 34 : 52;
  const gap = board ? 5 : 8;
  const lineH = cell + 16;
  const x0 = PAD + (board ? 168 : 210);
  let y = 410;
  for (const line of gridLines(card)) {
    if (y + cell > 900) break;
    if (line.part) s.push({ t: 'text', x: PAD, y: y + cell * 0.72, text: line.part[0]!.toUpperCase() + line.part.slice(1), size: board ? 30 : 36, weight: 600, fill: C.muted });
    line.marks.forEach((m, i) => {
      const x = x0 + i * (cell + gap);
      s.push({ t: 'rect', x, y, w: cell, h: cell, fill: C[m], r: 7 });
      if (m === 'help') s.push({ t: 'ring', x: x + cell / 2, y: y + cell / 2, r: cell * 0.24, stroke: C.mark, width: cell * 0.09 });
      if (m === 'miss') s.push({ t: 'dot', x: x + cell / 2, y: y + cell / 2, r: cell * 0.12, fill: C.mark });
    });
    y += lineH;
  }
  if (board && card.hardest) {
    const size = 344;
    const bx = SIZE - PAD - size;
    const by = 410;
    const sq = size / 8;
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) s.push({ t: 'rect', x: bx + f * sq, y: by + r * sq, w: sq, h: sq, fill: (r + f) % 2 === 0 ? C.light : C.dark });
    for (const p of boardSquares(board.fen, board.from)) s.push({ t: 'piece', key: p.key, x: bx + p.file * sq, y: by + p.rank * sq, size: sq });
    s.push({ t: 'text', x: bx + size / 2, y: by + size + 52, text: `Hardest solved · ${card.hardest.rating}`, size: 28, weight: 700, fill: C.ink, align: 'center' });
    s.push({ t: 'text', x: bx + size / 2, y: by + size + 92, text: `${board.from === 'white' ? 'White' : 'Black'} to move`, size: 26, weight: 500, fill: C.muted, align: 'center' });
  }
  s.push({ t: 'rect', x: PAD, y: SIZE - 128, w: SIZE - 2 * PAD, h: 2, fill: C.rule });
  s.push({ t: 'text', x: PAD, y: SIZE - 70, text: o.address.replace(/^https?:\/\//, '').replace(/\/$/, ''), size: 32, weight: 600, fill: C.muted });
  return s;
}

/** The cburnett pieces, as data addresses, from the stylesheet the board already uses. */
export function pieceUrls(css: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of css.matchAll(/piece\.(\w+)\.(white|black)\s*\{\s*background-image:\s*url\('(data:image\/svg\+xml;base64,[^']+)'\)/g)) out.set(`${m[1]}.${m[2]}`, m[3]!);
  return out;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => no(new Error('piece image'));
    img.src = src;
  });
}

export async function drawCard(shapes: Shape[]): Promise<Blob | null> {
  const css = (await import('@lichess-org/chessground/assets/chessground.cburnett.css?raw')).default;
  const urls = pieceUrls(css);
  const keys = [...new Set(shapes.flatMap((x) => (x.t === 'piece' ? [x.key] : [])))];
  const images = new Map(await Promise.all(keys.map(async (k) => [k, await loadImage(urls.get(k)!)] as const)));
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  for (const x of shapes) {
    if (x.t === 'rect') {
      ctx.fillStyle = x.fill;
      ctx.beginPath();
      if (x.r && typeof ctx.roundRect === 'function') ctx.roundRect(x.x, x.y, x.w, x.h, x.r);
      else ctx.rect(x.x, x.y, x.w, x.h);
      ctx.fill();
    } else if (x.t === 'ring') {
      ctx.strokeStyle = x.stroke;
      ctx.lineWidth = x.width;
      ctx.beginPath();
      ctx.arc(x.x, x.y, x.r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (x.t === 'dot') {
      ctx.fillStyle = x.fill;
      ctx.beginPath();
      ctx.arc(x.x, x.y, x.r, 0, Math.PI * 2);
      ctx.fill();
    } else if (x.t === 'text') {
      ctx.fillStyle = x.fill;
      ctx.font = `${x.weight} ${x.size}px ${FONT}`;
      ctx.textAlign = x.align ?? 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(x.text, x.x, x.y);
    } else {
      const img = images.get(x.key);
      if (img) ctx.drawImage(img, x.x, x.y, x.size, x.size);
    }
  }
  return new Promise((ok) => canvas.toBlob((b) => ok(b), 'image/png'));
}
