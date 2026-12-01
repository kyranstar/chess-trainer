/**
 * The account service on Firebase (ADR-063, ADR-066): Google sign-in for anyone, and Firestore
 * (the Lite SDK: no realtime, no cache of its own; the app has its own database) for profiles,
 * the account copy, blocked addresses and the daily counts. Only loaded by a build that
 * carries a Firebase config.
 *
 * Opening never waits on the network once the account has been let in on this device: the
 * last answer is kept, the app opens on it at once, and the server is asked again in the
 * background. A block therefore takes effect at the next open with a connection.
 * The server rules (firebase/firestore.rules) are what enforce everything; this only follows them.
 *
 * A guest has no account. Only so that a daily count can be written under an id the rules can
 * check, Firebase's anonymous sign-in is run in the background the first time a count is
 * sent; an anonymous user is "signed out" to the rest of the app.
 */
import { type FirebaseOptions, initializeApp } from 'firebase/app';
import {
  type Auth, browserPopupRedirectResolver, connectAuthEmulator, deleteUser, getRedirectResult, GoogleAuthProvider,
  indexedDBLocalPersistence, initializeAuth, inMemoryPersistence, onAuthStateChanged, signInAnonymously, signInWithPopup, signInWithRedirect, signOut, type User,
} from 'firebase/auth';
import {
  collection, connectFirestoreEmulator, deleteDoc, doc, type Firestore, getDoc, getDocs, getFirestore, query, runTransaction, setDoc, where,
} from 'firebase/firestore/lite';
import type { CopyManifest, CopyStore } from './copy';
import { preferRedirect } from './install';
import { type Access, type AccountService, ANON_KEY, type CopyInfo, firstName, normEmail, type Profile, type UsageDay, usageId } from './types';

export interface FirebaseSetup {
  config: FirebaseOptions;
  /** Tests: a name per instance, since one process holds several. */
  name?: string;
  /** Tests: the local emulators, and no persistence or popups. */
  emulators?: { auth: string; firestoreHost: string; firestorePort: number };
}

const ACCESS_KEY = 'ct.access';
/** An account whose deletion waits on a fresh sign-in (Google asks for one before removing an entry). */
const DELETING_KEY = 'ct.deleting';
const CHECK_TIMEOUT_MS = 10_000;
const MAX_CHUNKS = 16;

/** The answer kept from the last open, whoever it was for: the app opens on it at once. */
function bootAccess(): Access {
  try {
    const a = JSON.parse(localStorage.getItem(ACCESS_KEY) ?? 'null') as Access | null;
    return a && a.kind === 'allowed' ? a : { kind: 'checking' };
  } catch {
    return { kind: 'checking' };
  }
}

/** A redirect sign-in is under way in this tab (Firebase marks it in session storage). */
function redirectPending(): boolean {
  try {
    for (let i = 0; i < sessionStorage.length; i++) if (sessionStorage.key(i)?.startsWith('firebase:pendingRedirect:')) return true;
  } catch {
    // No session storage: assume none.
  }
  return false;
}

function cached(uid: string): Access | null {
  try {
    const a = JSON.parse(localStorage.getItem(ACCESS_KEY) ?? 'null') as Access | null;
    return a && 'uid' in a && a.uid === uid ? a : null;
  } catch {
    return null;
  }
}
function remember(a: Access): void {
  try {
    if (a.kind === 'allowed' || a.kind === 'blocked') localStorage.setItem(ACCESS_KEY, JSON.stringify(a));
    else if (a.kind === 'signed-out') localStorage.removeItem(ACCESS_KEY);
  } catch {
    // Storage blocked: the server is asked every time.
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('The sign-in check took too long.')), ms))]);
}

