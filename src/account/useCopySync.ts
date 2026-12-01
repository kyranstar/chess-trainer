/**
 * Keeps the account copy in step (ADR-063), out of sight: the account's copy is merged in
 * when the app opens, comes to the front or gets a connection back; this device's data is
 * sent when it has changed, at most every ten minutes while the app is in use, and at once
 * when the app is sent to the background. After a send that failed the next waits (five
 * minutes, a quarter of an hour, an hour), so a used-up quota is not hammered. What went
 * wrong, if anything, is kept for the Account page (`copy.error`); nothing interrupts practice.
 */
import { useEffect, useRef } from 'react';
import { getMeta, setMeta, type TrainerDB } from '../db/db';
import { applyLook, currentLook, isLookId, LOOK_SETTING } from '../ui/looks';
import type { AccountInfo } from './context';
import { backoffMs, COPY_ERROR, syncOnce } from './copy';

const TICK_MS = 30_000;

export function useCopySync(db: TrainerDB, account: AccountInfo): void {
  const ref = useRef({ db, account });
  ref.current = { db, account };
  useEffect(() => {
    let busy = false;
    let lastPush = 0;
    let seen = false;
    let failures = 0;
    let lastFailure = 0;
    const run = async (kind: 'pull' | 'tick' | 'hidden') => {
      if (busy || !navigator.onLine) return;
      // After a failed send, sends wait; merging the account's copy in (one small read) does not.
      if (kind !== 'pull' && Date.now() - lastFailure < backoffMs(failures)) return;
      busy = true;
      const { db: d, account: a } = ref.current;
      try {
        const r = await syncOnce(d, a.service.copyStore(a.uid), kind, Date.now(), lastPush);
        if (r.failed) {
          failures++;
          lastFailure = Date.now();
        } else if (r.pushedAt) failures = 0;
        // A look chosen on another device arrives with the copy.
        const look = await getMeta<string>(d, LOOK_SETTING);
        if (isLookId(look) && look !== currentLook()) applyLook(look);
        if (kind === 'pull' && !seen) {
          seen = true;
          // Once per open: when the account was last seen, and whether Chess.com is linked.
          // Not the Chess.com name: the profile is what the admin page reads, and it needs only yes or no (ADR-066).
          const linked = !!(await getMeta<string>(d, 'chesscom.username'));
          void a.service.saveProfile(a.uid, { lastSeenAt: Date.now(), appVersion: __APP_VERSION__, chesscom: linked ? 'linked' : null }).catch(() => {});
        }
        if (r.pushedAt) lastPush = r.pushedAt;
      } catch (e) {
        await setMeta(d, COPY_ERROR, (e as Error).message).catch(() => {});
      } finally {
        busy = false;
      }
    };
    void run('pull');
    const onVisible = () => void run(document.visibilityState === 'hidden' ? 'hidden' : 'pull');
    const onOnline = () => void run('pull');
    const onHide = () => void run('hidden');
    const timer = setInterval(() => document.visibilityState === 'visible' && void run('tick'), TICK_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pagehide', onHide);
    };
  }, []);
}
