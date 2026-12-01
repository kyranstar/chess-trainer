/**
 * Keeps the daily count in step (ADR-066), out of sight: sent when the app opens, when the
 * numbers have changed (at most every five minutes while the app is in front) and when the
 * app goes to the background. While the app is in front a minute is added to the device's
 * tally every minute. Nothing is shown and nothing waits on it.
 */
import { useEffect, useRef } from 'react';
import type { TrainerDB } from '../db/db';
import type { AccountInfo } from './context';
import { isInstalled, platform } from './install';
import { ANON_KEY, type UsagePlatform } from './types';
import { bumpTally, sendUsage } from './usage';

const MINUTE_MS = 60_000;
const SEND_EVERY_MS = 5 * MINUTE_MS;

function usagePlatform(): UsagePlatform {
  const p = platform();
  if (p === 'ios' || p === 'android') return p;
  return /Macintosh/.test(navigator.userAgent) ? 'mac' : 'other';
}

function anonymousBefore(): string | undefined {
  try {
    return localStorage.getItem(ANON_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function useUsage(db: TrainerDB, account: AccountInfo): void {
  const ref = useRef({ db, account });
  ref.current = { db, account };
  useEffect(() => {
    let last = 0;
    let busy = false;
    const send = async (force: boolean) => {
      if (busy || (!force && Date.now() - last < SEND_EVERY_MS)) return;
      busy = true;
      last = Date.now();
      const { db: d, account: a } = ref.current;
      try {
        await sendUsage(d, a.service, { guest: a.guest, was: anonymousBefore(), now: Date.now(), installed: isInstalled(), platform: usagePlatform(), v: __APP_VERSION__ });
      } finally {
        busy = false;
      }
    };
    void send(true);
    const minute = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      bumpTally('minutes');
      void send(false);
    }, MINUTE_MS);
    const onVisible = () => void send(document.visibilityState === 'hidden');
    const onHide = () => void send(true);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('online', onHide);
    return () => {
      clearInterval(minute);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('online', onHide);
    };
  }, []);
}
