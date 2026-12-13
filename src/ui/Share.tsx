/**
 * "Share Chess Trainer" (owner request, ADR-066). Where the device has a share sheet it opens
 * with the app's name, one sentence and the link; elsewhere the link is copied and the button
 * says so for a moment. The link is the published address, built in when the app is deployed
 * (`VITE_PUBLIC_URL`, set by scripts/deploy-pages.sh); a local build shares its own address.
 */
import { useEffect, useRef, useState } from 'react';

export const SHARE_TEXT = 'Chess Trainer: ten minutes a day. A short lesson, positions to solve, and a check on what stuck.';
const PUBLIC_URL: string | undefined = import.meta.env?.VITE_PUBLIC_URL as string | undefined;

/** The address shared: the published one where it is built in, else this page's. */
export function appAddress(): string {
  return shareUrl(PUBLIC_URL, window.location);
}

export function shareUrl(publicUrl: string | undefined, loc: Pick<Location, 'origin' | 'pathname'>): string {
  return publicUrl || `${loc.origin}${loc.pathname}`;
}

type Sharer = { share?: (data: ShareData) => Promise<void>; clipboard?: { writeText(text: string): Promise<void> } };

export async function shareApp(nav: Sharer, url: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (typeof nav.share === 'function') {
    try {
      await nav.share({ title: 'Chess Trainer', text: SHARE_TEXT, url });
      return 'shared';
    } catch (e) {
      // Dismissed by the person: nothing more is done.
      if ((e as { name?: string }).name === 'AbortError') return 'cancelled';
    }
  }
  try {
    if (!nav.clipboard) return 'failed';
    await nav.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}

export function ShareButton({ quiet = false }: { quiet?: boolean }) {
  const [said, setSaid] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const url = shareUrl(PUBLIC_URL, window.location);
  async function share() {
    const how = await shareApp(navigator as Sharer, url);
    if (how === 'shared' || how === 'cancelled') return;
    setSaid(how === 'copied' ? 'Link copied' : url);
    if (timer.current) clearTimeout(timer.current);
    if (how === 'copied') timer.current = setTimeout(() => setSaid(null), 2000);
  }
  return (
    <button className={quiet ? 'link quiet share' : 'big share'} data-testid="share" onClick={() => void share()} aria-live="polite">
      {said ?? 'Share Chess Trainer'}
    </button>
  );
}
