/**
 * How long a session is offered (ADR-066). Everyone but the owner is offered ten minutes
 * until they choose another length: thirty, the owner's, is a lot to ask of someone new, and
 * the tour says "Ten minutes a day" (the first version went back to thirty on the second
 * day, which the wording audit caught). The other lengths stay one tap away, and a length
 * that was chosen is kept. The owner (the admin) and a build without accounts keep thirty.
 */
import type { Role } from '../account/role';
import { SESSION_LENGTHS } from '../schedule/session';

/** The length last chosen on this device: a device setting, not carried to other devices. */
export const LENGTH_KEY = 'today.length';
export const FIRST_DAY_MINUTES = 10;
export const USUAL_MINUTES = 30;

export function defaultLength(a: { finishedSessions: number; role: Role; chosen: number | undefined }): number {
  if (a.chosen !== undefined && (SESSION_LENGTHS as readonly number[]).includes(a.chosen)) return a.chosen;
  return a.role === 'member' ? FIRST_DAY_MINUTES : USUAL_MINUTES;
}
