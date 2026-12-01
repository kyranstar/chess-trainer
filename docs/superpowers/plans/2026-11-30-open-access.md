# Open Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Anyone can open the trainer, solve a position within two taps with no account, sign in later without losing anything, and pass the app on; the owner gets daily counts and a dashboard.

**Architecture:** A guest is a local database created at the first tap; Google sign-in adopts or merges it (`src/account/device.ts`). The account service loses invites and gains blocking, a background anonymous id for counts, usage rows and account deletion, in both implementations (Firebase, stand-in). Counts are derived on the device (`src/account/usage.ts`), summed by pure functions (`src/account/dashboard.ts`) and drawn on the admin page.

**Tech Stack:** React 19, TypeScript 7, Dexie 4, Firebase 13 (Auth, Firestore Lite), Vite 8, vitest 5, Playwright 1.65. Node 22.23.1 (`nvm use`).

**Spec:** `docs/superpowers/specs/2026-11-30-open-access-design.md`

## Global Constraints

- Local mode (no Firebase config, no `ct.fake`) behaves exactly as before: no tour, no accounts, no counts. Every existing test that runs in local mode passes unchanged unless a task below names its wording change.
- The owner's device: a kept `ct.access` of kind `allowed` and `ct.legacyOwner` open the app as today, with no tour, no look question, no sign-in.
- Nothing waits on Firebase before a person can practise; everything except sign-in and counting works offline.
- A count record holds only the fields in the spec's table. Never a position, move, game, Chess.com name or address.
- No address or name in the source or bundle. No teaching text written by the builder: the tour names its task ("Checkmate in one") and nothing more.
- Every screen added fits 390 by 664 without sideways scroll, in the three looks, light and dark; motion is off under reduced motion.
- Every share shown on the dashboard is shown with its count.
- Tests run with no cloud: the stand-in service and the Firestore emulator.
- Commit after each task; commit messages end with the session's attribution lines.

## Review Focus

1. **Storage refused** (private window, blocked site data: `localStorage` throws, or IndexedDB cannot open) on a new device: the welcome screen still appears, and where practice cannot be kept the app says so in a sentence, never a blank page. Test in Task 4.
2. **Two tabs:** a guest signs in in one tab while another tab still runs on the guest database: the second tab reloads on the change and never writes to a database that was merged away. Test in Task 4.
3. **Sign-in abandoned** (popup closed, redirect cancelled, or refused): the person is still a guest with every answer. Test in Task 4.
4. **A device whose clock or time zone is wrong or changes** (a traveller, a clock a year off): a count the server refuses is dropped without a message and without a retry loop; no negative or doubled day. Test in Task 5.
5. **First open with no connection after the shell is stored** (the installed iPhone app opened underground): the tour and the tour's position work, no count is attempted, and Today says the practice positions need a connection once. Test in Task 4.

---

### Task 1: Server rules

**Files:**
- Modify: `firebase/firestore.rules`, `firebase/rules.test.ts`

**Interfaces:**
- Produces: collections `blocked/{email}` (`{ email, at }`), `usage/{uid_dayNum_device}` (fields of `UsageDay`, Task 2); `users/**` open to any verified, unblocked Google address; copy writable only while `users/{uid}` exists; chunk ids `0`–`15`.

- [ ] **Step 1: Replace the invite tests with the new roles.** In `firebase/rules.test.ts` seed `blocked/eve@example.com` instead of `invites`, add `anon = () => env.authenticatedContext('u-anon', { firebase: { sign_in_provider: 'anonymous' } }).firestore()`, and write these tests (each `assertSucceeds` / `assertFails`):
  - `anyone with a verified Google address creates and reads their own profile and copy`
  - `a blocked address can do nothing under users, and reads its own blocked entry`
  - `only the admin lists, writes and deletes blocked entries; the admin cannot be read by others`
  - `a copy chunk numbered 16 is refused; 0 and 15 are accepted`
  - `a copy cannot be written once the profile is deleted`
  - `a person deletes their own profile, copy and usage rows; another person cannot`
  - `an anonymous id writes its own usage row and nothing else`
  - `a usage row is refused: for another uid; with an id that does not match uid, dayNum and device; nine days old; two days ahead; with an extra field; with answers 100001; with platform "x"`
  - `only the admin lists usage; a person reads rows whose uid is theirs`
  - keep `only the address itself reads its admin entry, and no client writes one`, `a profile cannot claim another address`, `an unverified address is refused`, `the admin lists profiles and reads when a copy was saved, but never its content`.
