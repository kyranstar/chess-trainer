/**
 * A stand-in for the Firebase account service, kept in this browser's localStorage, for the
 * browser tests (ADR-063, ADR-066; `AGENTS.md`: tests run with no cloud). It is only ever used
 * by a build without a Firebase config, and only when a test has written `ct.fake`.
 *
 * `ct.fake`: the whole "server" (admins, blocked addresses, profiles, copies, counts, who is signed in).
 * `ct.fake.as`: the Google address "Continue with Google" signs in as; empty, and the sign-in fails.
 * `ct.fake.anon`: this browser's anonymous id, made the first time a count is to be written.
 * `ct.fake.known`: the accounts this browser has been let in as (Firebase keeps its last answer likewise).
 */
import type { CopyManifest, CopyStore } from './copy';
import { type Access, type AccountService, ANON_KEY, type CopyInfo, firstName, normEmail, type Profile, USAGE_ROWS_MAX, type UsageDay, usageId } from './types';

export const FAKE_KEY = 'ct.fake';
export const FAKE_AS_KEY = 'ct.fake.as';
const FAKE_ANON_KEY = 'ct.fake.anon';
const FAKE_KNOWN_KEY = 'ct.fake.known';

export interface FakeState {
  signedIn: string | null;
  admins: string[];
  blocked: string[];
  profiles: Profile[];
  copies: Record<string, { manifest: CopyManifest | null; chunks: string[] }>;
  usage: Record<string, UsageDay>;
  /** Tests: the next `deleteAccount` asks for a fresh sign-in first, once. */
  reauth?: boolean;
}

const read = (): FakeState => ({ signedIn: null, admins: [], blocked: [], profiles: [], copies: {}, usage: {}, ...(JSON.parse(localStorage.getItem(FAKE_KEY) ?? '{}') as Partial<FakeState>) });
const write = (s: FakeState) => localStorage.setItem(FAKE_KEY, JSON.stringify(s));
const uidOf = (email: string) => `fake-${normEmail(email)}`;
const known = (): string[] => JSON.parse(localStorage.getItem(FAKE_KNOWN_KEY) ?? '[]') as string[];

