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
import { tryFromHash } from '../share/tryLink';
import { WhatIsSaved } from '../ui/About';
import { FindTheMove } from '../ui/FindTheMove';
import { applyLook, isLookId, LOOK_SETTING } from '../ui/looks';
import { AccountContext, type AccountInfo } from './context';
import { hasNoPractice, pullCopy } from './copy';
import { accountToGuest, AFTER_SIGN_IN_KEY, currentGuestDb, dbNameFor, deviceStorage, GUEST_KEY, guestDbName, inferUsername, probeStorage, startGuest, takeGuest, TOUR_KEY } from './device';
import { AccessError, AppMark, Blocked, LinkChessCom, Restoring, Splash } from './Onboarding';
import { setRole } from './role';
import { getAccountService } from './service';
import { Tour, Welcome } from './Tour';
import type { Access, AccountService } from './types';
import { setTourStep } from './usage';
import { useCopySync } from './useCopySync';
import { useUsage } from './useUsage';

export function AccountGate({ children }: { children: ReactNode }) {
  const [service, setService] = useState<AccountService | null | undefined>(undefined);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    // The account code is a file of its own: on a poor connection it can fail to arrive.
    getAccountService().then(setService, (e: Error) => setFailed(e.message || 'The app could not be loaded.'));
  }, []);
  if (failed) return <OpenError message={failed} />;
  if (service === undefined) return <Splash />;
  if (service === null) return <LocalMode>{children}</LocalMode>;
  return <Accounts service={service}>{children}</Accounts>;
}

