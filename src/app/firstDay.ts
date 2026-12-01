/**
 * How long a session is offered (ADR-066). A new person is offered ten minutes: thirty, the
 * owner's length, is a lot to ask of someone who has not seen the app yet. The other lengths
 * stay one tap away, and a length that was chosen is kept. The owner (the admin) and a build
 * without accounts keep thirty.
 */
import type { Role } from '../account/role';
import { SESSION_LENGTHS } from '../schedule/session';

/** The length last chosen on this device: a device setting, not carried to other devices. */
export const LENGTH_KEY = 'today.length';
export const FIRST_DAY_MINUTES = 10;
export const USUAL_MINUTES = 30;

export function defaultLength(a: { finishedSessions: number; role: Role; chosen: number | undefined }): number {
  if (a.chosen !== undefined && (SESSION_LENGTHS as readonly number[]).includes(a.chosen)) return a.chosen;
  return a.role === 'member' && a.finishedSessions === 0 ? FIRST_DAY_MINUTES : USUAL_MINUTES;
}