- [ ] **Step 2: Run** `npm run test:rules`. Expected: the new tests fail.
- [ ] **Step 3: Rewrite the rules.** `member()` = `verified() && !exists(blocked/me)`; `isAdmin()` unchanged; remove `invites`. Usage validation: `request.resource.data.keys().hasOnly([...])`, `uid == request.auth.uid`, `id == uid + '_' + string(dayNum) + '_' + device`, `device.matches('^[0-9a-f]{8}$')`, `dayNum` within `[today-8, today+1]` where `today = int(request.time.toMillis() / 86400000)`, counters `is int` in `0..100000` (`minutes` `0..1440`, `tour` `0..4`), `platform in ['ios','android','mac','other']`, `v.size() <= 40`, `day.matches('^\\d{4}-\\d{2}-\\d{2}$')`.
- [ ] **Step 4: Run** `npm run test:rules`. Expected: all pass.
- [ ] **Step 5: Commit** `Rules: open to any Google account, blocking, daily counts, self-deletion`.

### Task 2: The account service

**Files:**
- Modify: `src/account/types.ts`, `src/account/fake.ts`, `src/account/firebase.ts`, `firebase/service.test.ts`, `src/account/firebase.test.ts`
- Test: `src/account/fake.test.ts` (new)

**Interfaces:**
- Produces, in `types.ts`:

```ts
export type Access =
  | { kind: 'checking' }
  /** `deletedUid`: this device was signed in to an account that has since been deleted. */
  | { kind: 'signed-out'; error?: string; deletedUid?: string }
  | { kind: 'blocked'; uid: string; email: string }
  | { kind: 'error'; message: string }
  | { kind: 'allowed'; uid: string; email: string; name: string; admin: boolean; onboarded: boolean };

export type UsagePlatform = 'ios' | 'android' | 'mac' | 'other';
export interface UsageDay {
  uid: string; dayNum: number; day: string; device: string; since: number; guest: boolean; was?: string;
  answers: number; lessonSteps: number; started: number; finished: number; minutes: number; tour?: number;
  installed: boolean; platform: UsagePlatform; chesscom: boolean; v: string;
}
export const usageId = (r: Pick<UsageDay, 'uid' | 'dayNum' | 'device'>): string => `${r.uid}_${r.dayNum}_${r.device}`;

// AccountService: remove listInvites, invite, removeInvite. Add:
/** The id counts are written under: the account's, else an anonymous one got in the background. Null when there is none (offline, refused). Never throws. */
countId(): Promise<string | null>;
writeUsage(rows: UsageDay[]): Promise<void>;
listUsage(fromDayNum: number): Promise<UsageDay[]>;   // admin
listBlocked(): Promise<string[]>;                     // admin
block(email: string): Promise<void>;                  // admin
unblock(email: string): Promise<void>;                // admin
/** Deletes the signed-in person's counts, copy, profile and sign-in entry. 'reauth': Google wants a fresh sign-in first; call again after signIn(). */
deleteAccount(): Promise<'done' | 'reauth'>;
```

- `Invite` is removed; `Profile` is unchanged. `FakeState` gains `blocked: string[]`, `usage: Record<string, UsageDay>`, `reauth?: boolean` (tests: the next `deleteAccount` answers `'reauth'` once) and loses `invites`.

- [ ] **Step 1: Write `src/account/fake.test.ts`** (jsdom `localStorage`), tests:
  - `anyone signs in: allowed, a profile is created, the name is the address's first part`
  - `a blocked address is 'blocked'`
  - `countId is an anonymous id while signed out, stable across calls, and the account's uid once signed in`
  - `writeUsage keeps one row per id and listUsage returns rows from a day on`
  - `deleteAccount removes the profile, copy and own usage rows, signs out, and leaves another person's rows`
  - `a kept allowed answer with no profile is signed-out with deletedUid` (call `recheck()` after removing the profile from `ct.fake`)
- [ ] **Step 2: Run** `npx vitest run src/account/fake.test.ts`. Expected: fail.
- [ ] **Step 3: Implement in `fake.ts`.** Anonymous id: `anon-` + 8 hex, kept in `ct.fake.anon`.
- [ ] **Step 4: Implement in `firebase.ts`.**
  - `ask()`: no invite read; `blocked/{email}` read instead; profile missing and `cached(uid)` is `allowed` → `signOut(auth)` and emit `{ kind: 'signed-out', deletedUid: uid }`; profile missing otherwise → create it.
  - `onAuthStateChanged`: an anonymous user is `signed-out` (not checked). Before a Google sign-in, keep the anonymous uid in `localStorage['ct.anon']`.
  - `countId`: `auth.currentUser?.uid`, else `signInAnonymously(auth)` once per page (shared promise), `null` on any failure or when `navigator.onLine === false`.
  - `writeUsage`: `setDoc(doc(fs, 'usage', usageId(r)), r)` each. `listUsage`: `query(collection(fs, 'usage'), where('dayNum', '>=', from))`.
  - `copyStore.write`: unchanged; the rules refuse it when the profile is gone, which `useCopySync` already records as an error.
  - `deleteAccount`: own usage rows (`where('uid','==',uid)`), chunks and manifest, profile, then `deleteUser`; `auth/requires-recent-login` → `'reauth'` with `localStorage['ct.deleting'] = uid`; on the next sign-in of that uid `check()` deletes the user at once and emits `signed-out` with `deletedUid`.
