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
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import {
  type Auth, browserPopupRedirectResolver, connectAuthEmulator, deleteUser, getRedirectResult, GoogleAuthProvider,
  indexedDBLocalPersistence, initializeAuth, inMemoryPersistence, onAuthStateChanged, type Persistence, signInAnonymously, signInWithPopup, signInWithRedirect, signOut, type User,
} from 'firebase/auth';
import {
  collection, connectFirestoreEmulator, deleteDoc, doc, type Firestore, getDoc, getDocs, getFirestore, limit, orderBy, query, runTransaction, setDoc, where,
} from 'firebase/firestore/lite';
import type { CopyManifest, CopyStore } from './copy';
import { preferRedirect } from './install';
import { type Access, type AccountService, ANON_KEY, type CopyInfo, firstName, normEmail, type Profile, USAGE_ROWS_MAX, type UsageDay, usageId } from './types';

export interface FirebaseSetup {
  config: FirebaseOptions;
  /** Tests: a name per instance, since one process holds several. */
  name?: string;
  /** Tests: the local emulators, and no persistence or popups. */
  emulators?: { auth: string; firestoreHost: string; firestorePort: number };
  /** Tests: where the session is kept (with the emulators it is otherwise kept in memory only). */
  persistence?: Persistence;
  /** The App Check site key (a score-based reCAPTCHA key, registered under "Fraud Defense"); absent, App Check is off (ADR-077). */
  appCheckKey?: string;
}

/** App Check runs in the published app when a key was built in, never against the emulators. */
export function appCheckWanted(setup: Pick<FirebaseSetup, 'appCheckKey' | 'emulators'>): boolean {
  return !!setup.appCheckKey && !setup.emulators;
}

const ACCESS_KEY = 'ct.access';
/** An account whose deletion waits on a fresh sign-in (Google asks for one before removing an entry): `{ uid, at }`. */
const DELETING_KEY = 'ct.deleting';
/** How long a waiting deletion stands. After it, a sign-in to that account is an ordinary one again. */
const DELETING_FOR_MS = 15 * 60_000;
/** How long the app waits to hear who came back from Google before it goes on without knowing. */
const REDIRECT_WAIT_MS = 8_000;
const CHECK_TIMEOUT_MS = 10_000;
const MAX_CHUNKS = 16;

