/**
 * The app's own Firebase account service (src/account/firebase.ts) against the local auth and
 * Firestore emulators with the real rules: sign-in, the access answer, the profile, and the
 * account copy written and read through the rules. `npm run test:rules`.
 */
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteApp } from 'firebase/app';
import { GoogleAuthProvider, signInWithCredential } from 'firebase/auth';
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { firebaseAccountService } from '../src/account/firebase';
import type { Access, UsageDay } from '../src/account/types';

let env: RulesTestEnvironment;
let n = 0;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-chess-trainer',
    firestore: { rules: readFileSync('firebase/firestore.rules', 'utf8'), host: '127.0.0.1', port: 8085 },
  });
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'admins', 'owner@example.com'), { addedAt: 1 });
    await setDoc(doc(ctx.firestore(), 'blocked', 'eve@example.com'), { email: 'eve@example.com', at: 1 });
  });
});

function service() {
  return firebaseAccountService({
    config: { apiKey: 'demo-key', projectId: 'demo-chess-trainer', authDomain: 'localhost' },
    name: `app-${++n}`,
    emulators: { auth: 'http://127.0.0.1:9099', firestoreHost: '127.0.0.1', firestorePort: 8085 },
  });
}
const TODAY = Math.floor(Date.now() / 86_400_000);
function row(uid: string, over: Partial<UsageDay> = {}): UsageDay {
  return {
    uid, dayNum: TODAY, day: '2026-11-30', device: 'abcd1234', since: TODAY, guest: true, answers: 3, lessonSteps: 0, started: 0, finished: 0,
    minutes: 2, installed: false, platform: 'other', chesscom: false, v: 't', ...over,
  };
}

/** A fresh service (its own Firebase app) signed in as `email` on the emulator. */
async function signedIn(email: string, sub: string): Promise<{ svc: ReturnType<typeof firebaseAccountService>; access: Access }> {
  const svc = service();
  const access = await new Promise<Access>((resolve) => {
    svc.onAccess((a) => {
      if (a.kind !== 'checking' && a.kind !== 'signed-out') resolve(a);
    });
    void signInWithCredential(svc.auth, GoogleAuthProvider.credential(JSON.stringify({ sub, email, email_verified: true, name: 'Sam Park' })));
  });
  return { svc, access };
}

