/**
 * "Share today" on the done card (ADR-089): the day's grid as text, with its picture where the
 * device can send one. The picture is drawn when the card opens, so the tap goes straight to
 * the share sheet (Safari opens it only shortly after a tap); a tap before it is ready sends
 * the text alone.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Attempt } from '../db/types';
import { usePool } from '../app/store';
import { solverStart } from '../puzzles/topicLadder';
import { dayCard, shareText } from '../share/day';
import { tryHref } from '../share/tryLink';
import { type DaySharer, sendDay } from '../share/send';
import { appAddress } from './Share';

/** `main` on the done card, the one filled button there (ADR-105); `row` in Today's "Today counts" row. */
export function ShareDay({ attempts, date, streak, look = 'main' }: { attempts: Attempt[]; date: string; streak: number; look?: 'main' | 'row' }) {
  const card = useMemo(() => dayCard(attempts, { date, streak }), [attempts, date, streak]);
  const address = appAddress();
  const pool = usePool();
  const puzzle = card.hardest && pool ? pool.byId.get(card.hardest.id) ?? null : null;
  // The link opens the day's hardest position for whoever taps it (ADR-090); without one, the app.
  const link = puzzle ? tryHref(puzzle, address) : address;
  const text = useMemo(() => shareText(card, link), [card, link]);
  const [file, setFile] = useState<File | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const key = `${text}|${puzzle?.id ?? ''}`;
  useEffect(() => {
    if (card.total === 0 || typeof document === 'undefined') return;
    // Waits for the puzzles to be read when the day solved one, so the board is on the picture.
    if (card.hardest && !pool) return;
    let live = true;
    void (async () => {
      try {
        const { cardShapes, drawCard } = await import('../share/image');
        let board: { fen: string; from: 'white' | 'black' } | null = null;
        if (puzzle) {
          const fen = solverStart(puzzle).fen;
          board = { fen, from: fen.split(' ')[1] === 'b' ? 'black' : 'white' };
        }
        const blob = await drawCard(cardShapes(card, { address, board }));
        if (live && blob) setFile(new File([blob], `chess-trainer-${card.date}.png`, { type: 'image/png' }));
      } catch {
        // The text still goes.
      }
    })();
    return () => {
      live = false;
    };
    // Keyed on what the picture shows.
  }, [key, !!pool]);
  if (card.total === 0) return null;
  async function share() {
    const how = await sendDay(navigator as DaySharer, { text, file });
    if (how === 'copied') {
      setSaid('Copied');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaid(null), 2000);
    } else if (how === 'failed') setShown(true);
  }
  return (
    <>
      <button className={look === 'main' ? 'primary big share-day' : 'share-day is-row'} data-testid="share-day" data-ready={file ? 'image' : 'text'} onClick={() => void share()} aria-live="polite">
        {said ?? 'Share today'}
      </button>
      {shown && <pre className="share-text" data-testid="share-text">{text}</pre>}
    </>
  );
}