/** The account this device was last let in as, if any. */
function keptAllowed(): Extract<Access, { kind: 'allowed' }> | null {
  try {
    const a = JSON.parse(localStorage.getItem(ACCESS_KEY) ?? 'null') as Access | null;
    return a && a.kind === 'allowed' ? a : null;
  } catch {
    return null;
  }
}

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
  // App Check (ADR-077): Google's servers are told that a request comes from this app in a real
  // browser, so that a script cannot fill the storage or the daily counts. It must be set up
  // before the first request. A failure here (a blocker, no connection) never stops the app:
  // until the owner switches enforcement on, requests without it are still served.
  if (appCheckWanted(setup)) {
    try {
      // The provider is the one the app is registered with in the console: "Fraud Defense", which is
      // reCAPTCHA Enterprise (the classic reCAPTCHA v3 provider is deprecated there and answers "App not registered").
      initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(setup.appCheckKey!), isTokenAutoRefreshEnabled: true });
    } catch {
      // Left off for this visit.
    }
  }
  const auth = initializeAuth(app, setup.emulators
    ? { persistence: setup.persistence ?? inMemoryPersistence }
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
  /** Back from Google, and Firebase has not said yet who that was. Cleared when it has, not by the first word that nobody is signed in (which comes before it). */
  let awaitingRedirect = !setup.emulators && redirectPending();
  /** The person asked to sign out: the sign-out that follows is theirs, not an account that went away. */
  let leaving = false;
  /**
   * This page started on an account's kept answer. Then no anonymous id is ever made on it,
   * whatever Firebase says later: if Firebase fails to read the saved session at start-up it
   * reports nobody, the kept answer is cleared, and an anonymous sign-in made after that
   * would be saved over the Google session (the lifecycle audit of ADR-066).
   */
  const bootedAsAccount = keptAllowed() !== null;
  const emit = (a: Access) => {
    if (a.kind === 'allowed' || a.kind === 'blocked') awaitingRedirect = false;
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

  /** A deletion of this account is waiting for the sign-in just made. One left waiting too long is forgotten. */
  function deletionPending(uid: string): boolean {
    try {
      const raw = localStorage.getItem(DELETING_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw) as { uid?: string; at?: number };
      if (typeof d.at !== 'number' || Date.now() - d.at > DELETING_FOR_MS) {
        localStorage.removeItem(DELETING_KEY);
        return false;
      }
      return d.uid === uid;
    } catch {
      return false;
    }
  }

  async function check(user: User): Promise<void> {
    // The fresh sign-in a deletion was waiting for: finish it before anything else. On the way
    // back from Google it is left to the redirect's own result (above).
    if (deletionPending(user.uid) && !awaitingRedirect) {
      try {
        if ((await erase(user)) === 'done') return;
      } catch {
        // Not finished now (no connection): the sign-in goes on as an ordinary one.
      }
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

  if (awaitingRedirect) {
    // Whoever came back, or nobody, or nothing within a few seconds: then the app stops waiting.
    const settled = () => {
      if (!awaitingRedirect) return;
      awaitingRedirect = false;
      // A new object, so that whoever is listening draws again: the wait is over, the answer is the same.
      const again = { ...current };
      listeners.forEach((l) => l(again));
    };
    setTimeout(settled, REDIRECT_WAIT_MS);
    void getRedirectResult(auth, browserPopupRedirectResolver).then((result) => {
      // A deletion was waiting for this fresh sign-in: it is finished with the user that came
      // back. (The same account restored from the device a moment earlier carries an old
      // token, which Google refuses for removing a sign-in, and no new answer follows it.)
      if (result?.user && deletionPending(result.user.uid)) {
        void erase(result.user).catch(() => {}).finally(settled);
        return;
      }
      // With a result, the account's own answer follows and ends the wait.
      if (!result) settled();
    }, (e: { code?: string; message?: string }) => {
      redirectError = e.code === 'auth/redirect-cancelled-by-user' ? undefined : (e.message ?? 'Sign-in did not finish.');
      awaitingRedirect = false;
      if (current.kind === 'signed-out' || current.kind === 'checking') emit({ kind: 'signed-out', error: redirectError });
      else listeners.forEach((l) => l(current));
    });
  }
  onAuthStateChanged(auth, (user) => {
    // A guest's background id is not an account.
    if (!user || user.isAnonymous) {
      // The background id belongs to the session that got it.
      if (!user) anonymous = null;
      // A session that ended without the person asking, on a device that had been let in:
      // the account was deleted (here, or elsewhere and Firebase has now noticed) or its
      // session was lost. Either way the practice on this device must stay reachable, so the
      // sign-out says whose it was and the app makes it a guest's (ADR-066).
      const was = goneUid ?? (leaving ? undefined : keptAllowed()?.uid);
      goneUid = undefined;
      leaving = false;
      emit({ kind: 'signed-out', ...(redirectError ? { error: redirectError } : {}), ...(was ? { deletedUid: was } : {}) });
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
    // Removing the entry signs out by itself, and that sign-out is heard before this
    // function goes on: it must already say that the account is gone.
    goneUid = uid;
    try {
      await deleteUser(user);
    } catch (e) {
      goneUid = undefined;
      if ((e as { code?: string }).code !== 'auth/requires-recent-login') throw e;
      // What was saved is gone already; the entry goes at the next sign-in, which finishes this.
      try {
        localStorage.setItem(DELETING_KEY, JSON.stringify({ uid, at: Date.now() }));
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
      // An account being deleted is not written to: chunks put back now would outlive it.
      if (erasing) throw new Error('This account is being deleted.');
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
    now: () => current,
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
      leaving = true;
      try {
        await signOut(auth);
      } catch (e) {
        leaving = false;
        throw e;
      }
    },
    async saveProfile(uid, p) {
      await setDoc(doc(fs, 'users', uid), p, { merge: true });
    },
    copyStore,
    async countId() {
      // Firebase restores a saved session a moment after the app has opened on its kept
      // answer. Until it has, nobody seems to be signed in, and an anonymous sign-in made
      // then REPLACES the saved Google session (the incident of 2026-12-01: every signed-in
      // device was signed out on its first open). So: wait until Firebase knows who is here.
      try {
        await auth.authStateReady();
      } catch {
        return null;
      }
      const user = auth.currentUser;
      if (user && !user.isAnonymous) return user.uid;
      // Someone is on the way back from Google: an anonymous sign-in now could displace them.
      if (awaitingRedirect) return null;
      // A device that was let in as an account is never given an anonymous id in its place:
      // if its session is truly gone, the sign-out says so first and clears the kept answer.
      if (bootedAsAccount || keptAllowed()) return null;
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
    async deleteAccount(uid) {
      if (erasing) return erasing;
      await auth.authStateReady();
      const user = auth.currentUser;
      if (!user || user.isAnonymous) return 'done';
      // Signed in as someone else (the fresh sign-in offers every Google account): not theirs to delete.
      if (user.uid !== uid) return 'reauth';
      return erase(user);
    },
    async deleteCounts() {
      await auth.authStateReady();
      const user = auth.currentUser;
      if (!user) return 0;
      const mine = await getDocs(query(collection(fs, 'usage'), where('uid', '==', user.uid)));
      for (const d of mine.docs) await deleteDoc(d.ref);
      return mine.docs.length;
    },
    async pruneUsage(beforeDayNum, max = 300) {
      const old = await getDocs(query(collection(fs, 'usage'), where('dayNum', '<', beforeDayNum), limit(max)));
      for (const d of old.docs) await deleteDoc(d.ref);
      return old.docs.length;
    },
    async listProfiles() {
      return (await getDocs(collection(fs, 'users'))).docs.map((d) => d.data() as Profile);
    },
    async listUsage(fromDayNum, max = USAGE_ROWS_MAX) {
      return (await getDocs(query(collection(fs, 'usage'), where('dayNum', '>=', fromDayNum), orderBy('dayNum', 'desc'), limit(max)))).docs.map((d) => d.data() as UsageDay);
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
      // Every chunk the rules allow, whatever the manifest claims (it is the person's own and is not validated).
      for (let i = 0; i < MAX_CHUNKS; i++) await deleteDoc(chunkRef(uid, i));
      await deleteDoc(manifestRef(uid));
    },
  };
}