/** Opening failed (the app's code or the device's database could not be reached): said, with a way to try again. Never an endless blank page. */
function OpenError({ message }: { message: string }) {
  return (
    <div className="page onboard" data-testid="open-error">
      <h1>Chess Trainer could not open</h1>
      <p className="lede">Check the connection and try again. If it keeps happening, this browser may be blocking the storage the app needs.</p>
      <p className="note is-error">{message}</p>
      <div className="actions stack"><button className="primary big" onClick={() => window.location.reload()}>Try again</button></div>
    </div>
  );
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
  // What the service already knows (the answer kept on this device) is known from the first
  // render: an account's device must never be opened as the guest it was a moment ago.
  const [access, setAccess] = useState<Access>(() => service.now());
  const [opened, setOpened] = useState<Opened | null>(null);
  /** The guest's database while the tour runs in front of it. */
  const [touring, setTouring] = useState<TrainerDB | null>(null);
  // A "Find the move" link opened on a new device (ADR-090): its position comes before the welcome,
  // and the tour then starts at its question.
  const [shared, setShared] = useState(() => tryFromHash(window.location.hash));
  const [fromQuestion, setFromQuestion] = useState(false);
  /** "What is saved", read from the welcome screen before anything else. */
  const [about, setAbout] = useState(() => window.location.hash.startsWith('#/about'));
  /**
   * Someone signed in from the tour (ADR-068): Chess.com, the tour's last question, is asked
   * once the account is open, unless the account already has a name linked. The mark is read
   * when the account opens, not when the page loads: with a popup the page never reloads.
   */
  const [linked, setLinked] = useState<boolean | null>(null);
  const [, askedAt] = useState(0);
  const marked = () => {
    try {
      return store.getItem(AFTER_SIGN_IN_KEY) === 'chesscom';
    } catch {
      return false;
    }
  };
  const asked = () => {
    try {
      store.removeItem(AFTER_SIGN_IN_KEY);
    } catch {
      // Storage refused: nothing was kept either.
    }
    askedAt((n) => n + 1);
  };
  /** Opening the account's or the guest's database failed. */
  const [openError, setOpenError] = useState<string | null>(null);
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
    // A blocked address is shown its screen over whatever is open; nothing is started again for it.
    if (access.kind === 'checking' || access.kind === 'error' || access.kind === 'blocked') return;
    const deleted = access.kind === 'signed-out' ? access.deletedUid : undefined;
    if (!opened) {
      // An account found deleted before anything was opened: its practice here goes on as a guest's.
      if (deleted) void accountToGuest(deleted, store).catch(() => {}).then(() => again((n) => n + 1));
      return;
    }
    const now = access.kind === 'allowed' ? access.uid : GUEST;
    if (now === opened.who && !deleted) return;
    void (async () => {
      if (deleted) await accountToGuest(deleted, store).catch(() => {});
      window.location.reload();
    })();
  }, [access, opened, store]);

  const openedAccount = opened && opened.who !== GUEST && opened.phase === 'ready' ? opened : null;
  const askChesscom = !!openedAccount && marked();
  useEffect(() => {
    if (!openedAccount || !askChesscom) return;
    let live = true;
    void getMeta<string>(openedAccount.db, 'chesscom.username').catch(() => undefined).then((name) => {
      if (!live) return;
      if (name) asked();
      else setLinked(false);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openedAccount, askChesscom]);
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
      // A guest's practice on this device becomes the account's. If that cannot be done now
      // (no room, a database held by another tab) the account opens on its own database and
      // the guest's is left where it is, to be taken over at the next open.
      const name = await takeGuest(a.uid, a.admin, store).then((t) => t.name, () => dbNameFor(a.uid, a.admin, store));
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
    })().catch((e: Error) => setOpenError(e.message || 'The database on this device could not be opened.'));
    // Opens once per account; later answers for the same account only refresh the name.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowedUid]);

  // A guest: opened at once, whatever the network does. Not while a sign-in is on its way back from Google.
  const guestDb = (access.kind === 'signed-out' || access.kind === 'checking') && !service.pending() ? currentGuestDb(store) : null;
  useEffect(() => {
    if (!guestDb || opened || touring) return;
    let live = true;
    setRole('member');
    const db = openDb(guestDb);
    done(TOUR_KEY);
    void applyStoredLook(db).then(() => live && setOpened((o) => o ?? { who: GUEST, db, phase: 'ready' }));
    // Somebody turned out to be signed in before the guest was opened: the guest is not.
    return () => {
      live = false;
    };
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

  if (openError) return <OpenError message={openError} />;
  // A blocked address: its one screen, over whatever was open. "Go on without an account" signs out.
  if (access.kind === 'blocked') return <Blocked service={service} uid={access.uid} email={access.email} />;
  if (opened) {
    if (opened.phase === 'restoring') return <Restoring />;
    // Someone else's session turned up on this device and could not be checked: said, not hidden behind a blank page.
    if (access.kind === 'error' && opened.who !== GUEST) return <AccessError service={service} message={access.message} />;
    const account: AccountInfo = access.kind === 'allowed' && access.uid === opened.who
      ? { uid: access.uid, email: access.email, name: access.name, admin: access.admin, guest: false, service }
      : { uid: GUEST, email: '', name: '', admin: false, guest: true, service };
    if (opened.who !== GUEST && account.guest) return <Splash />;
    return (
      <AccountContext.Provider value={account}>
        <DbContext.Provider value={opened.db}>
          {!account.guest && <CopySync db={opened.db} account={account} />}
          <Usage db={opened.db} account={account} />
          {!account.guest && askChesscom && linked === null ? <Splash />
            : !account.guest && askChesscom ? (
              <div className="page onboard tour" data-testid="after-sign-in">
                <div className="tour-body">
                  <LinkChessCom db={opened.db} service={service} uid={account.uid} onDone={asked} skipLabel="I don’t play on Chess.com" heading="Play on Chess.com?" lede="Positions from your games are added to practice." />
                </div>
              </div>
            ) : children}
        </DbContext.Provider>
      </AccountContext.Provider>
    );
  }
  if (access.kind === 'error') return <AccessError service={service} message={access.message} />;
  // The tour is counted too: how far someone got who left in the middle of it is the point of counting it.
  if (touring) return <><Usage db={touring} account={{ uid: GUEST, email: '', name: '', admin: false, guest: true, service }} /><Tour db={touring} service={service} onDone={endTour} fromQuestion={fromQuestion} /></>;
  // Opening (an account or a guest), or a sign-in on its way back from Google.
  if (access.kind === 'allowed' || guestDb || service.pending()) return <Splash />;
  if (about) {
    return (
      <div className="page onboard about-onboard">
        <button className="back" data-testid="about-back" onClick={() => {
          // Opened by its own address: going back leaves that address too.
          if (window.location.hash.startsWith('#/about')) window.location.hash = '';
          setAbout(false);
        }}>Back</button>
        <WhatIsSaved />
      </div>
    );
  }
  if (shared) {
    const next = () => {
      // The link's address is left behind, so the app does not open on it again after the tour.
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      setShared(null);
      // A browser that keeps nothing gets the welcome, which says so.
      void probeStorage().then((kept) => {
        if (kept === 'none') return;
        setFromQuestion(true);
        tryIt();
      });
    };
    return <SharedArrival key={shared.id} puzzle={shared} onNext={next} />;
  }
  return <Welcome service={service} error={access.kind === 'signed-out' ? access.error : undefined} onTry={tryIt} onAbout={() => setAbout(true)} />;
}

function SharedArrival({ puzzle, onNext }: { puzzle: Parameters<typeof FindTheMove>[0]['puzzle']; onNext: () => void }) {
  useEffect(() => setTourStep(1), []);
  return (
    <div className="page onboard tour shared-arrival" data-testid="shared-arrival">
      <p className="welcome-name"><AppMark />Chess Trainer</p>
      <div className="tour-body">
        <FindTheMove puzzle={puzzle} nextLabel="Continue" onNext={onNext} />
      </div>
    </div>
  );
}