- [ ] **Step 5: Extend `firebase/service.test.ts`** (emulators) with: `an anonymous id writes a count and the admin lists it`, `block then the person is 'blocked'`, `deleteAccount leaves nothing under users or usage for that uid`. Run `npm run test:rules`. Expected: pass.
- [ ] **Step 6: Run** `npx vitest run src/account` and `npm run typecheck` (callers of the removed methods fail to compile until Tasks 4 and 6; fix `AdminPage.tsx` minimally here by deleting the invite form so the tree compiles). Commit `Account service: blocking, a background id for counts, usage rows, account deletion; invites removed`.

### Task 3: Which database: guests, adoption, merge

**Files:**
- Modify: `src/account/device.ts`, `src/account/device.test.ts`

**Interfaces:**
- Consumes: `openDb`, `deleteDb`, `getMeta`, `setMeta` (`src/db/db.ts`); `exportBackup`, `serializeBackup`, `importBackup` (`src/db/backup.ts`); `hasNoPractice` (`src/account/copy.ts`); `stampKey`, `isPortableSetting` (`src/db/stamps.ts`).
- Produces:

```ts
export const GUEST_KEY = 'ct.guest';
export const TOUR_KEY = 'ct.tour';                       // '1' once the tour was finished or left
export const dbKey = (uid: string): string => `ct.db.${uid}`;
export const guestDbName = (id: string): string => `chess-trainer:guest-${id}`;
export function guestId(storage?: Storage2): string | null;
export function startGuest(storage?: Storage2): string;  // the device's guest id, created if there is none
export async function dbNameFor(uid: string, admin: boolean, storage?: Storage2): Promise<string>; // legacy owner, then dbKey(uid), then accountDbName(uid)
/** Sign-in on a device that has a guest: the guest's database becomes the account's, or is merged into the one the account has here. The account's settings win. */
export async function takeGuest(uid: string, admin: boolean, storage?: Storage2): Promise<{ name: string; how: 'none' | 'adopted' | 'merged' }>;
/** Every portable setting's change time becomes 0, so anything the account has wins and these only fill gaps. */
export async function demoteSettings(db: TrainerDB): Promise<void>;
/** The account was deleted: its database on this device becomes the device's guest database. */
export async function accountToGuest(uid: string, storage?: Storage2): Promise<void>;
/** Deletes the database and every `ct.*` key of this device except `ct.fake*`. */
export async function eraseDevice(dbName: string, storage?: Storage2): Promise<void>;
```

`Storage2` gains `removeItem`.

- [ ] **Step 1: Add tests to `device.test.ts`** (fake-indexeddb, a `Map`-backed storage):
  - `no guest: takeGuest is 'none' and names the account's database`
  - `a guest with answers and no account database here: adopted; the name is the guest's; ct.guest is cleared; a second call is 'none' with the same name`
  - `a guest and an account database with practice: merged; every guest attempt is in the account's database; the guest database is gone`
  - `the account's Chess.com name wins over the guest's in both branches` (adopted: `importBackup` of an account backup carrying `chesscom.username = 'acct'` stamped at 1 leaves `'acct'`; merged: the account database keeps `'acct'`)
  - `a guest's Chess.com name fills an account that has none`
  - `the admin's adopted old database is still named first, and a guest there is merged into it`
  - `accountToGuest: the database keeps its rows and startGuest then names it`
  - `eraseDevice removes the database, ct.guest, ct.tour and ct.access`
- [ ] **Step 2: Run** `npx vitest run src/account/device.test.ts`. Expected: fail.
- [ ] **Step 3: Implement.** `demoteSettings` rewrites each `stamp:<key>` to `ts: 0` and adds a `ts: 0` stamp for a portable setting that has a value and no stamp. `takeGuest`: demote the guest's settings first; target = `dbNameFor(uid, admin)`; target exists and `!hasNoPractice` → `importBackup(target, serializeBackup(await exportBackup(guest)))`, close and `deleteDb` the guest; otherwise `storage.setItem(dbKey(uid), guestDbName(id))`. Remove `GUEST_KEY` in both. `accountToGuest`: a new guest id whose `dbKey`-style mapping is not needed: write `ct.guest = <id>` and `ct.guestDb = <the account's database name>`; `guestDbName` is used only when `ct.guestDb` is absent (export `currentGuestDb(storage): string | null` for the gate).
- [ ] **Step 4: Run** the file. Expected: pass. Commit `Guests: a database from the first tap, adopted or merged at sign-in, the account's settings win`.

### Task 4: The way in: gate, tour, guests in the app, asking to sign in