export function firebaseAccountService(setup: FirebaseSetup): AccountService & { auth: Auth; fs: Firestore } {
  const app = initializeApp(setup.config, setup.name);
  const auth = initializeAuth(app, setup.emulators
    ? { persistence: inMemoryPersistence }
    // No popup/redirect resolver here: given one, Firebase loads its helper frame from the network
    // before its first answer on Safari. It is passed to the sign-in calls instead.
    : { persistence: indexedDBLocalPersistence });
  const fs = getFirestore(app);
  if (setup.emulators) {
    connectAuthEmulator(auth, setup.emulators.auth, { disableWarnings: true });
    connectFirestoreEmulator(fs, setup.emulators.firestoreHost, setup.emulators.firestorePort);
  }
  const listeners = new Set<(a: Access) => void>();
  // Opening never waits on the network once an account has been let in on this device: the kept
  // answer comes first, and Firebase's own (which can take a minute on a dead connection) follows.
  let current: Access = setup.emulators && typeof localStorage === 'undefined' ? { kind: 'checking' } : bootAccess();
  let redirectError: string | undefined;
  /** An account just found deleted: said once, with the sign-out that follows. */
  let goneUid: string | undefined;
  let anonymous: Promise<string | null> | null = null;
  /** Back from Google, and Firebase has not said yet who that was. */
  let awaitingRedirect = !setup.emulators && redirectPending();
  const emit = (a: Access) => {
    if (a.kind !== 'checking') awaitingRedirect = false;
    current = a;
    remember(a);
    listeners.forEach((l) => l(a));
  };

  /** What the server says of this person. `deleted`: let in on this device before, and the profile is gone. */
  async function ask(user: User, before: Access | null): Promise<Access | 'deleted'> {
    const email = normEmail(user.email ?? '');
    if (!email || !user.emailVerified) return { kind: 'blocked', uid: user.uid, email };
    const [adminSnap, blockedSnap] = await Promise.all([getDoc(doc(fs, 'admins', email)), getDoc(doc(fs, 'blocked', email))]);
    const admin = adminSnap.exists();
    if (!admin && blockedSnap.exists()) return { kind: 'blocked', uid: user.uid, email };
    const ref = doc(fs, 'users', user.uid);
    const snap = await getDoc(ref);
    let profile = snap.exists() ? (snap.data() as Profile) : null;
    if (!profile) {
      // A profile is made only on a sign-in this device has no answer for. With one, a missing
      // profile means the account was deleted on another device, and it is not made again.
      if (before?.kind === 'allowed') return 'deleted';
      profile = {
        uid: user.uid, email, name: firstName(user.displayName, email), chesscom: null, createdAt: Date.now(),
        lastSeenAt: Date.now(), appVersion: __APP_VERSION__, onboarded: false, copyAt: null,
      };
      await setDoc(ref, profile);
    }
    return { kind: 'allowed', uid: user.uid, email, name: profile.name, admin, onboarded: !!profile.onboarded };
  }

  /** The account is gone: forget it here and say so, so the device goes on as a guest with its practice. */
  async function gone(uid: string): Promise<void> {
    try {
      localStorage.removeItem(ACCESS_KEY);
    } catch {
      // Storage blocked: nothing was kept.
    }
    goneUid = uid;
    await signOut(auth).catch(() => {});
    if (current.kind !== 'signed-out' || current.deletedUid !== uid) emit({ kind: 'signed-out', deletedUid: uid });
  }

  function deletionPending(uid: string): boolean {
    try {
      return localStorage.getItem(DELETING_KEY) === uid;
    } catch {
      return false;
    }
  }

  async function check(user: User): Promise<void> {
    // The fresh sign-in a deletion was waiting for: finish it before anything else.
    if (deletionPending(user.uid)) {
      if ((await erase(user)) === 'done') return;
    }
    const before = cached(user.uid);
    if (before) emit(before);
    if (typeof navigator !== 'undefined' && navigator.onLine === false && before) return;
    try {
      const fresh = await withTimeout(ask(user, before), CHECK_TIMEOUT_MS);
      if (auth.currentUser?.uid !== user.uid) return;
      if (fresh === 'deleted') await gone(user.uid);
      else emit(fresh);
    } catch (e) {
      if (!before) emit({ kind: 'error', message: navigator.onLine === false ? 'You are offline. Connect once to sign in.' : (e as Error).message });
    }
  }

  if (!setup.emulators && redirectPending()) {
    void getRedirectResult(auth, browserPopupRedirectResolver).catch((e: { code?: string; message?: string }) => {
      redirectError = e.code === 'auth/redirect-cancelled-by-user' ? undefined : (e.message ?? 'Sign-in did not finish.');
      if (current.kind === 'signed-out' || current.kind === 'checking') emit({ kind: 'signed-out', error: redirectError });
    });
  }
  onAuthStateChanged(auth, (user) => {
    // A guest's background id is not an account.
    if (!user || user.isAnonymous) {
      // The background id belongs to the session that got it.
      if (!user) anonymous = null;
      emit({ kind: 'signed-out', ...(redirectError ? { error: redirectError } : {}), ...(goneUid ? { deletedUid: goneUid } : {}) });
      goneUid = undefined;
    } else void check(user);
  });

  const chunkRef = (uid: string, i: number) => doc(fs, 'users', uid, 'copy', 'manifest', 'chunks', String(i));
  const manifestRef = (uid: string) => doc(fs, 'users', uid, 'copy', 'manifest');

  let erasing: Promise<'done' | 'reauth'> | null = null;
  /** Everything of the person on the server, then the sign-in entry itself. One run at a time: a fresh sign-in finishes a waiting deletion by itself, and the page asks for it too. */
  function erase(user: User): Promise<'done' | 'reauth'> {
    erasing ??= eraseNow(user).finally(() => {
      erasing = null;
    });
    return erasing;
  }
  async function eraseNow(user: User): Promise<'done' | 'reauth'> {
    const uid = user.uid;
    const mine = await getDocs(query(collection(fs, 'usage'), where('uid', '==', uid)));
    for (const d of mine.docs) await deleteDoc(d.ref);
    for (let i = 0; i < MAX_CHUNKS; i++) await deleteDoc(chunkRef(uid, i));
    await deleteDoc(manifestRef(uid));
    await deleteDoc(doc(fs, 'users', uid));
    try {
      await deleteUser(user);
    } catch (e) {
      if ((e as { code?: string }).code !== 'auth/requires-recent-login') throw e;
      // What was saved is gone already; the entry goes at the next sign-in, which finishes this.
      try {
        localStorage.setItem(DELETING_KEY, uid);
      } catch {
        // Storage blocked: the person is asked to sign in and delete again.
      }
      return 'reauth';
    }
    try {
      localStorage.removeItem(DELETING_KEY);
    } catch {
      // Storage blocked: nothing was kept.
    }
    await gone(uid);
    return 'done';
  }

  const copyStore = (uid: string): CopyStore => ({
    async readManifest() {
      const s = await getDoc(manifestRef(uid));
      return s.exists() ? (s.data() as CopyManifest) : null;
    },
    async readChunks(m) {
      return runTransaction(fs, async (tx) => {
        const now = await tx.get(manifestRef(uid));
        if (!now.exists() || (now.data() as CopyManifest).rev !== m.rev) throw new Error('The copy changed while it was read; it will be read again.');
        const out: string[] = [];
        for (let i = 0; i < m.chunks; i++) out.push(((await tx.get(chunkRef(uid, i))).data() as { data: string }).data);
        return out;
      });
    },
    async write(expectedRev, m, chunks) {
      return runTransaction(fs, async (tx) => {
        const now = await tx.get(manifestRef(uid));
        const old = now.exists() ? (now.data() as CopyManifest) : null;
        if ((old?.rev ?? 0) !== expectedRev) return 'conflict' as const;
        chunks.forEach((data, i) => tx.set(chunkRef(uid, i), { rev: m.rev, i, data }));
        for (let i = chunks.length; i < (old?.chunks ?? 0); i++) tx.delete(chunkRef(uid, i));
        tx.set(manifestRef(uid), m);
        return 'ok' as const;
      });
    },
  });

  return {
    mode: 'firebase',
    auth,
    fs,
    onAccess(cb) {
      listeners.add(cb);
      queueMicrotask(() => cb(current));
      return () => void listeners.delete(cb);
    },
    recheck() {
      if (auth.currentUser && !auth.currentUser.isAnonymous) void check(auth.currentUser);
    },
    pending: () => awaitingRedirect,
    async signIn() {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      if (preferRedirect()) return signInWithRedirect(auth, provider, browserPopupRedirectResolver);
      try {
        await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      } catch (e) {
        const code = (e as { code?: string }).code;
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') return signInWithRedirect(auth, provider, browserPopupRedirectResolver);
        if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') throw e;
      }
    },
    async signOut() {
      await signOut(auth);
    },
    async saveProfile(uid, p) {
      await setDoc(doc(fs, 'users', uid), p, { merge: true });
    },
    copyStore,
    async countId() {
      const user = auth.currentUser;
      if (user && !user.isAnonymous) return user.uid;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return user?.uid ?? null;
      anonymous ??= (async () => {
        try {
          const uid = auth.currentUser?.uid ?? (await signInAnonymously(auth)).user.uid;
          try {
            // Kept for the rows of the account this device may sign in to later.
            localStorage.setItem(ANON_KEY, uid);
          } catch {
            // Storage blocked: the guest and the account are then two people in the counts.
          }
          return uid;
        } catch {
          anonymous = null;
          return null;
        }
      })();
      const uid = await anonymous;
      // Signed in to an account meanwhile: that is the id.
      return auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser.uid : uid;
    },
    async writeUsage(rows) {
      for (const r of rows) await setDoc(doc(fs, 'usage', usageId(r)), r);
    },
    async deleteAccount() {
      if (erasing) return erasing;
      const user = auth.currentUser;
      if (!user || user.isAnonymous) return 'done';
      return erase(user);
    },
    async listProfiles() {
      return (await getDocs(collection(fs, 'users'))).docs.map((d) => d.data() as Profile);
    },
    async listUsage(fromDayNum) {
      return (await getDocs(query(collection(fs, 'usage'), where('dayNum', '>=', fromDayNum)))).docs.map((d) => d.data() as UsageDay);
    },
    async listBlocked() {
      return (await getDocs(collection(fs, 'blocked'))).docs.map((d) => d.id).sort();
    },
    async block(email) {
      const e = normEmail(email);
      await setDoc(doc(fs, 'blocked', e), { email: e, at: Date.now() });
    },
    async unblock(email) {
      await deleteDoc(doc(fs, 'blocked', normEmail(email)));
    },
    async copyInfo(uid): Promise<CopyInfo | null> {
      const s = await getDoc(manifestRef(uid));
      if (!s.exists()) return null;
      const m = s.data() as CopyManifest;
      return { uid, exportTime: m.exportTime, bytes: m.bytes };
    },
    async deleteCopyOf(uid) {
      const s = await getDoc(manifestRef(uid));
      const n = s.exists() ? (s.data() as CopyManifest).chunks : 0;
      for (let i = 0; i < Math.min(Math.max(n, 1) + 8, 64); i++) await deleteDoc(chunkRef(uid, i));
      await deleteDoc(manifestRef(uid));
    },
  };
}
