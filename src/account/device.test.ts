import { afterEach, describe, expect, it } from 'vitest';
import { deleteDb, getMeta, openDb, recordAttempt, setMeta } from '../db/db';
import type { AttemptDraft } from '../db/types';
import Dexie from 'dexie';
import { exportBackup, importBackup, serializeBackup } from '../db/backup';
import {
  accountDbName, accountToGuest, currentGuestDb, dbKey, dbNameFor, eraseDevice, GUEST_KEY, guestDbName, guestId, inferUsername, LEGACY_DB,
  LEGACY_OWNER_KEY, startGuest, takeGuest, TOUR_KEY,
} from './device';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
  };
}
const draft: AttemptDraft = {
  sessionId: null, context: 'practice', exerciseId: 'lichess:a', exerciseKind: 'puzzle', contentVersion: 'lichess-core@1',
  conceptId: 'tactics.double-attack', themes: [], rating: 1000, ts: 1, elapsedMs: 1, firstMove: 'e2e4',
  played: ['e2e4'], mistakes: 0, hints: 0, outcome: 'success', acceptedAlternative: false,
};
async function legacyWithPractice(): Promise<void> {
  const db = openDb(LEGACY_DB);
  await recordAttempt(db, draft);
  db.close();
}
afterEach(async () => {
  await deleteDb(LEGACY_DB);
});

describe('which database an account uses on this device', () => {
  it('the admin adopts the old database', async () => {
    await legacyWithPractice();
    expect(await dbNameFor('u-admin', true, memoryStorage())).toBe(LEGACY_DB);
  });

  it('a member never adopts the old database', async () => {
    await legacyWithPractice();
    const storage = memoryStorage();
    expect(await dbNameFor('u-sam', false, storage)).toBe('chess-trainer:u-sam');
    const old = openDb(LEGACY_DB);
    expect(await old.attempts.count()).toBe(1);
    old.close();
  });

  it('adoption is remembered', async () => {
    await legacyWithPractice();
    const storage = memoryStorage();
    expect(await dbNameFor('u-admin', true, storage)).toBe(LEGACY_DB);
    expect(await dbNameFor('u-admin', true, storage)).toBe(LEGACY_DB);
    expect(await dbNameFor('u-other-admin', true, storage)).toBe('chess-trainer:u-other-admin');
  });

  it('an empty old database is not adopted', async () => {
    openDb(LEGACY_DB).close();
    expect(await dbNameFor('u-admin', true, memoryStorage())).toBe('chess-trainer:u-admin');
  });
});

describe('the Chess.com username of an adopted database', () => {
  const name = `infer-${Math.random().toString(36).slice(2)}`;
  afterEach(async () => {
    await deleteDb(name);
  });

  it('is the player the stored games were fetched for', async () => {
    const db = openDb(name);
    await setMeta(db, 'chesscom.gamesOf', 'kyranstar');
    expect(await inferUsername(db)).toBe('kyranstar');
    expect(await getMeta(db, 'chesscom.username')).toBe('kyranstar');
  });

  it('nothing fetched, no username', async () => {
    const db = openDb(name);
    expect(await inferUsername(db)).toBeNull();
    expect(await getMeta(db, 'chesscom.username')).toBeUndefined();
  });

  it('a stored username is kept', async () => {
    const db = openDb(name);
    await setMeta(db, 'chesscom.gamesOf', 'old');
    await setMeta(db, 'chesscom.username', 'chosen');
    expect(await inferUsername(db)).toBe('chosen');
  });

  it('an unlinked account stays unlinked', async () => {
    const db = openDb(name);
    await setMeta(db, 'chesscom.gamesOf', 'old');
    await setMeta(db, 'chesscom.username', '');
    expect(await inferUsername(db)).toBe('');
  });
});

