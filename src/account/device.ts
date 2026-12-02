/**
 * Which database is used on this device (ADR-063, ADR-066). Each account has its own, so
 * nothing of one account is seen by another on a shared device: `chess-trainer:<uid>`.
 *
 * Since ADR-066 nobody needs an account to start: a guest's practice is kept in a database of
 * its own from the first tap (`chess-trainer:guest-<id>`). When the guest signs in, that
 * database becomes the account's on this device (a name kept in storage; nothing is copied),
 * or, where the account already has one here, is merged into it by the ordinary restore. In
 * both cases the account's settings win: see `demoteSettings`.
 *
 * The database from before accounts (`chess-trainer`) holds the owner's practice on his phone,
 * and on every other device that ever opened the published app it holds the owner's games,
 * because that build fetched them by default. So only the admin adopts it, the first time he
 * signs in on a device where it holds practice, without a question (owner, 2026-11-20). It
 * keeps its name; the adoption is remembered in the device's storage.
 */
import Dexie from 'dexie';
import { exportBackup, importBackup, serializeBackup } from '../db/backup';
import { deleteDb, getMeta, openDb, setMeta, type TrainerDB } from '../db/db';
import { isPortableSetting, type SettingStamp, STAMP_PREFIX, stampKey } from '../db/stamps';

export const LEGACY_DB = 'chess-trainer';
export const LEGACY_OWNER_KEY = 'ct.legacyOwner';
export const accountDbName = (uid: string): string => `${LEGACY_DB}:${uid}`;

/** The guest of this device, if one is in use: a short random id. */
export const GUEST_KEY = 'ct.guest';
/** The guest's database when it is not the one named after the id (an account deleted on this device). */
export const GUEST_DB_KEY = 'ct.guestDb';
/** '1' once the tour was finished or left on this device. */
export const TOUR_KEY = 'ct.tour';
/**
 * Set when someone signs in from the tour's own step (ADR-068): the tour's last question, Chess.com, is
 * asked once the account is open. Signing in leaves the page on a phone (a redirect), so it cannot be kept in memory.
 */
export const AFTER_SIGN_IN_KEY = 'ct.afterSignIn';
/** The database an account uses on this device when it is not the one named after it (an adopted guest's). */
export const dbKey = (uid: string): string => `ct.db.${uid}`;
export const guestDbName = (id: string): string => `${LEGACY_DB}:guest-${id}`;

type Storage2 = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

let memory: Storage | null = null;
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    key: (i) => [...m.keys()][i] ?? null,
    clear: () => m.clear(),
    get length() {
      return m.size;
    },
  };
}

/** Whether this browser keeps what the app stores (it does not in some private windows, or with site data blocked). */
export function storageKept(): boolean {
  try {
    localStorage.setItem('ct.probe', '1');
    localStorage.removeItem('ct.probe');
    return typeof indexedDB !== 'undefined';
  } catch {
    return false;
  }
}

/**
 * What this browser will keep for the app, found by trying: 'kept' (as usual), 'page' (the
 * database works but nothing small is remembered between visits, so a guest lasts as long as
 * the page), or 'none' (no database can be opened: the app cannot run here at all).
 */
export async function probeStorage(): Promise<'kept' | 'page' | 'none'> {
  const database = await new Promise<boolean>((resolve) => {
    const done = (ok: boolean) => resolve(ok);
    // A browser that neither opens nor refuses is taken to refuse.
    const timer = setTimeout(() => done(false), 4_000);
    try {
      const open = indexedDB.open('ct-probe');
      open.onsuccess = () => {
        clearTimeout(timer);
        open.result.close();
        try {
          indexedDB.deleteDatabase('ct-probe');
        } catch {
          // Left behind, empty.
        }
        done(true);
      };
      open.onerror = () => {
        clearTimeout(timer);
        done(false);
      };
    } catch {
      clearTimeout(timer);
      done(false);
    }
  });
  if (!database) return 'none';
  return storageKept() ? 'kept' : 'page';
}

