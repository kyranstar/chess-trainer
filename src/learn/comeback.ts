/**
 * A topic already learned comes back when his games say so (ADR-083 §6a, owner 2026-12-08:
 * "Generally only new topics, unless we need to relearn a lesson (shown by data) and this
 * should be explained so it doesn't feel repetitive"). The evidence is his own games since
 * the topic was last taught: the clear chances of its pattern, missed against taken. Said in
 * one line, with the numbers.
 */
import { topicLesson } from '../content';
import type { SessionRecord } from '../db/types';
import { clearChances } from '../games/metrics';
import { chanceMotif, CONCEPT_MOTIF, type Motif } from '../games/motifs';
import type { GameRecord } from '../games/types';
import type { ConceptStatus } from './curriculum';

export const COMEBACK = { GAMES: 20, MIN_MISSED: 3, WEEK_MS: 7 * 86_400_000 } as const;
export const MOTIF_PLURAL: Partial<Record<Motif, string>> = { fork: 'forks' };

/** When a game ended, in local time (the end of its day when the time is not known). */
export function gameEndMs(g: Pick<GameRecord, 'endDate' | 'endTime'>): number {
  return new Date(`${g.endDate}T${g.endTime ?? '23:59:59'}`).getTime();
}

export function gameComeback(o: { games: GameRecord[]; statuses: ConceptStatus[]; sessions: SessionRecord[]; now: number }): { conceptId: string; notice: string } | null {
  // At most once a week: a topic back from his games is not brought back again within seven days.
  if (o.sessions.some((s) => o.now - s.createdAt < COMEBACK.WEEK_MS && s.blocks.some((b) => b.kind === 'learn' && b.comeback === 'games'))) return null;
  const analysed = o.games.filter((g) => g.analysis !== null && g.rated !== false).sort((a, b) => gameEndMs(b) - gameEndMs(a));
  let best: { conceptId: string; notice: string; missed: number; order: number } | null = null;
  for (const s of o.statuses) {
    const motif = CONCEPT_MOTIF[s.concept.id];
    const plural = motif ? MOTIF_PLURAL[motif] : undefined;
    if (!motif || !plural || s.lastTaughtAt === null || (s.stage !== 'taught' && s.stage !== 'demonstrated') || !topicLesson(s.concept)) continue;
    const since = analysed.filter((g) => gameEndMs(g) > s.lastTaughtAt!).slice(0, COMEBACK.GAMES);
    let missed = 0;
    let taken = 0;
    for (const g of since) {
      for (const c of clearChances(g)) {
        if (chanceMotif(c.event) !== motif) continue;
        if (c.taken) taken++;
        else missed++;
      }
    }
    if (missed < COMEBACK.MIN_MISSED || missed <= taken) continue;
    if (!best || missed > best.missed || (missed === best.missed && s.concept.order < best.order)) {
      best = { conceptId: s.concept.id, notice: `${missed} ${plural} missed in your last ${since.length} game${since.length === 1 ? '' : 's'}.`, missed, order: s.concept.order };
    }
  }
  return best && { conceptId: best.conceptId, notice: best.notice };
}