**Files:**
- Create: `src/account/Tour.tsx`, `src/account/KeepProgress.tsx`, `src/account/tourPosition.ts`, `src/account/tourPosition.test.ts`
- Modify: `src/account/Gate.tsx`, `src/account/Onboarding.tsx` (remove `InstallFirst`, `Welcome`, `NotInvited`, `FirstOpen`, `LookStep` from the way in; keep `InstallSteps`, `LinkChessCom`, `Splash`, `Restoring`, `AccessError`; add `Blocked`), `src/account/context.ts`, `src/account/AccountPage.tsx`, `src/ui/Today.tsx`, `src/account/install.ts` (drop `installFirst`, `BROWSER_OK_KEY`), `src/styles.css`, `e2e/accounts.spec.ts`, `e2e/helpers.ts`

**Interfaces:**
- Consumes: Task 2 `Access`, Task 3 `guestId`, `startGuest`, `currentGuestDb`, `takeGuest`, `accountToGuest`, `TOUR_KEY`.
- Produces:

```ts
// context.ts
export interface AccountInfo { uid: string; email: string; name: string; admin: boolean; guest: boolean; service: AccountService }
// tourPosition.ts: Lichess puzzle uDzqM (CC0), the position after the opponent's move
export const TOUR_POSITION = { id: 'uDzqM', fen: '6k1/p1q3pp/1p6/2p5/3p2PP/3P4/PPP1Q1K1/8 w - - 3 38', answer: 'e2e8' } as const;
// Tour.tsx
export function Tour(p: { db: TrainerDB; service: AccountService; onDone: () => void }): JSX.Element;   // screens 2–4
export function Welcome(p: { service: AccountService; error?: string; onTry: () => void; onAbout: () => void }): JSX.Element; // screen 1, also shown after sign-out
// KeepProgress.tsx
export function KeepProgress(p: { where: 'summary' | 'today' | 'account' }): JSX.Element | null;  // guests only
export function InstallCard(p: { where: 'today' | 'account' }): JSX.Element | null;              // not installed only
```

- `LinkChessCom`'s `service` and `uid` become optional (a guest has no profile to write).
- Gate states, in order: service null → local mode; `allowed` → `takeGuest`, open, pull the copy behind the app unless the database has no practice (then `Restoring`, as today); `blocked` → `Blocked` (download, "Use another account"); `signed-out` with `deletedUid` → `accountToGuest`; a guest on the device → open as guest (`AccountInfo.guest = true`, `uid = 'guest-<id>'`, role `member`); no guest, `ct.tour` set → `Welcome`; else `Welcome` then `Tour`. "Try a position" calls `startGuest`, opens the database and starts `installPack(db)`.
- A kept `allowed` answer opens at once, before Firebase answers, as today. `checking` with a guest on the device opens the guest at once.
- Test ids: `welcome`, `tour-try`, `tour-have-account`, `tour-about`, `tour-skip`, `tour-step` (`data-step="2|3|4"`), `tour-board`, `tour-solved`, `tour-show`, `tour-continue`, `keep-progress`, `keep-sign-in`, `keep-later`, `install-card`, `blocked`.

