/**
 * The stand-in account service (ADR-066): it must answer as the Firebase one does, because
 * the browser tests of the way in, of counting and of the admin page run on it.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FAKE_AS_KEY, FAKE_KEY, type FakeState, fakeAccountService } from './fake';
import type { Access, AccountService, UsageDay } from './types';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  store.set(FAKE_KEY, JSON.stringify({ admins: ['owner@example.com'], blocked: ['eve@example.com'] }));
});
afterEach(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

const server = (): FakeState => JSON.parse(store.get(FAKE_KEY)!) as FakeState;
/** The first answer a new listener gets. */
function next(svc: AccountService): Promise<Access> {
  return new Promise((resolve) => {
    const off = svc.onAccess((a) => {
      off();
      resolve(a);
    });
  });
}
/** Every answer from now on, as the app's gate hears them. */
function listen(svc: AccountService): Access[] {
  const heard: Access[] = [];
  svc.onAccess((a) => heard.push(a));
  return heard;
}
const tick = () => new Promise((r) => setTimeout(r, 0));
async function signedIn(email: string): Promise<{ svc: AccountService; access: Access }> {
  store.set(FAKE_AS_KEY, email);
  const svc = fakeAccountService();
  await svc.signIn();
  return { svc, access: await next(svc) };
}
function row(uid: string, dayNum: number, over: Partial<UsageDay> = {}): UsageDay {
  return {
    uid, dayNum, day: '2026-11-30', device: 'abcd1234', since: dayNum, guest: false, answers: 3, lessonSteps: 0, started: 0, finished: 0,
    minutes: 2, installed: false, platform: 'other', chesscom: false, v: 't', ...over,
  };
}