export function fakeAccountService(): AccountService {
  const listeners = new Set<(a: Access) => void>();
  /** A fresh sign-in was asked for before deleting, and has not happened yet. */
  let awaitingFresh = false;
  const access = (): Access => {
    const s = read();
    if (!s.signedIn) return { kind: 'signed-out' };
    const email = normEmail(s.signedIn);
    const uid = uidOf(email);
    const admin = s.admins.includes(email);
    if (!admin && s.blocked.includes(email)) return { kind: 'blocked', uid, email };
    let profile = s.profiles.find((p) => p.uid === uid);
    if (!profile) {
      // Let in here before and no profile now: the account was deleted. It is not made again.
      if (known().includes(uid)) {
        s.signedIn = null;
        write(s);
        localStorage.setItem(FAKE_KNOWN_KEY, JSON.stringify(known().filter((k) => k !== uid)));
        return { kind: 'signed-out', deletedUid: uid };
      }
      profile = { uid, email, name: firstName(null, email), chesscom: null, createdAt: Date.now(), lastSeenAt: Date.now(), appVersion: __APP_VERSION__, onboarded: false, copyAt: null };
      s.profiles.push(profile);
      write(s);
    }
    if (!known().includes(uid)) localStorage.setItem(FAKE_KNOWN_KEY, JSON.stringify([...known(), uid]));
    return { kind: 'allowed', uid, email, name: profile.name, admin, onboarded: profile.onboarded };
  };
  const tell = (a: Access) => listeners.forEach((l) => l(a));
  const emit = () => tell(access());
  const store = (uid: string): CopyStore => ({
    async readManifest() {
      return read().copies[uid]?.manifest ?? null;
    },
    async readChunks() {
      return [...(read().copies[uid]?.chunks ?? [])];
    },
    async write(expectedRev, m, chunks) {
      const s = read();
      // As the rules have it: no copy without a profile.
      if (!s.profiles.some((x) => x.uid === uid)) throw new Error('Missing or insufficient permissions.');
      if ((s.copies[uid]?.manifest?.rev ?? 0) !== expectedRev) return 'conflict';
      s.copies[uid] = { manifest: m, chunks };
      const p = s.profiles.find((x) => x.uid === uid);
      if (p) p.copyAt = Date.parse(m.exportTime);
      write(s);
      return 'ok';
    },
  });
  const me = (): string | null => {
    const s = read();
    return s.signedIn ? uidOf(s.signedIn) : null;
  };
  return {
    mode: 'fake',
    onAccess(cb) {
      listeners.add(cb);
      queueMicrotask(() => listeners.has(cb) && cb(access()));
      return () => void listeners.delete(cb);
    },
    recheck: emit,
    pending: () => false,
    now: access,
    async signIn() {
      const as = localStorage.getItem(FAKE_AS_KEY);
      if (!as) throw new Error('Sign-in did not finish.');
      const s = read();
      s.signedIn = as;
      write(s);
      awaitingFresh = false;
      emit();
    },
    async signOut() {
      const s = read();
      s.signedIn = null;
      write(s);
      emit();
    },
    async saveProfile(uid, p) {
      const s = read();
      const i = s.profiles.findIndex((x) => x.uid === uid);
      if (i >= 0) s.profiles[i] = { ...s.profiles[i]!, ...p };
      write(s);
    },
    copyStore: store,
    async countId() {
      const uid = me();
      if (uid) return uid;
      let anon = localStorage.getItem(FAKE_ANON_KEY);
      if (!anon) {
        anon = `anon-${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
        localStorage.setItem(FAKE_ANON_KEY, anon);
      }
      // Kept for the rows of the account this device may sign in to later.
      localStorage.setItem(ANON_KEY, anon);
      return anon;
    },
    async writeUsage(rows) {
      const s = read();
      for (const r of rows) s.usage[usageId(r)] = r;
      write(s);
    },
    async deleteAccount(expected) {
      const uid = me();
      if (!uid) return 'done';
      if (uid !== expected) return 'reauth';
      const s = read();
      if (awaitingFresh) return 'reauth';
      if (s.reauth) {
        delete s.reauth;
        write(s);
        awaitingFresh = true;
        return 'reauth';
      }
      s.profiles = s.profiles.filter((p) => p.uid !== uid);
      delete s.copies[uid];
      s.usage = Object.fromEntries(Object.entries(s.usage).filter(([, r]) => r.uid !== uid));
      s.signedIn = null;
      write(s);
      localStorage.setItem(FAKE_KNOWN_KEY, JSON.stringify(known().filter((k) => k !== uid)));
      tell({ kind: 'signed-out', deletedUid: uid });
      return 'done';
    },
    async deleteCounts() {
      const uid = me() ?? localStorage.getItem(FAKE_ANON_KEY);
      if (!uid) return 0;
      const s = read();
      const before = Object.keys(s.usage).length;
      s.usage = Object.fromEntries(Object.entries(s.usage).filter(([, r]) => r.uid !== uid));
      write(s);
      return before - Object.keys(s.usage).length;
    },
    async pruneUsage(beforeDayNum, max = 300) {
      const s = read();
      const old = Object.entries(s.usage).filter(([, r]) => r.dayNum < beforeDayNum).slice(0, max);
      for (const [id] of old) delete s.usage[id];
      write(s);
      return old.length;
    },
    async listProfiles() {
      return read().profiles;
    },
    async listUsage(fromDayNum, max = USAGE_ROWS_MAX) {
      return Object.values(read().usage).filter((r) => r.dayNum >= fromDayNum).sort((a, b) => b.dayNum - a.dayNum || a.uid.localeCompare(b.uid)).slice(0, max);
    },
    async listBlocked() {
      return [...read().blocked].sort();
    },
    async block(email) {
      const s = read();
      const e = normEmail(email);
      if (!s.blocked.includes(e)) s.blocked.push(e);
      write(s);
    },
    async unblock(email) {
      const s = read();
      s.blocked = s.blocked.filter((b) => b !== normEmail(email));
      write(s);
    },
    async copyInfo(uid): Promise<CopyInfo | null> {
      const m = read().copies[uid]?.manifest;
      return m ? { uid, exportTime: m.exportTime, bytes: m.bytes } : null;
    },
    async deleteCopyOf(uid) {
      const s = read();
      delete s.copies[uid];
      write(s);
    },
  };
}
