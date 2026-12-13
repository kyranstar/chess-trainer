/**
 * Sending the day's card (ADR-089): the picture and the text where the device can share a
 * file; else the text through the share sheet; else the text copied. A sheet the person
 * dismissed is nothing done, and nothing is copied behind their back.
 */
export type DaySharer = {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  clipboard?: { writeText(text: string): Promise<void> };
};

export type Sent = 'shared-image' | 'shared-text' | 'copied' | 'cancelled' | 'failed';

const aborted = (e: unknown) => (e as { name?: string }).name === 'AbortError';

export async function sendDay(nav: DaySharer, o: { text: string; file?: File | null }): Promise<Sent> {
  const title = 'Chess Trainer';
  if (o.file && typeof nav.share === 'function' && typeof nav.canShare === 'function') {
    const withFile: ShareData = { title, text: o.text, files: [o.file] };
    let can = false;
    try {
      can = nav.canShare(withFile);
    } catch {
      can = false;
    }
    if (can) {
      try {
        await nav.share(withFile);
        return 'shared-image';
      } catch (e) {
        if (aborted(e)) return 'cancelled';
      }
    }
  }
  if (typeof nav.share === 'function') {
    try {
      await nav.share({ title, text: o.text });
      return 'shared-text';
    } catch (e) {
      if (aborted(e)) return 'cancelled';
    }
  }
  try {
    if (!nav.clipboard) return 'failed';
    await nav.clipboard.writeText(o.text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