- [ ] **Step 1: `tourPosition.test.ts`:** `the tour's position is in the pack with that id and its move is the only mate` (read `public/packs/lichess-core.json`, play the setup move, compare FEN; every legal move but `e2e8` is not mate). Run, fail, add `tourPosition.ts`, pass.
- [ ] **Step 2: Rewrite `e2e/accounts.spec.ts`** for the stand-in service. `fakeAccounts(page, as, { state?, guest?: boolean, tourDone?: boolean })`. Tests:
  - `a new device: a movable board in two taps, the mate, a day, Chess.com skipped, Today offers 10 minutes` (asserts no `sign-in` anywhere on the way)
  - `skip on each tour screen reaches Today`
  - `a wrong move is taken back, and after two the answer can be shown`
  - `a guest practises, signs in, and every answer is still there` (fail one puzzle as a guest, sign in from Account, reload, `db.attempts` count unchanged, greeting has the name)
  - `signing in to an account that has a copy merges both` (second browser context, as today's "a second device" test)
  - `sign-in abandoned: still a guest with every answer` (the fake's `signIn` rejects when `ct.fake.as` is empty)
  - `two tabs: the other tab reloads when the guest signs in`
  - `storage refused: the welcome screen still appears and says practice cannot be kept` (`addInitScript` making `localStorage.setItem` throw)
  - `first open offline after the shell is stored: the tour's position works` (Chromium only, `context.setOffline(true)` after a first load)
  - `I have an account: straight to Today with the account's progress`
  - `signing out shows the welcome screen, not the tour`
  - `a blocked account sees only the blocked screen and can download its progress`
  - `opens offline once allowed` (kept)
  - `a member sees none of the owner things`, `the admin keeps the owner things`, `the admin flags any screen`, `unlinking Chess.com`, `the look can be changed on the Account page` (kept, without invites)
  - `the sign-in line on Today appears after ten answers and stays away for a week after Not now` (seed attempts)
  - `the summary of a first finished session asks to keep progress`
- [ ] **Step 3: Run** `npm run build && npx playwright test e2e/accounts.spec.ts`. Expected: fail.
- [ ] **Step 4: Implement `Tour.tsx` and `Welcome`.** Board: `src/ui/Board.tsx` with `chessops` for legality; right move → green ring and "Checkmate."; wrong → shake, taken back after 600 ms; after two, `tour-show`. Copy, exactly:
  - Welcome: h1 "Chess Trainer"; "Ten minutes a day. A short lesson, positions to solve, and a check on what stuck."; button "Try a position"; link "I have an account"; small "Free. No account needed." and link "What is saved".
  - Screen 2: "White to move. Checkmate in one." → after: "Checkmate." and "Continue".
  - Screen 3: h1 "Ten minutes a day"; "Learn" / "A short lesson from a classic book"; "Practise" / "Positions to solve, harder as you get them right"; "Check" / "A few new ones, to see what stuck"; "What you miss comes back until it sticks."; "Continue".
  - Screen 4: `LinkChessCom` with heading "Play on Chess.com?", lede "Practice is built from your own games.", skip "I don’t play on Chess.com".
  - The tour's step is written to the day's tally (Task 5's `setTourStep`; until Task 5 a no-op import).
- [ ] **Step 5: Implement the gate and the guest's app.** `Gate.tsx` as in Interfaces; a `storage` listener reloads when `ct.guest` or `ct.access` changes in another tab. Today: greeting without a name for a guest (`greeting(date, '')` returns "Good evening"; extend `greeting.ts` and its test), a person glyph in the corner. `AccountPage` for a guest: heading "Not signed in", `KeepProgress where="account"`, Chess.com, Look, `InstallCard`; no sign-out. `KeepProgress` copy: summary and account "Keep your progress. It is on this device only." with "Continue with Google"; today "Your progress is on this device only." with "Sign in to keep it" and "Not now" (`ct.keepLater`, seven days). `InstallCard` on iPhone, iPad and Mac Safari: "On an iPhone the Home Screen app keeps its own data. Sign in there with the same Google account and your progress follows." above `InstallSteps`; for a guest: "Sign in first, or the Home Screen app starts from nothing."
- [ ] **Step 6: Run** `npm run check`. Expected: exit 0 (other specs that assumed the old first open are updated here: `e2e/looks.spec.ts`, `e2e/looks-first-paint.spec.ts`).
- [ ] **Step 7: Commit** `The way in: a four-screen tour, guests, sign-in asked after practice (try first)`.

### Task 5: Daily counts

**Files:**
- Create: `src/account/usage.ts`, `src/account/usage.test.ts`, `src/account/useUsage.ts`
- Modify: `src/account/Gate.tsx` (mount `useUsage`), `src/ui/Today.tsx` (tally a session started and finished), `src/account/Tour.tsx`

**Interfaces:**
- Consumes: Task 2 `UsageDay`, `countId`, `writeUsage`.
- Produces:

```ts
export function dayNumOf(ts: number, tzOffsetMin?: number): number;   // whole local days since 1970
export function dayText(dayNum: number): string;                      // 'YYYY-MM-DD'
export interface Tally { started: number; finished: number; minutes: number; tour?: number }
export function readTally(dayNum: number, storage?: Storage): Tally;  // key `ct.tally.<dayNum>`; tallies older than 8 days are dropped on write
export function bumpTally(field: 'started' | 'finished' | 'minutes', now?: number, storage?: Storage): void;
export function setTourStep(step: number, now?: number, storage?: Storage): void;   // keeps the largest
export interface UsageContext { uid: string; guest: boolean; was?: string; now: number; installed: boolean; platform: UsagePlatform; v: string }
/** Today's row always, and each of the seven days before it that has anything in it. */
export async function usageDays(db: TrainerDB, ctx: UsageContext, storage?: Storage): Promise<UsageDay[]>;
/** Sends the rows that changed since they were last sent (`ct.sent.<id>` holds a hash). Never throws; a refused row is marked sent. */
export async function sendUsage(db: TrainerDB, service: AccountService, ctx: Omit<UsageContext, 'uid'>, storage?: Storage): Promise<number>;
export function useUsage(db: TrainerDB, account: AccountInfo): void;  // on open, every 5 minutes while visible if changed, on hide; a minute ticker
```

- [ ] **Step 1: `usage.test.ts`** (fake-indexeddb), tests:
  - `answers and lesson steps are counted from this database's own device id, by local day` (attempts with another `deviceId` are not counted; an answer at 23:59 and one at 00:01 fall on two days)
  - `today's row exists with nothing answered; an empty day before it does not`
  - `sessions, minutes and the tour step come from the tally`
  - `since is the first day this device was seen and never moves later`
  - `was is carried on an account's rows only`
  - `the row holds exactly the spec's fields` (`Object.keys` sorted equals the list)
  - `sendUsage sends a changed row once, and nothing when nothing changed`
  - `a refused row is not retried until it changes` (service rejects)
  - `no id, no send` (`countId` → null)
  - `a time zone change gives no negative or doubled day` (two contexts an hour apart with offsets +60 and −480)
- [ ] **Step 2: Run** `npx vitest run src/account/usage.test.ts`. Expected: fail.
- [ ] **Step 3: Implement.** `device` = first 8 characters of `getDeviceId(db)` with dashes removed. `since`: `localStorage['ct.since']`. Wire `bumpTally('started')` in Today's `start('study'|'play')`, `'finished'` where a session's status becomes done, `setTourStep` in the tour.
- [ ] **Step 4: Run** the file and `npm run typecheck`. Expected: pass. Commit `Daily counts: one row per person, device and day, derived on the device`.

### Task 6: The admin page

**Files:**
- Create: `src/account/dashboard.ts`, `src/account/dashboard.test.ts`, `src/account/adminCharts.tsx`
- Modify: `src/account/AdminPage.tsx`, `src/account/AccountPage.tsx` (the link reads "Admin"), `src/styles.css`, `e2e/accounts.spec.ts`

**Interfaces:**
- Consumes: `UsageDay`, `Profile`, `listUsage`, `listProfiles`, `listBlocked`, `block`, `unblock`, `copyInfo`, `deleteCopyOf`.
- Produces:

```ts
export interface PersonDay { person: string; dayNum: number; guest: boolean; answers: number; lessonSteps: number; started: number; finished: number; minutes: number; tour?: number; installed: boolean; platform: UsagePlatform; chesscom: boolean; v: string }
export interface People { days: PersonDay[]; first: Map<string, number>; personOf: Map<string, string>; signedIn: Set<string> }
/** A person is an account with every anonymous id its rows name in `was`. Rows sharing person, day and device give the larger of each number; devices are then added. */
export function people(rows: UsageDay[]): People;
export function glance(p: People, today: number): { today: number; d7: number; prev7: number; d30: number; prev30: number; newThisWeek: number };
export function perDay(p: People, today: number, span: 30 | 90): { dayNum: number; fresh: number; back: number; answers: number }[];
export function firstVisit(p: People, today: number): { opened: number; toured: number; answered: number; finished: number; signedIn: number; cameBack: number };
export function cohorts(p: People, today: number): { weekStart: number; n: number; back: (number | null)[] }[];   // 8 weeks, back[0..3] = seen 1..4 weeks later, null where that week has not ended
export function splits(p: People, today: number): { installed: [number, number]; platform: Record<UsagePlatform, number>; chesscom: [number, number]; versions: [string, number][] };
export function accountRows(profiles: Profile[], p: People, blocked: string[]): { uid: string; name: string; email: string; firstSeen: number; lastSeen: number; daysActive: number; answers: number; chesscom: boolean; blocked: boolean; admin: boolean }[];
```

- [ ] **Step 1: `dashboard.test.ts`** from one fixture of rows over six weeks, tests:
  - `a guest who signed in is one person, first seen on the guest's first day`
  - `two rows for the same person, day and device give the larger number; two devices add`
  - `glance counts people, not rows, and compares with the period before`
  - `perDay splits new from returning and has a zero row for a day with nobody`
  - `firstVisit counts each step for people first seen in the last 30 days only`
  - `cohorts: counts in each cell, null for a week that has not ended`
  - `splits read each person's latest day`
  - `accountRows: days active, positions and the blocked mark`
  - `no rows: every function returns zeros and empty lists`
- [ ] **Step 2: Run** `npx vitest run src/account/dashboard.test.ts`. Expected: fail. Implement. Pass.
- [ ] **Step 3: Load the `dataviz` skill, then build `adminCharts.tsx` and the page.** Sections in the spec's order, test ids `admin`, `admin-glance`, `admin-per-day`, `admin-practice`, `admin-first-visit`, `admin-cohorts`, `admin-splits`, `admin-accounts`, `account-row`, `account-block`, `account-unblock`, `delete-copy`, `admin-refresh`, `admin-span-30`, `admin-span-90`. Charts are plain SVG with the classes of `src/ui/charts.tsx`; a tapped bar reads out its day and counts; each share is written with its count ("12 of 40, 30%"); a cohort row with fewer than five people carries "too few to read". Foot: "Counted per person per day: opened, positions answered, minutes, sessions, installed or browser, app version. Never positions, moves or games." with a link to What is saved.
- [ ] **Step 4: Browser tests** in `e2e/accounts.spec.ts`: `the admin page shows people, a first visit and coming back from seeded counts` (seed `usage` in `ct.fake`; assert the glance numbers, a bar's readout, the first-visit counts, a "too few" row, no sideways scroll at 390); `the admin blocks and unblocks an account`; `a member cannot open the admin page`.
- [ ] **Step 5: Run** `npm run check`. Expected: exit 0. Commit `Admin: a dashboard of people per day, first visits, coming back and installs; block in place of invite`.

### Task 7: Sharing and the link preview

**Files:**
- Create: `src/ui/Share.tsx`, `src/ui/share.test.ts`, `public/share.png`, `scripts/share-image.mjs`
- Modify: `index.html`, `vite.config.ts`, `scripts/deploy-pages.sh`, `src/account/AccountPage.tsx`, `src/ui/Today.tsx` (summary), `src/account/AdminPage.tsx`

**Interfaces:**
- Produces:

```ts
export const SHARE_TEXT = 'Chess Trainer: ten minutes a day. A short lesson, positions to solve, and a check on what stuck.';
export function shareUrl(publicUrl: string | undefined, loc: Pick<Location, 'origin' | 'pathname'>): string;
export async function shareApp(nav: Pick<Navigator, 'share' | 'clipboard'>, url: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'>;
export function ShareButton(p: { quiet?: boolean }): JSX.Element;   // test id `share`, says "Link copied" for 2 s after a copy
```

- [ ] **Step 1: `share.test.ts`:** `the published address is shared when one is built in, else this page's without its hash`; `a share sheet is used where there is one`; `no share sheet: the link is copied`; `a dismissed share sheet is 'cancelled' and copies nothing`; `neither available: 'failed'`. Run, fail, implement, pass.
- [ ] **Step 2: The picture.** `scripts/share-image.mjs` renders a 1200 by 630 card (the mark from `public/icon.svg`, "Chess Trainer", the sentence above, a board corner) with Playwright and writes `public/share.png`. Run it; look at the result.
- [ ] **Step 3: `index.html` and the build.** Description: "Ten minutes of chess a day: a short lesson, positions to solve, and a check on what stuck. Free, works offline." Remove `noindex`. A `transformIndexHtml` step in `vite.config.ts` adds `og:title`, `og:description`, `og:type`, `og:url`, `og:image` (absolute, from `VITE_PUBLIC_URL`), `twitter:card=summary_large_image` when `VITE_PUBLIC_URL` is set; `deploy-pages.sh` sets `VITE_PUBLIC_URL="https://$OWNER.github.io/$REPO/"`. The manifest's description takes the same sentence.
- [ ] **Step 4: Place the button** (Account page for everyone; the summary as `quiet`; the admin page) and add `the share button copies the link where there is no share sheet` to `e2e/accounts.spec.ts` (grant clipboard on Chromium; skip on WebKit).
- [ ] **Step 5: Run** `DRY_RUN=1 scripts/deploy-pages.sh kyranstar` after committing, and check `data/deploy/index.html` names `https://kyranstar.github.io/chess-trainer/share.png`. Commit `Share: the phone's share sheet or a copied link, and a preview for shared links`.

### Task 8: What is saved, deleting an account, erasing a device

**Files:**
- Create: `src/ui/About.tsx`
- Modify: `src/App.tsx` (route `about`), `src/account/Tour.tsx` (shows it over the welcome screen), `src/ui/Data.tsx` (Erase this device), `src/account/AccountPage.tsx` (link), `e2e/accounts.spec.ts`, `e2e/backup.spec.ts`

**Interfaces:**
- Consumes: `deleteAccount` (Task 2), `accountToGuest`, `eraseDevice` (Task 3).
- Produces: `export function WhatIsSaved(p: { onBack?: () => void }): JSX.Element` (the text, used by the route and the tour), test ids `about`, `delete-account`, `delete-account-confirm`, `delete-reauth`, `erase-device`, `erase-device-confirm`.

- [ ] **Step 1: Browser tests:** `what is saved opens from the welcome screen and from Account`; `deleting an account: nothing of it is left on the server, the device goes on as a guest with every answer`; `Google asks for a fresh sign-in: the page says so and finishes after it` (`reauth: true` in the fake); `another device of a deleted account becomes a guest and does not bring the account back`; `erase this device: asks first, then the app starts as new`. Run, fail.
- [ ] **Step 2: Write the page.** Five paragraphs under the headings "On this device", "In your account", "What is counted", "Your Chess.com games", "Where the chess comes from", with the facts of the spec's section; the sources name Edward Lasker, *Chess and Checkers: The Way to Mastership* (1918) and J. R. Capablanca, *Chess Fundamentals* (1921), "in the public domain in the United States", the Lichess puzzle database (CC0), Stockfish (GPL-3.0), and link the source repository. The deletion block states the guest-count sentence from the spec.
- [ ] **Step 3: Implement deletion and erase**, run `npm run check`. Expected: exit 0. Commit `What is saved, in plain words; delete my account; erase this device`.

### Task 9: Nothing empty, a shorter first day, plain words

**Files:**
- Create: `src/app/firstDay.ts`, `src/app/firstDay.test.ts`
- Modify: `src/ui/Today.tsx`, `src/schedule/session.ts` (+ its test), `src/ui/Practice.tsx`, `src/ui/Progress.tsx`, `src/ui/ProgressDetail.tsx`, `src/ui/ProgressMore.tsx`, `src/ui/LessonPlayer.tsx`, and the browser tests that read the changed words

**Interfaces:**
- Produces:

```ts
export const LENGTH_KEY = 'today.length';   // device setting, not portable
/** 10 for a first day (nobody but the admin and local mode get 30), else the length last chosen, else 30. */
export function defaultLength(a: { finishedSessions: number; role: Role; chosen: number | undefined }): number;
```
- `planSession` input gains `ownGames: boolean` (default true): when false the practice block's reason is "New positions on the concept you just studied. Hints allowed on the puzzles; hinted solves are recorded as assisted." and its line on Today names the concept only.

- [ ] **Step 1: Unit tests.** `firstDay.test.ts`: `a member with no finished session gets 10`; `the admin and local mode get 30`; `after a finished session, the length last chosen`; `a length chosen on the first day is kept`. `session.test.ts`: `without own games the practice block does not mention them`. Run, fail, implement, pass.
- [ ] **Step 2: Browser tests** (`e2e/accounts.spec.ts` as a new guest, and `e2e/m2.spec.ts` in local mode for the words):
  - `a new person's Practice has one row for own games, offering the link, and no "Untested"`
  - `a new person's Progress is one card with Start today's training; cards appear once they have something`
  - `Today's options read "Session length" and "Skip what you know (optional)"`
  - `a lesson names its year and that it is the book's words`
  - `Progress says "New positions only" and "Topics passed"`
- [ ] **Step 3: Implement.** Practice: no Chess.com name → one row "Practise from your own games" / "Link Chess.com" to `account`; a name and no analysed games → "Your games are being read"; `metaFor` returns `''` for an untested topic. Progress: `learner.attempts.length === 0` and no games → one card (`data-testid="progress-start"`, "Your numbers appear here once you have practised.", button "Start today’s training" to `today`), then More; otherwise each training card only when not empty, and with no Chess.com name a row "Link Chess.com to see your games here". Words per the spec's table, including the measure texts in `ProgressMore.tsx` and `ProgressDetail.tsx`. Lesson source line: "<author>, <year>, in the book’s words" from the lesson's source record.
- [ ] **Step 4: Run** `npm run check`. Expected: exit 0. Commit `A new person sees nothing empty, a ten-minute first day and plain words`.

### Task 10: By eye, the decision log, the contract

**Files:**
- Create: `data/shots/r18.spec.ts` (git-ignored)
- Modify: `docs/DECISIONS.md` (ADR-066), `CLAUDE.md`, `AGENTS.md`, `docs/PRODUCT.md`, `docs/ROADMAP.md`, `docs/STATE.md`, `docs/DATA_MODEL.md`, `README.md`

- [ ] **Step 1: Screenshots** at 390 by 664 in Clubroom, Studio and Night, light and dark: the four tour screens, Today as a guest, the sign-in line, the summary's card, Account as a guest, Practice and Progress when new, What is saved, the admin page from seeded counts, the blocked screen. Check `scrollWidth <= innerWidth` on each. Look at every picture; fix what is off.
- [ ] **Step 2: ADR-066** in the form of ADR-065: the owner's words, his three decisions and the Lasker decision with its risk, what supersedes ADR-063 (the invite list, install first, by invitation), the count's fields, what the dashboard cannot say. Amend the contract lines: "One user" → anyone, the owner as admin; "local-only privacy by default" → practice on the device and in the person's own account, daily counts disclosed, never positions or games; `AGENTS.md` "No … private user data in … remote logging" gains the same exception by name.
- [ ] **Step 3: `npm run check`, `npm run test:rules`, `npm run e2e:churn`.** Record the results in `docs/STATE.md`. Commit `ADR-066 and State: open to anyone`.

### Task 11: Release

- [ ] **Step 1: Firebase console, in the owner's Chrome:** Authentication → Sign-in method → Anonymous → Enable. Firestore → Rules → paste `firebase/firestore.rules` → Publish → read back and compare length with the file.
- [ ] **Step 2:** `git push origin main && scripts/deploy-pages.sh kyranstar`.
- [ ] **Step 3: Live, in a throwaway browser** (`data/live/live-066.spec.ts`): the published page serves the new script; an iPhone-size browser goes welcome → the mate → Today with 10 minutes; a shared-link fetch of `index.html` carries `og:image`; `share.png` answers 200.
- [ ] **Step 4: Live, in the owner's Chrome, answering nothing:** Today opens with his progress and no tour; Account → Admin shows the throwaway visit in today's count.
- [ ] **Step 5:** Record in `docs/STATE.md`; commit and push.

### Task 12: The audits the owner asked for

- [ ] **Step 1: One subagent per brief, in parallel, each read-only and told what is already known:** (a) the rules and abuse of the free plan; (b) privacy and rights for a public app; (c) the first run on each kind of device, offline and with storage refused; (d) accessibility; (e) wording and empty states across the app, as a stranger; (f) what breaks at a hundred and at a thousand people.
- [ ] **Step 2:** Check each finding against the code before acting. Fix defects (test first), list decisions for the owner.
- [ ] **Step 3:** `npm run check`, deploy, live check, `docs/STATE.md`, and the report of every change.