/** The device's storage; where the browser refuses to keep anything, one that lasts as long as the page, so the app can still be tried. */
export function deviceStorage(): Storage {
  if (storageKept()) return localStorage;
  memory ??= memoryStorage();
  return memory;
}

export function guestId(storage: Storage2 = localStorage): string | null {
  return storage.getItem(GUEST_KEY);
}

/** The database of this device's guest, or null when there is no guest. */
export function currentGuestDb(storage: Storage2 = localStorage): string | null {
  const id = guestId(storage);
  return id ? storage.getItem(GUEST_DB_KEY) ?? guestDbName(id) : null;
}

const newGuestId = (): string => crypto.randomUUID().replace(/-/g, '').slice(0, 8);

/** The guest of this device, made if there is none. */
export function startGuest(storage: Storage2 = localStorage): string {
  const have = guestId(storage);
  if (have) return have;
  const id = newGuestId();
  storage.setItem(GUEST_KEY, id);
  return id;
}

async function hasPractice(name: string): Promise<boolean> {
  if (!(await Dexie.exists(name))) return false;
  const db = openDb(name);
  try {
    return (await db.attempts.count()) > 0 || (await db.lessonEvents.count()) > 0 || (await db.sessions.count()) > 0;
  } finally {
    db.close();
  }
}

async function legacyHasPractice(): Promise<boolean> {
  if (!(await Dexie.exists(LEGACY_DB))) return false;
  const db = openDb(LEGACY_DB);
  try {
    return (await db.attempts.count()) > 0 || (await db.lessonEvents.count()) > 0;
  } finally {
    db.close();
  }
}

export async function dbNameFor(uid: string, admin: boolean, storage: Storage2 = localStorage): Promise<string> {
  const owner = storage.getItem(LEGACY_OWNER_KEY);
  if (owner === uid) return LEGACY_DB;
  if (!owner && admin && (await legacyHasPractice())) {
    storage.setItem(LEGACY_OWNER_KEY, uid);
    return LEGACY_DB;
  }
  return storage.getItem(dbKey(uid)) ?? accountDbName(uid);
}

/**
 * A guest's settings are given the oldest possible change time. The restore takes the later
 * change per setting, and a guest's are always the later ones: a Chess.com name typed in the
 * tour would replace the account's (and every device of the account would then drop its
 * games), and an opened lesson would move the account's place in it back. After this, whatever
 * the account has wins, and the guest's settings only fill what the account lacks. A setting
 * changed after sign-in is stamped anew and is the later one again.
 */
export async function demoteSettings(db: TrainerDB): Promise<void> {
  await db.transaction('rw', db.meta, async () => {
    const rows = await db.meta.toArray();
    const stamped = new Set<string>();
    for (const r of rows) {
      if (!r.key.startsWith(STAMP_PREFIX)) continue;
      const stamp = r.value as SettingStamp;
      stamped.add(stamp.key);
      await db.meta.put({ key: r.key, value: { ...stamp, ts: 0 } });
    }
    for (const r of rows) {
      if (isPortableSetting(r.key) && !stamped.has(r.key)) await db.meta.put({ key: stampKey(r.key), value: { key: r.key, ts: 0, deleted: false } satisfies SettingStamp });
    }
  });
}

const DELETE_WAIT_MS = 4_000;

function endGuest(storage: Storage2): void {
  storage.removeItem(GUEST_KEY);
  storage.removeItem(GUEST_DB_KEY);
}

/**
 * Sign-in on a device that has a guest. The guest's database becomes the account's
 * ('adopted'), or, where the account already has a database with practice here, is merged
 * into it and deleted ('merged'). Returns the database the account uses from now on. With no
 * guest it only names that database ('none'), so it is safe to call on every open.
 */
