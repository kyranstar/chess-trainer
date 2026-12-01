/**
 * The server rules (ADR-063, opened to anyone by ADR-066), on the local Firestore emulator: who can read and write what.
 * Run with `npm run test:rules` (starts the emulators, needs Java; no cloud, no credentials).
 */
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, runTransaction, setDoc, where } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let env: RulesTestEnvironment;
const OWNER = 'owner@example.com';
const SAM = 'sam@example.com';
const EVE = 'eve@example.com';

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
    const fs = ctx.firestore();
    await setDoc(doc(fs, 'admins', OWNER), { addedAt: 1 });
    await setDoc(doc(fs, 'blocked', EVE), { email: EVE, at: 1 });
    await setDoc(doc(fs, 'users', 'u-sam'), profile('u-sam', SAM));
    await setDoc(doc(fs, 'users', 'u-sam', 'copy', 'manifest'), { rev: 1, chunks: 1, bytes: 10 });
    await setDoc(doc(fs, 'users', 'u-sam', 'copy', 'manifest', 'chunks', '0'), { rev: 1, i: 0, data: 'xyz' });
  });
});

function profile(uid: string, email: string) {
  return { uid, email, name: 'x', chesscom: null, createdAt: 1, lastSeenAt: 1, appVersion: 't', onboarded: false, copyAt: null };
}
const as = (uid: string, email: string, verified = true) => env.authenticatedContext(uid, { email, email_verified: verified }).firestore();
const owner = () => as('u-owner', OWNER);
const sam = () => as('u-sam', SAM);
const eve = () => as('u-eve', EVE);
const PAT = 'pat@example.com';
/** Nobody the tests set up: any verified Google address. */
const pat = () => as('u-pat', PAT);
/** A guest: signed in anonymously, with no address. */
const anon = () => env.authenticatedContext('u-anon', { firebase: { sign_in_provider: 'anonymous' } }).firestore();

const TODAY = Math.floor(Date.now() / 86_400_000);
function usage(uid: string, over: Record<string, unknown> = {}) {
  return {
    uid, dayNum: TODAY, day: '2026-11-30', device: 'abcd1234', since: TODAY - 30, guest: true,
    answers: 12, lessonSteps: 4, started: 1, finished: 1, minutes: 9, installed: false, platform: 'ios', chesscom: false, v: '0.1.0',
    ...over,
  };
}
const usageRef = (fs: ReturnType<typeof anon>, r: { uid: string; dayNum: number; device: string }) => doc(fs, 'usage', `${r.uid}_${r.dayNum}_${r.device}`);

describe('blocked', () => {
  it('only the admin lists, writes and deletes blocked entries', async () => {
    await assertSucceeds(getDocs(collection(owner(), 'blocked')));
    await assertSucceeds(setDoc(doc(owner(), 'blocked', PAT), { email: PAT, at: 2 }));
    await assertSucceeds(deleteDoc(doc(owner(), 'blocked', PAT)));
    await assertFails(getDocs(collection(sam(), 'blocked')));
    await assertFails(setDoc(doc(sam(), 'blocked', PAT), { email: PAT, at: 2 }));
    await assertFails(deleteDoc(doc(eve(), 'blocked', EVE)));
  });
  it('a blocked entry must name its own address', async () => {
    await assertFails(setDoc(doc(owner(), 'blocked', PAT), { email: SAM, at: 2 }));
  });
  it('an address reads its own blocked entry, which is how the app learns of it, and no one else\'s', async () => {
    await assertSucceeds(getDoc(doc(eve(), 'blocked', EVE)));
    await assertSucceeds(getDoc(doc(pat(), 'blocked', PAT)));
    await assertFails(getDoc(doc(pat(), 'blocked', EVE)));
  });
});

describe('admins', () => {
  it('only the address itself reads its admin entry, and no client writes one', async () => {
    await assertSucceeds(getDoc(doc(owner(), 'admins', OWNER)));
    await assertSucceeds(getDoc(doc(eve(), 'admins', EVE)));
    await assertFails(getDoc(doc(sam(), 'admins', OWNER)));
    await assertFails(setDoc(doc(eve(), 'admins', EVE), { addedAt: 2 }));
    await assertFails(setDoc(doc(owner(), 'admins', EVE), { addedAt: 2 }));
  });
});