describe('the Firebase account service on the emulators', () => {
  it('anyone with a Google account is let in under the name Google gives, and their profile is created', async () => {
    const { svc, access } = await signedIn('Sam@Example.com', 'sub-sam');
    expect(access).toMatchObject({ kind: 'allowed', email: 'sam@example.com', name: 'Sam', admin: false, onboarded: false });
    const uid = (access as { uid: string }).uid;
    await svc.saveProfile(uid, { onboarded: true });
    await env.withSecurityRulesDisabled(async (ctx) => {
      expect((await getDoc(doc(ctx.firestore(), 'users', uid))).data()).toMatchObject({ email: 'sam@example.com', onboarded: true });
    });
  });

  it('the admin is let in as admin', async () => {
    const { access } = await signedIn('owner@example.com', 'sub-owner');
    expect(access).toMatchObject({ kind: 'allowed', admin: true });
  });

  it('a blocked address is told so', async () => {
    const { access } = await signedIn('eve@example.com', 'sub-eve');
    expect(access).toMatchObject({ kind: 'blocked', email: 'eve@example.com' });
  });

  it('the account copy is written and read back through the rules, with a conflict on a stale revision', async () => {
    const { svc, access } = await signedIn('sam@example.com', 'sub-sam2');
    const store = svc.copyStore((access as { uid: string }).uid);
    const m = { rev: 1, chunks: 2, bytes: 6, sha256: 'x', exportTime: '2026-11-20T00:00:00Z', deviceId: 'd', appVersion: 't', schemaVersion: 4 };
    expect(await store.write(0, m, ['abc', 'def'])).toBe('ok');
    expect(await store.write(0, { ...m, rev: 1 }, ['zzz'])).toBe('conflict');
    expect(await store.readManifest()).toMatchObject({ rev: 1, chunks: 2 });
    expect(await store.readChunks(m)).toEqual(['abc', 'def']);
    expect(await store.write(1, { ...m, rev: 2, chunks: 1 }, ['ghi'])).toBe('ok');
    expect(await store.readChunks({ ...m, rev: 2, chunks: 1 })).toEqual(['ghi']);
  });

  it('a guest gets an anonymous id in the background, stays signed out, and writes a count the admin lists', async () => {
    const guest = service();
    const heard: Access[] = [];
    guest.onAccess((a) => heard.push(a));
    const id = await guest.countId();
    expect(id).toBeTruthy();
    expect(await guest.countId()).toBe(id);
    await guest.writeUsage([row(id!, { answers: 7 })]);
    await new Promise((r) => setTimeout(r, 50));
    expect(heard.every((a) => a.kind === 'checking' || a.kind === 'signed-out')).toBe(true);
    const { svc } = await signedIn('owner@example.com', 'sub-owner3');
    expect((await svc.listUsage(TODAY - 90)).map((r) => [r.uid, r.answers])).toEqual([[id, 7]]);
  });

  it('the admin reads the newest rows first and no more than asked for', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      for (const back of [0, 1, 2, 3]) {
        const r = row('someone', { dayNum: TODAY - back, since: TODAY - 9 });
        await setDoc(doc(ctx.firestore(), 'usage', `someone_${r.dayNum}_abcd1234`), r);
      }
    });
    const { svc } = await signedIn('owner@example.com', 'sub-owner4');
    expect((await svc.listUsage(TODAY - 90, 2)).map((r) => TODAY - r.dayNum)).toEqual([0, 1]);
    expect((await svc.listUsage(TODAY - 2)).map((r) => TODAY - r.dayNum).sort()).toEqual([0, 1, 2]);
  });

  it('deleting someone\'s saved progress removes every chunk, whatever its manifest claims', async () => {
    const friend = await signedIn('sam@example.com', 'sub-sam13');
    const uid = (friend.access as { uid: string }).uid;
    await friend.svc.copyStore(uid).write(0, { rev: 1, chunks: 3, bytes: 9, sha256: 'x', exportTime: '2026-11-20T01:00:00Z', deviceId: 'd', appVersion: 't', schemaVersion: 4 }, ['abc', 'def', 'ghi']);
    // A manifest that understates what is stored (it is not validated by the rules).
    await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), 'users', uid, 'copy', 'manifest'), { rev: 2, chunks: 1, bytes: 3, exportTime: '2026-11-20T01:00:00Z' }));
    const { svc } = await signedIn('owner@example.com', 'sub-owner5');
    await svc.deleteCopyOf(uid);
    await env.withSecurityRulesDisabled(async (ctx) => {
      for (const i of ['0', '1', '2']) expect((await getDoc(doc(ctx.firestore(), 'users', uid, 'copy', 'manifest', 'chunks', i))).exists()).toBe(false);
      expect((await getDoc(doc(ctx.firestore(), 'users', uid, 'copy', 'manifest'))).exists()).toBe(false);
    });
  });

  it('a guest deletes the counts kept under their id, and only those', async () => {
    const guest = service();
    const id = (await guest.countId())!;
    await guest.writeUsage([row(id), row(id, { dayNum: TODAY - 1, since: TODAY - 1 })]);
    await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), 'usage', `other_${TODAY}_abcd1234`), row('other')));
    expect(await guest.deleteCounts()).toBe(2);
    await env.withSecurityRulesDisabled(async (ctx) => {
      expect((await getDoc(doc(ctx.firestore(), 'usage', `${id}_${TODAY}_abcd1234`))).exists()).toBe(false);
      expect((await getDoc(doc(ctx.firestore(), 'usage', `other_${TODAY}_abcd1234`))).exists()).toBe(true);
    });
  });

  it('the admin clears count rows older than a year, a few hundred at a time', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      for (const back of [0, 364, 366, 500]) {
        const r = row('someone', { dayNum: TODAY - back, since: TODAY - 600 });
        await setDoc(doc(ctx.firestore(), 'usage', `someone_${r.dayNum}_abcd1234`), r);
      }
    });
    const { svc } = await signedIn('owner@example.com', 'sub-owner6');
    expect(await svc.pruneUsage(TODAY - 365)).toBe(2);
    expect((await svc.listUsage(0)).map((r) => TODAY - r.dayNum).sort((a, b) => a - b)).toEqual([0, 364]);
  });

  it('an account counts under its own id', async () => {
    const { svc, access } = await signedIn('sam@example.com', 'sub-sam5');
    expect(await svc.countId()).toBe((access as { uid: string }).uid);
  });

  it('the admin sees profiles and a copy\'s time, blocks and unblocks, and deletes a copy', async () => {
    const friend = await signedIn('sam@example.com', 'sub-sam3');
    const uid = (friend.access as { uid: string }).uid;
    await friend.svc.copyStore(uid).write(0, { rev: 1, chunks: 1, bytes: 3, sha256: 'x', exportTime: '2026-11-20T01:00:00Z', deviceId: 'd', appVersion: 't', schemaVersion: 4 }, ['abc']);
    const { svc } = await signedIn('owner@example.com', 'sub-owner2');
    expect((await svc.listProfiles()).some((p) => p.uid === uid)).toBe(true);
    expect(await svc.copyInfo(uid)).toMatchObject({ exportTime: '2026-11-20T01:00:00Z', bytes: 3 });
    await svc.block('Sam@Example.com');
    expect(await svc.listBlocked()).toEqual(['eve@example.com', 'sam@example.com']);
    expect((await signedIn('sam@example.com', 'sub-sam3')).access.kind).toBe('blocked');
    await svc.unblock('eve@example.com');
    expect(await svc.listBlocked()).toEqual(['sam@example.com']);
    await svc.deleteCopyOf(uid);
    expect(await svc.copyInfo(uid)).toBeNull();
  });

  it('deleteAccount leaves nothing of the person under users or usage, and signs out saying so', async () => {
    const { svc, access } = await signedIn('sam@example.com', 'sub-sam4');
    const uid = (access as { uid: string }).uid;
    await svc.copyStore(uid).write(0, { rev: 1, chunks: 2, bytes: 6, sha256: 'x', exportTime: '2026-11-20T01:00:00Z', deviceId: 'd', appVersion: 't', schemaVersion: 4 }, ['abc', 'def']);
    await svc.writeUsage([row(uid, { guest: false }), row(uid, { guest: false, dayNum: TODAY - 1, since: TODAY - 1 })]);
    await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), 'usage', `other_${TODAY}_abcd1234`), row('other')));
    const heard: Access[] = [];
    svc.onAccess((a) => heard.push(a));
    expect(await svc.deleteAccount(uid)).toBe('done');
    await new Promise((r) => setTimeout(r, 100));
    // The very first word of the sign-out says the account is gone: the app must make the
    // practice on the device a guest's before it starts again, never after.
    expect(heard.find((a) => a.kind === 'signed-out')).toEqual({ kind: 'signed-out', deletedUid: uid });
    expect(svc.auth.currentUser).toBeNull();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const fs = ctx.firestore();
      expect((await getDoc(doc(fs, 'users', uid))).exists()).toBe(false);
      expect((await getDoc(doc(fs, 'users', uid, 'copy', 'manifest'))).exists()).toBe(false);
      expect((await getDoc(doc(fs, 'users', uid, 'copy', 'manifest', 'chunks', '1'))).exists()).toBe(false);
      expect((await getDoc(doc(fs, 'usage', `${uid}_${TODAY}_abcd1234`))).exists()).toBe(false);
      expect((await getDoc(doc(fs, 'usage', `${uid}_${TODAY - 1}_abcd1234`))).exists()).toBe(false);
      expect((await getDoc(doc(fs, 'usage', `other_${TODAY}_abcd1234`))).exists()).toBe(true);
    });
  });

  describe('with an answer kept on the device', () => {
    const store = new Map<string, string>();
    beforeEach(() => {
      store.clear();
      (globalThis as { localStorage?: unknown }).localStorage = {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      };
    });
    afterEach(() => {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    });

    it('an account deleted on another device is not made again: this device is signed out, saying so', async () => {
      const first = await signedIn('sam@example.com', 'sub-sam6');
      const uid = (first.access as { uid: string }).uid;
      expect(JSON.parse(store.get('ct.access')!)).toMatchObject({ kind: 'allowed', uid });
      await env.withSecurityRulesDisabled(async (ctx) => deleteDoc(doc(ctx.firestore(), 'users', uid)));
      const heard: Access[] = [];
      first.svc.onAccess((a) => heard.push(a));
      first.svc.recheck();
      await new Promise((r) => setTimeout(r, 400));
      expect(heard).toContainEqual({ kind: 'signed-out', deletedUid: uid });
      expect(first.svc.auth.currentUser).toBeNull();
      expect(store.get('ct.access')).toBeUndefined();
      await env.withSecurityRulesDisabled(async (ctx) => expect((await getDoc(doc(ctx.firestore(), 'users', uid))).exists()).toBe(false));
    });

    it('a session that ends without the person asking (the account deleted elsewhere, an hour on) leaves the practice reachable: signed out, saying whose it was', async () => {
      const { svc, access } = await signedIn('sam@example.com', 'sub-sam8');
      const uid = (access as { uid: string }).uid;
      const heard: Access[] = [];
      svc.onAccess((a) => heard.push(a));
      // Firebase ends the session by itself (as it does when the account no longer exists).
      await svc.auth.signOut();
      await new Promise((r) => setTimeout(r, 100));
      expect(heard.find((a) => a.kind === 'signed-out')).toEqual({ kind: 'signed-out', deletedUid: uid });
    });

    it('signing out because the person asked is a plain sign-out', async () => {
      const { svc } = await signedIn('sam@example.com', 'sub-sam9');
      const heard: Access[] = [];
      svc.onAccess((a) => heard.push(a));
      await svc.signOut();
      await new Promise((r) => setTimeout(r, 100));
      expect(heard.filter((a) => a.kind === 'signed-out')).toEqual([{ kind: 'signed-out' }]);
      expect(store.get('ct.access')).toBeUndefined();
    });

    it('deleting names the account: signed in as someone else, nothing is deleted', async () => {
      const { svc, access } = await signedIn('sam@example.com', 'sub-sam10');
      const uid = (access as { uid: string }).uid;
      expect(await svc.deleteAccount('somebody-else')).toBe('reauth');
      await env.withSecurityRulesDisabled(async (ctx) => expect((await getDoc(doc(ctx.firestore(), 'users', uid))).exists()).toBe(true));
      expect(svc.auth.currentUser?.uid).toBe(uid);
    });

    it('a deletion left waiting for a fresh sign-in is finished by one made soon, and forgotten after a quarter of an hour', async () => {
      const first = await signedIn('sam@example.com', 'sub-sam11');
      const uid = (first.access as { uid: string }).uid;
      await first.svc.signOut();
      // Long ago: the next sign-in is an ordinary one.
      store.set('ct.deleting', JSON.stringify({ uid, at: Date.now() - 16 * 60_000 }));
      const later = await signedIn('sam@example.com', 'sub-sam11');
      expect(later.access.kind).toBe('allowed');
      expect(store.get('ct.deleting')).toBeUndefined();
      await later.svc.signOut();
      // Just now: the sign-in finishes the deletion.
      store.set('ct.deleting', JSON.stringify({ uid, at: Date.now() - 60_000 }));
      const svc = service();
      const heard: Access[] = [];
      svc.onAccess((a) => heard.push(a));
      await signInWithCredential(svc.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'sub-sam11', email: 'sam@example.com', email_verified: true, name: 'Sam Park' })));
      await new Promise((r) => setTimeout(r, 600));
      expect(heard).toContainEqual({ kind: 'signed-out', deletedUid: uid });
      expect(heard.some((a) => a.kind === 'allowed')).toBe(false);
      await env.withSecurityRulesDisabled(async (ctx) => expect((await getDoc(doc(ctx.firestore(), 'users', uid))).exists()).toBe(false));
    });

    it('INCIDENT 2026-12-01: asking for a count id while Firebase is still restoring a saved Google session must not replace that session with an anonymous one', async () => {
      // A device's saved session, read back slowly, as a browser's storage is at start-up.
      const kept = new Map<string, unknown>();
      class SlowStorage {
        static type = 'LOCAL' as const;
        readonly type = 'LOCAL' as const;
        async _isAvailable() { return true; }
        async _set(key: string, value: unknown) { kept.set(key, value); }
        async _get(key: string) {
          await new Promise((r) => setTimeout(r, 150));
          return kept.get(key) ?? null;
        }
        async _remove(key: string) { kept.delete(key); }
        _addListener() {}
        _removeListener() {}
      }
      const setup = {
        config: { apiKey: 'demo-key', projectId: 'demo-chess-trainer', authDomain: 'localhost' },
        name: 'restoring',
        emulators: { auth: 'http://127.0.0.1:9099', firestoreHost: '127.0.0.1', firestorePort: 8085 },
        persistence: SlowStorage as never,
      };
      const first = firebaseAccountService(setup);
      const access = await new Promise<Access>((resolve) => {
        first.onAccess((a) => a.kind === 'allowed' && resolve(a));
        void signInWithCredential(first.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'sub-sam12', email: 'sam@example.com', email_verified: true, name: 'Sam Park' })));
      });
      const uid = (access as { uid: string }).uid;
      expect(JSON.parse(store.get('ct.access')!)).toMatchObject({ kind: 'allowed', uid });
      await deleteApp(first.auth.app);

      // The app is opened again: it starts on the kept answer and the counter asks for its id at once.
      const again = firebaseAccountService(setup);
      const heard: Access[] = [];
      again.onAccess((a) => heard.push(a));
      expect(again.auth.currentUser).toBeNull();
      expect(await again.countId()).toBe(uid);
      await new Promise((r) => setTimeout(r, 400));
      expect(again.auth.currentUser?.uid).toBe(uid);
      expect(again.auth.currentUser?.isAnonymous).toBe(false);
      expect(heard.some((a) => a.kind === 'signed-out')).toBe(false);
      expect(heard.at(-1)).toMatchObject({ kind: 'allowed', uid });
      expect(JSON.parse(store.get('ct.access')!)).toMatchObject({ kind: 'allowed', uid });
    });

    it('the anonymous id a device had is kept when it signs in', async () => {
      const svc = service();
      const anon = await svc.countId();
      expect(store.get('ct.anon')).toBe(anon);
      await new Promise<void>((resolve) => {
        svc.onAccess((a) => a.kind === 'allowed' && resolve());
        void signInWithCredential(svc.auth, GoogleAuthProvider.credential(JSON.stringify({ sub: 'sub-sam7', email: 'sam@example.com', email_verified: true, name: 'Sam Park' })));
      });
      expect(store.get('ct.anon')).toBe(anon);
      expect(await svc.countId()).not.toBe(anon);
    });
  });
});
