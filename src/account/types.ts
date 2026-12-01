/** The account layer's shapes (ADR-063; open to anyone since ADR-066). See src/account/service.ts for which implementation runs. */
import type { CopyStore } from './copy';

export interface Profile {
  uid: string;
  email: string;
  name: string;
  chesscom: string | null;
  createdAt: number;
  lastSeenAt: number;
  appVersion: string;
  /** Set once the first-open steps (hello, install, Chess.com) are done or skipped. */
  onboarded: boolean;
  copyAt: number | null;
}

export type Access =
  | { kind: 'checking' }
  /** `deletedUid`: this device was signed in to an account that has since been deleted (here or on another device). */
  | { kind: 'signed-out'; error?: string; deletedUid?: string }
  /** Signed in with an address the admin has blocked, or one Google has not verified. */
  | { kind: 'blocked'; uid: string; email: string }
  /** Signed in, but the server could not be asked and this device has no earlier answer (offline at the very first sign-in). */
  | { kind: 'error'; message: string }
  | { kind: 'allowed'; uid: string; email: string; name: string; admin: boolean; onboarded: boolean };

/** What the admin page shows per copy: when it was written and its size, never its content. */
export interface CopyInfo { uid: string; exportTime: string; bytes: number }

export type UsagePlatform = 'ios' | 'android' | 'mac' | 'other';

/**
 * A daily count (ADR-066): one row per person, device and local day. Counts and a few facts
 * about the device, never a position, a move, a game, a Chess.com name or an address. The
 * server rules list and bound exactly these fields (firebase/firestore.rules).
 */
export interface UsageDay {
  /** The account's id, or the anonymous id of a guest's device. */
  uid: string;
  /** Whole days since 1970 in the person's local time. */
  dayNum: number;
  /** The same day as 'YYYY-MM-DD', for reading. */
  day: string;
  /** The first 8 hex characters of the id of the database that recorded the day. */
  device: string;
  /** The first day this person was seen on this device. */
  since: number;
  guest: boolean;
  /** On an account's rows: the anonymous id this device had before it signed in. */
  was?: string;
  answers: number;
  lessonSteps: number;
  started: number;
  finished: number;
  minutes: number;
  /** How far the tour got on the day it was shown: 1 (welcome) to 4 (finished). */
  tour?: number;
  installed: boolean;
  platform: UsagePlatform;
  chesscom: boolean;
  v: string;
}
/** How many count rows the admin page reads at most. */
export const USAGE_ROWS_MAX = 6000;

export const usageId = (r: Pick<UsageDay, 'uid' | 'dayNum' | 'device'>): string => `${r.uid}_${r.dayNum}_${r.device}`;

/** Where a device keeps the anonymous id it had before it signed in. */
export const ANON_KEY = 'ct.anon';

export interface AccountService {
  mode: 'firebase' | 'fake';
  onAccess(cb: (a: Access) => void): () => void;
  /** Asks the server again (after coming back online). */
  recheck(): void;
  /** A sign-in started on this device (a redirect to Google and back) has not been answered yet. */
  pending(): boolean;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  saveProfile(uid: string, p: Partial<Profile>): Promise<void>;
  copyStore(uid: string): CopyStore;
  /**
   * The id counts are written under: the account's, else an anonymous one got in the
   * background. Null when there is none (offline, refused). Never throws.
   */
  countId(): Promise<string | null>;
  writeUsage(rows: UsageDay[]): Promise<void>;
  /**
   * Deletes the counts, saved copy, profile and sign-in entry of the account `uid`, which
   * must be the one signed in, and signs out. 'reauth': a fresh sign-in to that account is
   * wanted first (Google asks for one before it removes an entry, or someone else is signed
   * in now); it is to be called again after `signIn()`. Naming the account matters: the fresh
   * sign-in lets the person pick any Google account, and only the one meant may be deleted.
   */
  deleteAccount(uid: string): Promise<'done' | 'reauth'>;
  /** The answer as it stands, without waiting: what the app opens on. */
  now(): Access;
  /** Deletes every count row kept under the id this device counts under (a guest's anonymous id, or the account's). How many went. */
  deleteCounts(): Promise<number>;
  // The admin's:
  listProfiles(): Promise<Profile[]>;
  /** The newest rows first, from a day on, and at most `max` of them (a bound on what one look at the admin page can cost). */
  listUsage(fromDayNum: number, max?: number): Promise<UsageDay[]>;
  /** Deletes count rows of days before `beforeDayNum`, at most `max` at a time (counts are not kept for good). How many went. */
  pruneUsage(beforeDayNum: number, max?: number): Promise<number>;
  listBlocked(): Promise<string[]>;
  block(email: string): Promise<void>;
  unblock(email: string): Promise<void>;
  copyInfo(uid: string): Promise<CopyInfo | null>;
  deleteCopyOf(uid: string): Promise<void>;
}

export const normEmail = (e: string): string => e.trim().toLowerCase();
/** "Sam" from "Sam Park", for a greeting. */
export const firstName = (displayName: string | null | undefined, email: string): string =>
  (displayName ?? '').trim().split(/\s+/)[0] || email.split('@')[0]!;