describe('the stand-in account service', () => {
  it('anyone signs in: allowed, a profile is created, the name is the address\'s first part', async () => {
    const { access } = await signedIn('Pat@Example.com');
    expect(access).toMatchObject({ kind: 'allowed', email: 'pat@example.com', name: 'pat', admin: false });
    expect(server().profiles.map((p) => p.email)).toEqual(['pat@example.com']);
  });

  it('the admin is let in as admin', async () => {
    expect((await signedIn('owner@example.com')).access).toMatchObject({ kind: 'allowed', admin: true });
  });

  it('a blocked address is blocked and gets no profile', async () => {
    const { access } = await signedIn('eve@example.com');
    expect(access).toMatchObject({ kind: 'blocked', email: 'eve@example.com' });
    expect(server().profiles).toEqual([]);
  });

  it('a sign-in with no address to sign in as fails and leaves the device signed out', async () => {
    const svc = fakeAccountService();
    await expect(svc.signIn()).rejects.toThrow();
    expect((await next(svc)).kind).toBe('signed-out');
  });

  it('countId is an anonymous id while signed out, the same on every call, and the account\'s once signed in', async () => {
    const svc = fakeAccountService();
    const a = await svc.countId();
    expect(a).toMatch(/^anon-[0-9a-f]{8}$/);
    expect(await svc.countId()).toBe(a);
    expect(await fakeAccountService().countId()).toBe(a);
    store.set(FAKE_AS_KEY, 'pat@example.com');
    await svc.signIn();
    expect(await svc.countId()).toBe('fake-pat@example.com');
    // What the device was before it signed in is kept, for the account's rows to name.
    expect(store.get('ct.anon')).toBe(a);
  });

  it('writeUsage keeps one row per person, day and device, and listUsage returns rows from a day on', async () => {
    const { svc } = await signedIn('owner@example.com');
    await svc.writeUsage([row('u1', 100), row('u1', 101)]);
    await svc.writeUsage([row('u1', 101, { answers: 9 }), row('u2', 102)]);
    expect((await svc.listUsage(101)).map((r) => [r.uid, r.dayNum, r.answers])).toEqual([['u2', 102, 3], ['u1', 101, 9]]);
    expect(await svc.listUsage(0)).toHaveLength(3);
  });

  it('the admin blocks and unblocks an address', async () => {
    const { svc } = await signedIn('owner@example.com');
    await svc.block('Pat@Example.com');
    expect(await svc.listBlocked()).toEqual(['eve@example.com', 'pat@example.com']);
    await svc.unblock('eve@example.com');
    expect(await svc.listBlocked()).toEqual(['pat@example.com']);
  });

  it('deleteAccount removes the profile, the copy and the person\'s own rows, signs out, and leaves another person\'s rows', async () => {
    const { svc, access } = await signedIn('pat@example.com');
    const uid = (access as { uid: string }).uid;
    await svc.copyStore(uid).write(0, { rev: 1, chunks: 1, bytes: 3, sha256: 'x', exportTime: '2026-11-30T00:00:00Z', deviceId: 'd', appVersion: 't', schemaVersion: 4 }, ['abc']);
    await svc.writeUsage([row(uid, 100), row('someone-else', 100)]);
    const heard = listen(svc);
    expect(await svc.deleteAccount(uid)).toBe('done');
    await tick();
    expect(heard).toContainEqual({ kind: 'signed-out', deletedUid: uid });
    expect(heard.at(-1)!.kind).toBe('signed-out');
    const s = server();
    expect(s.profiles).toEqual([]);
    expect(s.copies[uid]).toBeUndefined();
    expect(Object.values(s.usage).map((r) => r.uid)).toEqual(['someone-else']);
  });

  it('when a fresh sign-in is wanted first, deleteAccount says so and finishes on the next call', async () => {
    const { svc, access } = await signedIn('pat@example.com');
    store.set(FAKE_KEY, JSON.stringify({ ...server(), reauth: true }));
    const uid = (access as { uid: string }).uid;
    expect(await svc.deleteAccount(uid)).toBe('reauth');
    expect(server().profiles).toHaveLength(1);
    await svc.signIn();
    expect(await svc.deleteAccount(uid)).toBe('done');
    expect(server().profiles.some((p) => p.uid === (access as { uid: string }).uid)).toBe(false);
  });

  it('deleting names the account: after signing in as someone else, that other account is left alone', async () => {
    const { svc, access } = await signedIn('pat@example.com');
    const pat = (access as { uid: string }).uid;
    store.set(FAKE_AS_KEY, 'quinn@example.com');
    await svc.signIn();
    expect(await svc.deleteAccount(pat)).toBe('reauth');
    expect(server().profiles.map((p) => p.email).sort()).toEqual(['pat@example.com', 'quinn@example.com']);
  });

  it('listUsage gives the newest rows first and no more than asked for', async () => {
    const { svc } = await signedIn('owner@example.com');
    await svc.writeUsage([row('u1', 100), row('u1', 101), row('u1', 102)]);
    expect((await svc.listUsage(0, 2)).map((r) => r.dayNum)).toEqual([102, 101]);
  });

  it('a guest deletes the counts kept under their id, and only those', async () => {
    const svc = fakeAccountService();
    const id = (await svc.countId())!;
    await svc.writeUsage([row(id, 100, { guest: true }), row('someone-else', 100)]);
    expect(await svc.deleteCounts()).toBe(1);
    expect(Object.values(server().usage).map((r) => r.uid)).toEqual(['someone-else']);
  });

  it('pruneUsage removes rows before a day and says how many', async () => {
    const { svc } = await signedIn('owner@example.com');
    await svc.writeUsage([row('u1', 10), row('u1', 20), row('u1', 30)]);
    expect(await svc.pruneUsage(25)).toBe(2);
    expect((await svc.listUsage(0)).map((r) => r.dayNum)).toEqual([30]);
  });

  it('another device of a deleted account: signed in, no profile, known here before, so signed out with deletedUid', async () => {
    const { svc, access } = await signedIn('pat@example.com');
    const uid = (access as { uid: string }).uid;
    // The other device deleted the account: the profile is gone from the server.
    store.set(FAKE_KEY, JSON.stringify({ ...server(), profiles: [] }));
    const heard = listen(svc);
    svc.recheck();
    await tick();
    expect(heard).toContainEqual({ kind: 'signed-out', deletedUid: uid });
    expect(server().signedIn).toBeNull();
    expect(server().profiles).toEqual([]);
  });
});
