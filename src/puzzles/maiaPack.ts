import { type MaiaCurves, type MaiaFile, parseCurves } from './maia';

let cache: Promise<MaiaCurves | null> | null = null;

/** Maia's curves for the pack (ADR-113, a static, precached file); null when not on the device. A failed load is tried again next time. */
export function loadMaiaCurves(): Promise<MaiaCurves | null> {
  if (!cache) {
    const attempt: Promise<MaiaCurves | null> = fetch('./packs/maia-curves.json')
      .then((r) => (r.ok ? (r.json() as Promise<MaiaFile>) : null))
      .then((f) => (f && f.schema === 1 && Array.isArray(f.rows) ? parseCurves(f) : null))
      .catch(() => null);
    cache = attempt;
    void attempt.then((c) => {
      if (!c && cache === attempt) cache = null;
    });
  }
  return cache;
}
