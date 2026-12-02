/**
 * Which account service runs (ADR-063):
 *  - a build with a Firebase config (the published app): Firebase;
 *  - a build without one, where a test has written `ct.fake`: the stand-in in localStorage;
 *  - otherwise null: local mode, the app as it always was, with no sign-in.
 * The fake can never run in a build that carries a Firebase config.
 */
import type { AccountService } from './types';

export const FIREBASE_CONFIG: string = (import.meta.env?.VITE_FIREBASE_CONFIG as string | undefined) ?? '';
/**
 * The site key of the App Check provider (a score-based reCAPTCHA key), when the owner has made one (ADR-077).
 * A public value: it is in the page of every site that uses reCAPTCHA. Empty: App Check is off
 * and nothing of Google's but sign-in and storage is loaded.
 */
export const APPCHECK_SITE_KEY: string = (import.meta.env?.VITE_APPCHECK_SITE_KEY as string | undefined) ?? '';

let service: Promise<AccountService | null> | null = null;

export function getAccountService(): Promise<AccountService | null> {
  service ??= (async () => {
    if (FIREBASE_CONFIG) {
      const { firebaseAccountService } = await import('./firebase');
      return firebaseAccountService({ config: JSON.parse(FIREBASE_CONFIG), appCheckKey: APPCHECK_SITE_KEY || undefined });
    }
    let fake = false;
    try {
      fake = localStorage.getItem('ct.fake') !== null;
    } catch {
      fake = false;
    }
    if (!fake) return null;
    const { fakeAccountService } = await import('./fake');
    return fakeAccountService();
  })();
  return service;
}
