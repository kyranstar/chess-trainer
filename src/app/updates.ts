/**
 * When a new version of the app reaches the phone (ADR-094). An app added to the home screen
 * and resumed from the background makes no navigation, so the browser never asks for a new
 * service worker: the app asks itself each time it comes back into view, and hourly in view.
 * A version found right after the app was opened or brought back is taken at once unless a
 * board is on screen or a box is being typed in; any other time the "Update now" line waits.
 */
export const UPDATES = {
  /** Asks again this often while the app stays in view. */
  CHECK_EVERY_MS: 60 * 60_000,
  /** A version found this soon after the app came into view is taken at once. */
  FRESH_MS: 30_000,
} as const;

export interface UpdateMoment {
  now: number;
  /** When the app was last opened or brought back into view. */
  shownAt: number;
  visible: boolean;
  /** A board is on screen: the focus-mode class, or any board at all (a shared position, the tour). */
  board: boolean;
  /** A text box, text area or editable element has the focus. */
  typing: boolean;
}

export function shouldTakeUpdate(m: UpdateMoment): boolean {
  return m.visible && !m.board && !m.typing && m.now - m.shownAt <= UPDATES.FRESH_MS;
}

/** What the document says about the moment, for shouldTakeUpdate. */
export function momentOf(doc: Document, now: number, shownAt: number): UpdateMoment {
  const el = doc.activeElement as HTMLElement | null;
  const typing = !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  return { now, shownAt, visible: doc.visibilityState === 'visible', board: doc.documentElement.classList.contains('focus-mode') || doc.querySelector('.board-wrap') !== null, typing };
}
