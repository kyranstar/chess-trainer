/**
 * In front of the app (ADR-063, ADR-066): which screen shows, and which database the app runs on.
 *
 * Local mode (a build without accounts): the app as it always was, on the one database.
 * Otherwise a device is in one of three states. *New*: the welcome screen and the tour.
 * *Guest*: someone practising with no account, on a database of their own made at the first
 * tap. *Account*: signed in with Google; a guest's database on the device is taken over by
 * the account at that moment (src/account/device.ts).
 *
 * Nothing here waits on the network before a person can practise: a device that has been let
 * in opens on its kept answer, a guest opens at once, and a new device sees the welcome
 * screen at once. Signing in, signing out, another account or another tab doing any of those
 * reloads the page, so nothing of one person stays in memory for the next.
 */
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { DbContext } from '../app/store';
import { getMeta, openDb, type TrainerDB } from '../db/db';
import { installPack } from '../db/pack';
import { WhatIsSaved } from '../ui/About';
import { applyLook, isLookId, LOOK_SETTING } from '../ui/looks';
import { AccountContext, type AccountInfo } from './context';
import { hasNoPractice, pullCopy } from './copy';
import { accountToGuest, currentGuestDb, deviceStorage, GUEST_KEY, guestDbName, inferUsername, startGuest, takeGuest, TOUR_KEY } from './device';
import { AccessError, Blocked, Restoring, Splash } from './Onboarding';
import { setRole } from './role';
import { getAccountService } from './service';
import { Tour, Welcome } from './Tour';
import type { Access, AccountService } from './types';
import { useCopySync } from './useCopySync';
import { useUsage } from './useUsage';

export function AccountGate({ children }: { children: ReactNode }) {
  const [service, setService] = useState<AccountService | null | undefined>(undefined);
  useEffect(() => {
    void getAccountService().then(setService);
  }, []);
  if (service === undefined) return <Splash />;
  if (service === null) return <LocalMode>{children}</LocalMode>;
  return <Accounts service={service}>{children}</Accounts>;
}

function LocalMode({ children }: { children: ReactNode }) {
  const db = useMemo(() => openDb(), []);
  setRole('local');
  useEffect(() => {
    void getMeta<string>(db, LOOK_SETTING).then((look) => isLookId(look) && applyLook(look));
  }, [db]);
  return <DbContext.Provider value={db}>{children}</DbContext.Provider>;
}

function CopySync({ db, account }: { db: TrainerDB; account: AccountInfo }) {
  useCopySync(db, account);
  return null;
}

/** The daily count (ADR-066), for a guest as for an account. */
function Usage({ db, account }: { db: TrainerDB; account: AccountInfo }) {
  useUsage(db, account);
  return null;
}

const RESTORE_WAIT_MS = 6_000;
/** What `Opened.who` is for a guest; an account's is its uid. */
const GUEST = 'guest';

type Opened = { who: string; db: TrainerDB; phase: 'restoring' | 'ready' };

async function applyStoredLook(db: TrainerDB): Promise<void> {
  const look = await getMeta<string>(db, LOOK_SETTING).catch(() => undefined);
  if (isLookId(look)) applyLook(look);
}