describe('profiles and the account copy', () => {
  it('anyone with a verified Google address creates and reads their own profile and copy', async () => {
    await assertSucceeds(setDoc(doc(pat(), 'users', 'u-pat'), profile('u-pat', PAT)));
    await assertSucceeds(getDoc(doc(pat(), 'users', 'u-pat')));
    await assertSucceeds(setDoc(doc(pat(), 'users', 'u-pat', 'copy', 'manifest', 'chunks', '0'), { rev: 1, i: 0, data: 'abc' }));
    await assertSucceeds(setDoc(doc(pat(), 'users', 'u-pat', 'copy', 'manifest'), { rev: 1, chunks: 1, bytes: 3 }));
    await assertSucceeds(getDoc(doc(pat(), 'users', 'u-pat', 'copy', 'manifest', 'chunks', '0')));
    await assertSucceeds(setDoc(doc(sam(), 'users', 'u-sam'), { lastSeenAt: 5 }, { merge: true }));
  });
  it('a profile cannot claim another address', async () => {
    await assertFails(setDoc(doc(sam(), 'users', 'u-sam'), { email: OWNER }, { merge: true }));
  });
  it('a person cannot read or write another account', async () => {
    await assertFails(getDoc(doc(pat(), 'users', 'u-sam')));
    await assertFails(getDoc(doc(pat(), 'users', 'u-sam', 'copy', 'manifest', 'chunks', '0')));
    await assertFails(setDoc(doc(pat(), 'users', 'u-sam', 'copy', 'manifest'), { rev: 9 }));
    await assertFails(getDocs(collection(pat(), 'users')));
  });
  it('a blocked address can do nothing under users, not even create its own profile', async () => {
    await assertFails(getDoc(doc(eve(), 'users', 'u-eve')));
    await assertFails(setDoc(doc(eve(), 'users', 'u-eve'), profile('u-eve', EVE)));
    await assertFails(setDoc(doc(eve(), 'users', 'u-eve', 'copy', 'manifest'), { rev: 1 }));
  });
  it('a person who is blocked loses their own copy at once', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), 'blocked', SAM), { email: SAM, at: 2 }));
    await assertFails(getDoc(doc(sam(), 'users', 'u-sam')));
    await assertFails(getDoc(doc(sam(), 'users', 'u-sam', 'copy', 'manifest', 'chunks', '0')));
  });
  it('an unverified address is refused', async () => {
    const unverified = as('u-sam', SAM, false);
    await assertFails(getDoc(doc(unverified, 'users', 'u-sam')));
    await assertFails(getDoc(doc(unverified, 'users', 'u-sam', 'copy', 'manifest', 'chunks', '0')));
  });
  it('an anonymous id can do nothing under users', async () => {
    await assertFails(getDoc(doc(anon(), 'users', 'u-anon')));
    await assertFails(setDoc(doc(anon(), 'users', 'u-anon'), { uid: 'u-anon', email: '' }));
    await assertFails(setDoc(doc(anon(), 'users', 'u-anon', 'copy', 'manifest'), { rev: 1 }));
  });
  it('chunks are read one at a time, never listed (a list would hand out 16 MiB a request)', async () => {
    await assertSucceeds(getDoc(doc(sam(), 'users', 'u-sam', 'copy', 'manifest', 'chunks', '0')));
    await assertFails(getDocs(collection(sam(), 'users', 'u-sam', 'copy', 'manifest', 'chunks')));
  });
  it('a copy chunk numbered 16 is refused; 0 and 15 are accepted', async () => {
    const chunk = (i: string) => setDoc(doc(sam(), 'users', 'u-sam', 'copy', 'manifest', 'chunks', i), { rev: 2, i: Number(i), data: 'abc' });
    await assertSucceeds(chunk('0'));
    await assertSucceeds(chunk('15'));
    await assertFails(chunk('16'));
    await assertFails(chunk('160'));
    await assertFails(chunk('x'));
  });
  it('a copy cannot be written once the profile is deleted: its manifest is refused, and with it the whole write', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => deleteDoc(doc(ctx.firestore(), 'users', 'u-sam')));
    await assertFails(setDoc(doc(sam(), 'users', 'u-sam', 'copy', 'manifest'), { rev: 2, chunks: 1, bytes: 3 }));
    // As the app writes it, in one transaction: nothing of it lands.
    const fs = sam();
    await assertFails(runTransaction(fs, async (tx) => {
      tx.set(doc(fs, 'users', 'u-sam', 'copy', 'manifest', 'chunks', '0'), { rev: 2, i: 0, data: 'new' });
      tx.set(doc(fs, 'users', 'u-sam', 'copy', 'manifest'), { rev: 2, chunks: 1, bytes: 3 });
    }));
    await env.withSecurityRulesDisabled(async (ctx) => {
      const chunk = await getDoc(doc(ctx.firestore(), 'users', 'u-sam', 'copy', 'manifest', 'chunks', '0'));
      if ((chunk.data() as { data: string }).data !== 'xyz') throw new Error('a chunk of the refused write landed');
    });
  });
  it('a large copy is written in one transaction: sixteen chunks and the manifest', async () => {
    const fs = sam();
    await assertSucceeds(runTransaction(fs, async (tx) => {
      for (let i = 0; i < 16; i++) tx.set(doc(fs, 'users', 'u-sam', 'copy', 'manifest', 'chunks', String(i)), { rev: 2, i, data: 'abc' });
      tx.set(doc(fs, 'users', 'u-sam', 'copy', 'manifest'), { rev: 2, chunks: 16, bytes: 48 });
    }));
  });
  it('a profile holds only its known fields, each of its own type and size', async () => {
    const mine = () => doc(pat(), 'users', 'u-pat');
    await assertSucceeds(setDoc(mine(), profile('u-pat', PAT)));
    await assertSucceeds(setDoc(mine(), { name: 'Pat', chesscom: 'patplays', lastSeenAt: 7, copyAt: 9, onboarded: true, appVersion: '0.2.0' }, { merge: true }));
    await assertSucceeds(setDoc(mine(), { chesscom: null }, { merge: true }));
    const refused: [string, Record<string, unknown>][] = [
      ['a name that is not text', { name: { a: 1 } }],
      ['an empty name', { name: '' }],
      ['a long name', { name: 'n'.repeat(101) }],
      ['an unknown field', { notes: 'anything at all' }],
      ['a Chess.com name that is not text', { chesscom: 5 }],
      ['a long Chess.com name', { chesscom: 'c'.repeat(61) }],
      ['a time that is not a number', { lastSeenAt: 'yesterday' }],
      ['a created time that is not a number', { createdAt: null }],
      ['a flag that is not a boolean', { onboarded: 'yes' }],
      ['a long version', { appVersion: 'v'.repeat(41) }],
      ['a copy time that is text', { copyAt: 'x' }],
    ];
    for (const [why, change] of refused) await assertFails(setDoc(mine(), change, { merge: true })).catch(() => { throw new Error(`accepted: ${why}`); });
    // A profile cannot be made without the fields the admin page reads.
    await assertFails(setDoc(doc(sam(), 'users', 'u-sam'), { uid: 'u-sam', email: SAM }));
  });
  it('a blocked person may still delete what was theirs, and nothing more', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), 'blocked', SAM), { email: SAM, at: 2 }));
    await assertFails(setDoc(doc(sam(), 'users', 'u-sam'), { lastSeenAt: 9 }, { merge: true }));
    await assertSucceeds(deleteDoc(doc(sam(), 'users', 'u-sam', 'copy', 'manifest', 'chunks', '0')));
    await assertSucceeds(deleteDoc(doc(sam(), 'users', 'u-sam', 'copy', 'manifest')));
    await assertSucceeds(deleteDoc(doc(sam(), 'users', 'u-sam')));
  });
  it('a person deletes their own copy and profile; another person cannot', async () => {
    await assertFails(deleteDoc(doc(pat(), 'users', 'u-sam', 'copy', 'manifest', 'chunks', '0')));
    await assertFails(deleteDoc(doc(pat(), 'users', 'u-sam')));
    await assertSucceeds(deleteDoc(doc(sam(), 'users', 'u-sam', 'copy', 'manifest', 'chunks', '0')));
    await assertSucceeds(deleteDoc(doc(sam(), 'users', 'u-sam', 'copy', 'manifest')));
    await assertSucceeds(deleteDoc(doc(sam(), 'users', 'u-sam')));
  });
  it('the admin lists profiles and reads when a copy was saved, but never its content', async () => {
    await assertSucceeds(getDocs(collection(owner(), 'users')));
    await assertSucceeds(getDoc(doc(owner(), 'users', 'u-sam', 'copy', 'manifest')));
    await assertFails(getDoc(doc(owner(), 'users', 'u-sam', 'copy', 'manifest', 'chunks', '0')));
    await assertFails(setDoc(doc(owner(), 'users', 'u-sam', 'copy', 'manifest'), { rev: 9 }));
  });
  it('the admin deletes a blocked person\'s copy', async () => {
    await assertSucceeds(deleteDoc(doc(owner(), 'users', 'u-sam', 'copy', 'manifest', 'chunks', '0')));
    await assertSucceeds(deleteDoc(doc(owner(), 'users', 'u-sam', 'copy', 'manifest')));
  });
  it('the admin has an account of their own', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'users', 'u-owner'), profile('u-owner', OWNER)));
    await assertSucceeds(setDoc(doc(owner(), 'users', 'u-owner', 'copy', 'manifest'), { rev: 1, chunks: 0, bytes: 0 }));
  });
});

