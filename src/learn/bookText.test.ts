import { describe, expect, it } from 'vitest';
import { LESSONS } from '../content';
import { bookRuns } from './bookText';
import { modernLesson } from './notation';
import { lessonPages } from './pages';

describe('the books’ italics and dashes are shown as printed (owner’s flag of 4 December)', () => {
  it('reads the flagged paragraph of the Blue Book', () => {
    const runs = bookRuns('_Check and Checkmate._--The King is said to be in _check_ when he is attacked, and must remove his King _out_ of _check_.');
    expect(runs).toEqual([
      { text: 'Check and Checkmate.', em: true },
      { text: '—The King is said to be in ', em: false },
      { text: 'check', em: true },
      { text: ' when he is attacked, and must remove his King ', em: false },
      { text: 'out', em: true },
      { text: ' of ', em: false },
      { text: 'check', em: true },
      { text: '.', em: false },
    ]);
  });

  it('leaves a text without either as one run, and an underscore inside a word alone', () => {
    expect(bookRuns('White plays Kd4.')).toEqual([{ text: 'White plays Kd4.', em: false }]);
    expect(bookRuns('unless--as in the case of the Rook--his way')).toEqual([{ text: 'unless—as in the case of the Rook—his way', em: false }]);
    expect(bookRuns('a_b and c')).toEqual([{ text: 'a_b and c', em: false }]);
    expect(bookRuns("_King's Bishop's Pawn_")).toEqual([{ text: "King's Bishop's Pawn", em: true }]);
  });

  it('no lesson shows an underscore or a double hyphen, on any page, as it is shown', () => {
    let italics = 0;
    for (const printed of LESSONS.filter((l) => !l.byHand)) {
      const lesson = modernLesson(printed).lesson;
      const texts = [
        ...lessonPages(lesson).flatMap((p) => (p.kind === 'read' ? p.paragraphs : p.leadIn)),
        ...lesson.steps.flatMap((s) => (s.type === 'try' ? [...(s.before ?? []), ...s.after] : [])),
      ];
      for (const t of texts) {
        for (const r of bookRuns(t)) {
          expect(r.text, `${lesson.id}: ${t.slice(0, 80)}`).not.toMatch(/_|--/);
          if (r.em) italics++;
        }
      }
    }
    expect(italics).toBeGreaterThan(15);
  });
});