export async function takeGuest(uid: string, admin: boolean, storage: Storage2 = localStorage): Promise<{ name: string; how: 'none' | 'adopted' | 'merged' }> {
  const target = await dbNameFor(uid, admin, storage);
  const guest = currentGuestDb(storage);
  if (!guest) return { name: target, how: 'none' };
  if (guest === target || !(await Dexie.exists(guest))) {
    endGuest(storage);
    return { name: target, how: guest === target ? 'adopted' : 'none' };
  }
  const guestDb = openDb(guest);
  try {
    await demoteSettings(guestDb);
    // Only the database named after the account can be replaced by a name in storage; the
    // admin's old database and an earlier adopted one are merged into.
    if (target === accountDbName(uid) && !(await hasPractice(target))) {
      storage.setItem(dbKey(uid), guest);
      endGuest(storage);
      return { name: guest, how: 'adopted' };
    }
    const text = serializeBackup(await exportBackup(guestDb));
    const mine = openDb(target);
    try {
      await importBackup(mine, text);
    } finally {
      mine.close();
    }
  } finally {
    guestDb.close();
  }
  // Its rows are in the account's database now. Deleting it waits on any other tab that still
  // holds it open, which a suspended tab never lets go of: the wait is bounded, and a guest
  // database left behind is merged again (to no effect) and deleted at a later open.
  const deleted = await Promise.race([deleteDb(guest).then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), DELETE_WAIT_MS))]);
  if (deleted) endGuest(storage);
  return { name: target, how: 'merged' };
}

/**
 * The account was deleted (here, or found deleted on the server): its database on this device
 * becomes the device's guest database, so nothing practised is lost and the person goes on
 * as a guest. Safe to call twice.
 */
export async function accountToGuest(uid: string, storage: Storage2 = localStorage): Promise<void> {
  const legacy = storage.getItem(LEGACY_OWNER_KEY) === uid;
  const name = legacy ? LEGACY_DB : storage.getItem(dbKey(uid)) ?? accountDbName(uid);
  if (currentGuestDb(storage) === name) return;
  if (!(await Dexie.exists(name))) return;
  const db = openDb(name);
  try {
    // The copy's bookkeeping belongs to the account that is gone.
    await db.meta.where('key').startsWith('copy.').delete();
  } finally {
    db.close();
  }
  storage.removeItem(dbKey(uid));
  if (legacy) storage.removeItem(LEGACY_OWNER_KEY);
  storage.setItem(GUEST_KEY, newGuestId());
  storage.setItem(GUEST_DB_KEY, name);
}

/**
 * Deletes the database and everything the app kept about this device, so it starts as new.
 * What stays: the way to another account's database on a shared device (`ct.db.<uid>`, and
 * the admin's claim on the old database when it is not the one erased), since that practice
 * is someone else's; and the stand-in server of the tests (`ct.fake…`), which is not the device's.
 */
export async function eraseDevice(dbName: string, storage: Storage = localStorage): Promise<void> {
  await deleteDb(dbName);
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (!k || !k.startsWith('ct.') || k.startsWith('ct.fake')) continue;
    if (k.startsWith('ct.db.') && storage.getItem(k) !== dbName) continue;
    if (k === LEGACY_OWNER_KEY && dbName !== LEGACY_DB) continue;
    keys.push(k);
  }
  for (const k of keys) storage.removeItem(k);
}

/**
 * The published build used to carry the owner's Chess.com name as a default, so his phone has
 * none stored. The games on the device say whose they are (`chesscom.gamesOf`): that name is
 * stored, so his games keep arriving with the default gone. A name already stored, an empty
 * one (unlinked) included, is kept.
 */
export async function inferUsername(db: TrainerDB): Promise<string | null> {
  const stored = await getMeta<string>(db, 'chesscom.username');
  if (stored !== undefined) return stored;
  const owner = await getMeta<string>(db, 'chesscom.gamesOf');
  if (!owner) return null;
  await setMeta(db, 'chesscom.username', owner);
  return owner;
}