describe('daily counts', () => {
  it('an anonymous id writes and rewrites its own usage row', async () => {
    const r = usage('u-anon');
    await assertSucceeds(setDoc(usageRef(anon(), r), r));
    await assertSucceeds(setDoc(usageRef(anon(), r), { ...r, answers: 13 }));
  });
  it('an account writes its own usage row, with the anonymous id it had before', async () => {
    const r = usage('u-sam', { guest: false, was: 'u-anon', tour: 4 });
    await assertSucceeds(setDoc(usageRef(sam(), r), r));
  });
  it('a row is accepted up to eight days back and one day ahead', async () => {
    for (const dayNum of [TODAY - 8, TODAY + 1]) {
      const r = usage('u-anon', { dayNum });
      await assertSucceeds(setDoc(usageRef(anon(), r), r));
    }
  });
  it('a usage row is refused for another uid, a wrong id, a wrong day, an extra field or a value out of bounds', async () => {
    const mine = usage('u-anon');
    const refused: [string, Record<string, unknown>, string?][] = [
      ['another uid', usage('u-sam')],
      ['an id that does not match', mine, 'u-anon_1_abcd1234'],
      ['nine days old', usage('u-anon', { dayNum: TODAY - 9 })],
      ['two days ahead', usage('u-anon', { dayNum: TODAY + 2 })],
      ['an extra field', { ...mine, fen: 'x' }],
      ['a missing field', (() => { const { answers: _a, ...rest } = mine; return rest; })()],
      ['too many answers', usage('u-anon', { answers: 3001 })],
      ['negative answers', usage('u-anon', { answers: -1 })],
      ['answers not a whole number', usage('u-anon', { answers: 1.5 })],
      ['more minutes than a day has', usage('u-anon', { minutes: 1441 })],
      ['a tour step past the last', usage('u-anon', { tour: 5 })],
      ['an unknown platform', usage('u-anon', { platform: 'x' })],
      ['a long version', usage('u-anon', { v: 'v'.repeat(41) })],
      ['a device that is not eight hex characters', usage('u-anon', { device: 'ABCD1234' })],
      ['a day that is not a date', usage('u-anon', { day: 'today' })],
      ['a guest flag that is not a boolean', usage('u-anon', { guest: 'yes' })],
      ['a long earlier id', usage('u-anon', { was: 'w'.repeat(129) })],
      ['a first day after the day itself', usage('u-anon', { since: TODAY + 1 })],
      ['a first day that is not a whole number', usage('u-anon', { since: 'long ago' })],
      ['an installed flag that is not a boolean', usage('u-anon', { installed: 1 })],
      ['a Chess.com flag that is a name', usage('u-anon', { chesscom: 'somebody' })],
    ];
    for (const [why, r, id] of refused) {
      const row = r as { uid: string; dayNum: number; device: string };
      const ref = id ? doc(anon(), 'usage', id) : usageRef(anon(), row);
      await assertFails(setDoc(ref, r)).catch(() => { throw new Error(`accepted: ${why}`); });
    }
  });
  it('a row says truthfully whether it is a guest\'s, and its numbers are what a day can hold (the audit of ADR-066)', async () => {
    // An anonymous id is a guest; an account is not.
    await assertFails(setDoc(usageRef(anon(), usage('u-anon', { guest: false })), usage('u-anon', { guest: false })));
    await assertFails(setDoc(usageRef(sam(), usage('u-sam', { guest: true })), usage('u-sam', { guest: true })));
    for (const over of [{ answers: 3001 }, { lessonSteps: 3001 }, { started: 201 }, { finished: 201 }]) {
      const r = usage('u-anon', over);
      await assertFails(setDoc(usageRef(anon(), r), r)).catch(() => { throw new Error(`accepted: ${JSON.stringify(over)}`); });
    }
    const most = usage('u-anon', { answers: 3000, lessonSteps: 3000, started: 200, finished: 200, minutes: 1440 });
    await assertSucceeds(setDoc(usageRef(anon(), most), most));
  });
  it('nobody signed out writes a usage row', async () => {
    const r = usage('u-anon');
    await assertFails(setDoc(usageRef(env.unauthenticatedContext().firestore(), r), r));
  });
  it('only the admin lists all usage; a person reads and deletes the rows whose uid is theirs', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      for (const r of [usage('u-sam', { guest: false }), usage('u-pat', { guest: false }), usage('u-anon')]) await setDoc(usageRef(ctx.firestore(), r), r);
    });
    await assertSucceeds(getDocs(query(collection(owner(), 'usage'), where('dayNum', '>=', TODAY - 90))));
    await assertFails(getDocs(collection(sam(), 'usage')));
    await assertSucceeds(getDocs(query(collection(sam(), 'usage'), where('uid', '==', 'u-sam'))));
    await assertFails(getDocs(query(collection(sam(), 'usage'), where('uid', '==', 'u-pat'))));
    await assertFails(deleteDoc(usageRef(sam(), usage('u-pat'))));
    await assertSucceeds(deleteDoc(usageRef(sam(), usage('u-sam'))));
    await assertSucceeds(deleteDoc(usageRef(owner(), usage('u-pat'))));
  });
});