describe('a guest, and signing in', () => {
  const made: string[] = [];
  const open = (name: string) => {
    made.push(name);
    return openDb(name);
  };
  afterEach(async () => {
    for (const n of made.splice(0)) await deleteDb(n);
  });
  const attempt = (id: string, ts: number): AttemptDraft => ({ ...draft, exerciseId: `lichess:${id}`, ts });
  /** A guest on this device who has answered `n` positions. */
  async function guestWith(storage: Storage, n: number, setup?: (db: ReturnType<typeof openDb>) => Promise<void>): Promise<string> {
    const name = guestDbName(startGuest(storage));
    const db = open(name);
    for (let i = 0; i < n; i++) await recordAttempt(db, attempt(`g${i}`, 10 + i));
    await setup?.(db);
    db.close();
    return name;
  }
  /** A backup of an account that practised elsewhere, as its copy would bring it. */
  async function accountBackup(chesscom?: string): Promise<string> {
    const db = open(`acct-src-${Math.random().toString(36).slice(2)}`);
    await recordAttempt(db, attempt('a0', 5));
    if (chesscom !== undefined) await setMeta(db, 'chesscom.username', chesscom);
    const text = serializeBackup(await exportBackup(db));
    db.close();
    return text;
  }

  it('a device has no guest until one is started, and then always the same one', () => {
    const storage = memoryStorage();
    expect(guestId(storage)).toBeNull();
    expect(currentGuestDb(storage)).toBeNull();
    const id = startGuest(storage);
    expect(id).toMatch(/^[0-9a-f]{8}$/);
    expect(startGuest(storage)).toBe(id);
    expect(currentGuestDb(storage)).toBe(`chess-trainer:guest-${id}`);
  });

  it('no guest: nothing to take, and the account has its own database', async () => {
    const storage = memoryStorage();
    expect(await takeGuest('u-sam', false, storage)).toEqual({ name: 'chess-trainer:u-sam', how: 'none' });
  });

  it('a guest with answers and no account database here: the guest\'s database becomes the account\'s', async () => {
    const storage = memoryStorage();
    const guest = await guestWith(storage, 3);
    expect(await takeGuest('u-sam', false, storage)).toEqual({ name: guest, how: 'adopted' });
    expect(guestId(storage)).toBeNull();
    // From now on that is the account's database on this device, and a new guest gets another.
    expect(await takeGuest('u-sam', false, storage)).toEqual({ name: guest, how: 'none' });
    expect(await dbNameFor('u-sam', false, storage)).toBe(guest);
    expect(guestDbName(startGuest(storage))).not.toBe(guest);
    const db = open(guest);
    expect(await db.attempts.count()).toBe(3);
    db.close();
  });

  it('a guest and an account database with practice: every answer of the guest is merged in and the guest\'s database is gone', async () => {
    const storage = memoryStorage();
    const mine = open(accountDbName('u-sam'));
    await recordAttempt(mine, attempt('a0', 5));
    mine.close();
    const guest = await guestWith(storage, 3);
    expect(await takeGuest('u-sam', false, storage)).toEqual({ name: 'chess-trainer:u-sam', how: 'merged' });
    expect(guestId(storage)).toBeNull();
    expect(await Dexie.exists(guest)).toBe(false);
    const db = open(accountDbName('u-sam'));
    expect((await db.attempts.toArray()).map((a) => a.exerciseId).sort()).toEqual(['lichess:a0', 'lichess:g0', 'lichess:g1', 'lichess:g2']);
    db.close();
  });

  it('adopted: the account\'s Chess.com name wins when its copy arrives, though the guest\'s was set later', async () => {
    const storage = memoryStorage();
    const copy = await accountBackup('acct');
    await new Promise((r) => setTimeout(r, 5));
    const guest = await guestWith(storage, 1, (db) => setMeta(db, 'chesscom.username', 'guestname'));
    await takeGuest('u-sam', false, storage);
    const db = open(guest);
    await importBackup(db, copy);
    expect(await getMeta(db, 'chesscom.username')).toBe('acct');
    expect(await db.attempts.count()).toBe(2);
    db.close();
  });

  it('merged: the account\'s Chess.com name wins over the guest\'s, though the guest\'s was set later', async () => {
    const storage = memoryStorage();
    const mine = open(accountDbName('u-sam'));
    await recordAttempt(mine, attempt('a0', 5));
    await setMeta(mine, 'chesscom.username', 'acct');
    mine.close();
    await new Promise((r) => setTimeout(r, 5));
    await guestWith(storage, 1, (db) => setMeta(db, 'chesscom.username', 'guestname'));
    await takeGuest('u-sam', false, storage);
    const db = open(accountDbName('u-sam'));
    expect(await getMeta(db, 'chesscom.username')).toBe('acct');
    db.close();
  });

  it('a guest\'s Chess.com name fills an account that has none, in both branches', async () => {
    // Merged into a database that has no name.
    const a = memoryStorage();
    const mine = open(accountDbName('u-sam'));
    await recordAttempt(mine, attempt('a0', 5));
    mine.close();
    await guestWith(a, 1, (db) => setMeta(db, 'chesscom.username', 'guestname'));
    await takeGuest('u-sam', false, a);
    const merged = open(accountDbName('u-sam'));
    expect(await getMeta(merged, 'chesscom.username')).toBe('guestname');
    merged.close();
    // Adopted, then a copy with no name arrives.
    const b = memoryStorage();
    const guest = await guestWith(b, 1, (db) => setMeta(db, 'chesscom.username', 'guestname'));
    await takeGuest('u-pat', false, b);
    const adopted = open(guest);
    await importBackup(adopted, await accountBackup());
    expect(await getMeta(adopted, 'chesscom.username')).toBe('guestname');
    adopted.close();
  });

  it('a setting changed after sign-in is the later one again', async () => {
    const storage = memoryStorage();
    const copy = await accountBackup('acct');
    const guest = await guestWith(storage, 1, (db) => setMeta(db, 'chesscom.username', 'guestname'));
    await takeGuest('u-sam', false, storage);
    const db = open(guest);
    await setMeta(db, 'chesscom.username', 'chosen-now');
    await importBackup(db, copy);
    expect(await getMeta(db, 'chesscom.username')).toBe('chosen-now');
    db.close();
  });

  it('the admin\'s adopted old database is still his, and a guest there is merged into it', async () => {
    await legacyWithPractice();
    const storage = memoryStorage();
    expect(await dbNameFor('u-admin', true, storage)).toBe(LEGACY_DB);
    const guest = await guestWith(storage, 2);
    expect(await takeGuest('u-admin', true, storage)).toEqual({ name: LEGACY_DB, how: 'merged' });
    expect(await Dexie.exists(guest)).toBe(false);
    const db = openDb(LEGACY_DB);
    expect(await db.attempts.count()).toBe(3);
    db.close();
  });

  it('a guest with nothing in it is still taken, so a name typed in the tour is kept', async () => {
    const storage = memoryStorage();
    const guest = await guestWith(storage, 0, (db) => setMeta(db, 'chesscom.username', 'guestname'));
    expect(await takeGuest('u-sam', false, storage)).toEqual({ name: guest, how: 'adopted' });
  });

  it('a deleted account: its database here becomes the device\'s guest database, with every row', async () => {
    const storage = memoryStorage();
    const mine = open(accountDbName('u-sam'));
    await recordAttempt(mine, attempt('a0', 5));
    await setMeta(mine, 'copy.rev', 7);
    mine.close();
    await accountToGuest('u-sam', storage);
    expect(currentGuestDb(storage)).toBe('chess-trainer:u-sam');
    const db = open(currentGuestDb(storage)!);
    expect(await db.attempts.count()).toBe(1);
    // Nothing of the old account's copy bookkeeping is left to confuse a later sign-in.
    expect(await getMeta(db, 'copy.rev')).toBeUndefined();
    db.close();
    // Said twice (the service may), it changes nothing more.
    const id = guestId(storage);
    await accountToGuest('u-sam', storage);
    expect(guestId(storage)).toBe(id);
    // Signing in again takes that guest back as the account's.
    expect(await takeGuest('u-sam', false, storage)).toEqual({ name: 'chess-trainer:u-sam', how: 'adopted' });
  });

  it('a deleted account whose database was an adopted guest\'s: that one becomes the guest database', async () => {
    const storage = memoryStorage();
    const guest = await guestWith(storage, 2);
    await takeGuest('u-sam', false, storage);
    await accountToGuest('u-sam', storage);
    expect(currentGuestDb(storage)).toBe(guest);
    expect(storage.getItem(dbKey('u-sam'))).toBeNull();
  });

  it('a deleted account with no database here leaves the device without a guest', async () => {
    const storage = memoryStorage();
    await accountToGuest('u-nobody', storage);
    expect(guestId(storage)).toBeNull();
  });

  it('erasing the device removes the database and everything the app kept about this device', async () => {
    const storage = memoryStorage();
    const guest = await guestWith(storage, 2);
    storage.setItem(TOUR_KEY, '1');
    storage.setItem('ct.access', '{}');
    storage.setItem(LEGACY_OWNER_KEY, 'u-x');
    storage.setItem('ct.fake', '{"kept":true}');
    storage.setItem('other-app', 'kept');
    await eraseDevice(guest, storage);
    expect(await Dexie.exists(guest)).toBe(false);
    expect(storage.getItem(GUEST_KEY)).toBeNull();
    expect(storage.getItem(TOUR_KEY)).toBeNull();
    expect(storage.getItem('ct.access')).toBeNull();
    // Another account's claim on the old database is not this guest's to remove.
    expect(storage.getItem(LEGACY_OWNER_KEY)).toBe('u-x');
    expect(storage.getItem('ct.fake')).toBe('{"kept":true}');
    expect(storage.getItem('other-app')).toBe('kept');
  });

  it('erasing the device leaves another account\'s database on it, and the way to that database, alone', async () => {
    const storage = memoryStorage();
    // Pat signed in here once as a guest who was taken over: Pat's database is the adopted one.
    const pats = await guestWith(storage, 2);
    await takeGuest('u-pat', false, storage);
    // Now someone else uses the device as a guest and erases it.
    const guest = await guestWith(storage, 1);
    await eraseDevice(guest, storage);
    expect(await Dexie.exists(guest)).toBe(false);
    expect(await Dexie.exists(pats)).toBe(true);
    expect(await dbNameFor('u-pat', false, storage)).toBe(pats);
    // Erased by the one whose database it is, the way to it goes too.
    await eraseDevice(pats, storage);
    expect(storage.getItem(dbKey('u-pat'))).toBeNull();
  });

  it('erasing the device as a member keeps the admin\'s claim on the old database', async () => {
    await legacyWithPractice();
    const storage = memoryStorage();
    await dbNameFor('u-admin', true, storage);
    const guest = await guestWith(storage, 1);
    await eraseDevice(guest, storage);
    expect(storage.getItem(LEGACY_OWNER_KEY)).toBe('u-admin');
    expect(await dbNameFor('u-admin', true, storage)).toBe(LEGACY_DB);
  });
});