function Accounts({ service, children }: { service: AccountService; children: ReactNode }) {
  const store = useMemo(() => deviceStorage(), []);
  const [access, setAccess] = useState<Access>({ kind: 'checking' });
  const [opened, setOpened] = useState<Opened | null>(null);
  /** The guest's database while the tour runs in front of it. */
  const [touring, setTouring] = useState<TrainerDB | null>(null);
  /** "What is saved", read from the welcome screen before anything else. */
  const [about, setAbout] = useState(false);
  /** Bumped when the device's storage changed under this component (a deleted account made a guest). */
  const [, again] = useState(0);

  useEffect(() => service.onAccess(setAccess), [service]);
  useEffect(() => {
    const recheck = () => service.recheck();
    window.addEventListener('online', recheck);
    return () => window.removeEventListener('online', recheck);
  }, [service]);
  // Another tab became a guest, signed in (the guest is taken over) or erased the device.
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (e.key === GUEST_KEY || e.key === null) window.location.reload();
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);

  // Who the server says is here now, against who the app was opened for: any change starts clean.
  useEffect(() => {
    if (access.kind === 'checking' || access.kind === 'error') return;
    const deleted = access.kind === 'signed-out' ? access.deletedUid : undefined;
    if (!opened) {
      // An account found deleted before anything was opened: its practice here goes on as a guest's.
      if (deleted) void accountToGuest(deleted, store).catch(() => {}).then(() => again((n) => n + 1));
      return;
    }
    const now = access.kind === 'allowed' ? access.uid : access.kind === 'blocked' ? 'blocked' : GUEST;
    if (now === opened.who && !deleted) return;
    void (async () => {
      if (deleted) await accountToGuest(deleted, store).catch(() => {});
      window.location.reload();
    })();
  }, [access, opened, store]);

  const done = (key: string) => {
    try {
      store.setItem(key, '1');
    } catch {
      // Storage refused: the tour is shown again next time.
    }
  };

  // An account: its database (a guest's on this device becomes its own), then the app.
  const allowedUid = access.kind === 'allowed' ? access.uid : null;
  useEffect(() => {
    if (access.kind !== 'allowed' || opened) return;
    const a = access;
    void (async () => {
      setRole(a.admin ? 'admin' : 'member');
      const { name } = await takeGuest(a.uid, a.admin, store);
      const db = openDb(name);
      await inferUsername(db);
      done(TOUR_KEY);
      // A new device of an account that has practised elsewhere: bring the progress in first.
      // Someone who practised here as a guest is not kept waiting; theirs is merged behind the app.
      if (navigator.onLine && (await hasNoPractice(db))) {
        try {
          const copies = service.copyStore(a.uid);
          // A dead connection must not hold the app: after a few seconds it opens without the copy,
          // which is then merged in the background.
          const manifest = await Promise.race([copies.readManifest(), new Promise<null>((r) => setTimeout(() => r(null), RESTORE_WAIT_MS))]);
          if (manifest) {
            setOpened({ who: a.uid, db, phase: 'restoring' });
            await pullCopy(db, copies);
          }
        } catch {
          // Not merged now: the copy is tried again in the background once the app is open.
        }
      }
      await applyStoredLook(db);
      setOpened({ who: a.uid, db, phase: 'ready' });
    })();
    // Opens once per account; later answers for the same account only refresh the name.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedUid]);

  // A guest: opened at once, whatever the network does. Not while a sign-in is on its way back from Google.
  const guestDb = access.kind === 'signed-out' || (access.kind === 'checking' && !service.pending()) ? currentGuestDb(store) : null;
  useEffect(() => {
    if (!guestDb || opened || touring) return;
    setRole('member');
    const db = openDb(guestDb);
    done(TOUR_KEY);
    void applyStoredLook(db).then(() => setOpened((o) => o ?? { who: GUEST, db, phase: 'ready' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guestDb]);

  /** "Try a position": the guest and their database exist from this tap; the practice positions are fetched behind the tour. */
  const tryIt = () => {
    setRole('member');
    const db = openDb(guestDbName(startGuest(store)));
    void installPack(db).catch(() => {});
    if (store.getItem(TOUR_KEY) === '1') setOpened({ who: GUEST, db, phase: 'ready' });
    else setTouring(db);
  };
  const endTour = () => {
    if (!touring) return;
    done(TOUR_KEY);
    setOpened({ who: GUEST, db: touring, phase: 'ready' });
    setTouring(null);
  };

  if (opened) {
    // Being replaced by a reload: nothing more of the old person is drawn.
    if (access.kind === 'blocked') return <Splash />;
    if (opened.phase === 'restoring') return <Restoring />;
    const account: AccountInfo = access.kind === 'allowed' && access.uid === opened.who
      ? { uid: access.uid, email: access.email, name: access.name, admin: access.admin, guest: false, service }
      : { uid: GUEST, email: '', name: '', admin: false, guest: true, service };
    if (opened.who !== GUEST && account.guest) return <Splash />;
    return (
      <AccountContext.Provider value={account}>
        <DbContext.Provider value={opened.db}>
          {!account.guest && <CopySync db={opened.db} account={account} />}
          <Usage db={opened.db} account={account} />
          {children}
        </DbContext.Provider>
      </AccountContext.Provider>
    );
  }
  if (access.kind === 'blocked') return <Blocked service={service} uid={access.uid} email={access.email} />;
  if (access.kind === 'error') return <AccessError service={service} message={access.message} />;
  if (touring) return <Tour db={touring} onDone={endTour} />;
  // Opening (an account or a guest), or a sign-in on its way back from Google.
  if (access.kind === 'allowed' || guestDb || (access.kind === 'checking' && service.pending())) return <Splash />;
  if (about) {
    return (
      <div className="page onboard about-onboard">
        <button className="back" data-testid="about-back" onClick={() => setAbout(false)}>Back</button>
        <WhatIsSaved />
      </div>
    );
  }
  return <Welcome service={service} error={access.kind === 'signed-out' ? access.error : undefined} onTry={tryIt} onAbout={() => setAbout(true)} />;
}
