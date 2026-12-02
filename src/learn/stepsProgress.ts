/**
 * How the questions of "Step by step" have been answered, and when a further question opens
 * (ADR-072). The owner, asked when a fourth step should appear, agreed to: once each of the
 * present questions is right 8 of the last 10 times.
 *
 * Every answer is kept, whether the steps were begun before an answer or after a miss: the
 * skill is the same. They are one small setting that travels with the account (see
 * ../db/stamps.ts), newest last, bounded.
 */
export const STEPS_KEY = 'steps.answers';
/** A question's id, whether the answer was right, and when. */
export type StepAnswer = [question: string, ok: 0 | 1, ts: number];

/** The four questions asked from the start. The further question opens on these. */
export const FIRST_QUESTIONS = ['attack', 'guard', 'checks', 'captures'] as const;
export type FirstQuestion = (typeof FIRST_QUESTIONS)[number];
export const OPENS_AT = { window: 10, right: 8 };
const KEEP = 120;

export function addAnswer(list: StepAnswer[] | undefined, question: string, ok: boolean, ts: number): StepAnswer[] {
  return [...(list ?? []), [question, ok ? 1 : 0, ts] as StepAnswer].slice(-KEEP);
}

/** For each of the first questions: how many of its last ten answers were right, and how many there are. */
export function stepsProgress(list: StepAnswer[] | undefined): Record<FirstQuestion, { ok: number; n: number }> {
  const out = {} as Record<FirstQuestion, { ok: number; n: number }>;
  for (const q of FIRST_QUESTIONS) {
    const last = (list ?? []).filter((a) => a[0] === q).slice(-OPENS_AT.window);
    out[q] = { ok: last.filter((a) => a[1] === 1).length, n: last.length };
  }
  return out;
}

/** True once each first question has ten answers of which eight or more were right. */
export function furtherOpen(list: StepAnswer[] | undefined): boolean {
  const p = stepsProgress(list);
  return FIRST_QUESTIONS.every((q) => p[q].n >= OPENS_AT.window && p[q].ok >= OPENS_AT.right);
}

/** The question furthest from opening the next one: the fewest right answers, then the fewest answers. */
export function furthest(list: StepAnswer[] | undefined): { question: FirstQuestion; ok: number; n: number } {
  const p = stepsProgress(list);
  const q = FIRST_QUESTIONS.slice().sort((a, b) => p[a].ok - p[b].ok || p[a].n - p[b].n)[0]!;
  return { question: q, ...p[q] };
}
