# Open to anyone: try first, a short tour, sharing, daily counts and an admin dashboard

Date: 2026-11-30. Owner request (eighteenth round). Becomes ADR-066 when built.

## Intent

The owner wants the trainer to be something anyone can use without him doing anything: no
invite list, a way in that a stranger finds welcoming, a button to pass the app on, and a
page where he can see whether people use it. In his words: "make it open access for anybody,
I shouldn't need to share it", "add a share button for the app", "an 'admin' page for me to
see usage metrics and a nice little dashboard", and, on how a new person gets in, "Try first.
Let's do a real nice guided tour or something, keeping it concise".

His decisions of 2026-11-30 (asked, answered):

- **Getting in:** try first. No account is needed to start; Google sign-in is offered later
  to keep progress. A concise guided tour.
- **Usage data:** daily counts per person (opened, positions answered, minutes, sessions,
  installed or browser, app version). No positions, moves or games. Said on the way in.
- **Approachability fixes, all four:** a first screen that shows the app; hide what is empty;
  a shorter first session; plain words.
- **Afterwards:** "keep looking for more issues at the end globally with subagents", for
  whatever else stands between this and an app he can let people use with no problems.

This changes the product contract, on purpose: "one user" becomes "anyone", and "nothing
leaves the device" becomes "practice stays on the device and in the person's own account;
daily counts are kept for the owner". `CLAUDE.md`, `AGENTS.md` and `docs/PRODUCT.md` are
amended with the ADR, not silently.

## What a new person meets today (walked through at 390 by 664, 2026-11-30)

1. Five screens before a board: "Add Chess Trainer to your Home Screen" (before anything says
   what the app is), a Google sign-in marked "By invitation", "Hi", "Pick a look", Chess.com.
2. Without games half the app is empty: Today plans 20 minutes of "Hanging pieces, and your
   own games"; Practice opens on three "From your own games" rows with nothing behind them;
   Progress is nine cards reading "No … yet".
3. The first session is 30 minutes and opens on 1918 prose with nothing saying so.
4. Words only the owner knows: "First looks only", "Untested" on twenty rows, "Length and
   baseline", "Concept checks", "saved to your account in Kyran's Firebase project".
5. A shared link shows nothing: no preview picture, the description "Personal offline-first
   chess coach", and `noindex`.

## Goals

- Anyone who opens the address is solving a position within two taps, with no account.
- A tour of at most four short screens, each with one thing to do, that can be left at any
  point and never comes back once done.
- Practice done as a guest is kept when the person signs in, on that device, with no question
  asked; signing in on a device of an account that already has progress merges both.
- The invite list is gone. The owner can block an account.
- "Share Chess Trainer" opens the phone's share sheet (or copies the link), and a shared link
  shows a name, a sentence and a picture.
- An admin page, the owner's alone, that answers: how many people use it, are they new or
  coming back, how far does a first visit get, do they sign in, do they install.
- A person can read what is saved about them and delete it.
- The owner's phone keeps everything and sees no new step.

## Non-goals

- Lichess games for people who do not play on Chess.com (the largest gap left; later).
- Any social feature: people seeing each other, leaderboards, shared positions.
- The owner reading anyone's practice. The dashboard shows counts and profile facts only.
- Accounts other than Google.
- Search-engine work beyond letting the page be indexed and previewed.
- Rewriting the lessons or adding new ones.

## Anti-goals (failure even if it works)

- The owner loses any history, is asked to sign in again, or sees the tour.
- A guest's practice is lost at sign-in, or one person's practice shows up in another's
  account on a shared device.
- The app waits on Firebase before a person can practise, or stops working offline.
- Counting sends a position, a move, a game, a Chess.com name or an address anywhere.
- An address or name is written into the public source or bundle.
- A recurring manual step, or a paid plan.
- The tour teaches chess in words written by the builder (the content rule: no generated
  teaching text). It shows the app; the board and the app's ordinary feedback do the rest.

## Constraints found

- Static site on GitHub Pages; Firebase project `chess-trainer-983d4` on the free plan:
  Firestore 50,000 reads, 20,000 writes a day, 1 GiB stored; a document holds 1 MiB.
- The Firebase CLI on this machine is not signed in. The rules were published through the
  Firebase console in the owner's Chrome last time; this round needs two console steps the
  same way: publish the new rules, and switch on Anonymous sign-in.
- An app on an iPhone Home Screen has storage separate from Safari's. Whoever tries in Safari
  and then installs starts clean in the installed app; only an account carries progress
  across. With "try first" a person on an iPhone therefore signs in twice if they sign in
  before installing. This is the platform, and the design says so on the screen that offers
  both (below), in the order that costs least.
- Every attempt and lesson event carries a device id, which is an id of the database that
  recorded it (a row in its settings), not of the hardware; session rows carry none. Counts
  are designed around that (Daily counts, below).
- The owner's phone opens on a kept answer (`ct.access`) and the adopted database
  (`ct.legacyOwner`); both must keep working unchanged.
- Tests run with no cloud: the stand-in account service (`src/account/fake.ts`) and the
  Firestore emulator for the rules.
- **Rights.** The 16 lessons are verbatim from Edward Lasker (1918) and Capablanca (1921):
  public domain in the United States, which is what ADR-022 rests on. Lasker died in 1981, so
  in countries that count 70 years from the author's death his text is protected until 2052.
  Open access puts those lessons in front of readers there. This is the owner's call
  (see Open question).

## Approaches considered

**Who a guest is.**
1. *A guest is local; counting uses a background anonymous credential (chosen).* The guest's
   database is created on the device at the first tap, with no network. Firebase's anonymous
   sign-in runs in the background only so that the daily count can be written under an id the
   rules can check; if it never succeeds, the app is unaffected. Google sign-in is the plain
   sign-in the app has today; the guest database is then adopted by that account, or merged
   into the account's database if one already exists on the device.
2. *Every visitor is an anonymous Firebase account from the start, upgraded by linking.* The
   database key never changes when the link succeeds, but the first open waits on the network,
   and the common case of an account that already exists (the installed iPhone app after
   Safari, a second device) fails the link and needs the merge of approach 1 anyway.
3. *Google sign-in first, open to all.* Smallest change; rejected by the owner.

**The tour.**
1. *Do one thing (chosen):* a welcome, one real position to solve, how a day goes, Chess.com
   if they have it, then Today with a ten-minute first day.
2. *Pointers over the real screens:* depends on every screen's layout, wordy, and dismissed.
3. *A slideshow:* nothing to do, and it delays the board.

**Counting.**
1. *A record per person per day in the existing Firestore (chosen):* no third party, no
   cookies, readable only by the admin, and enough for people per day, new against returning,
   who comes back and how far a first visit gets.
2. *Profile facts only:* no history. Rejected by the owner's choice.
3. *An outside analytics service:* a third party sees every visitor; against the privacy line.

The how throughout is the builder's call under the owner's standing instruction; what he
decided is listed under Intent.

## Design

### Modes

- **Local mode** (no Firebase config): unchanged. No tour, no accounts, no counts.
- **Published build:** three states of a device: *new* (no guest, no kept answer: the tour),
  *guest* (practising with no account), *account* (signed in with Google).
- **Stand-in mode** for tests: the same, against `src/account/fake.ts`.

### The way in

`AccountGate` no longer shows the install guide or a sign-in wall.

1. A device with a kept "allowed" answer opens the app at once, as today (the owner's phone).
2. A device with a guest opens the app at once as that guest, online or not.
3. A new device shows the tour. Its database is created when the tour starts, and the
   practice positions are copied in behind the tour so Today is ready when it ends.

The tour (`src/account/Tour.tsx`), four screens with progress dots, "Skip" on every screen
after the first, every screen fitting 390 by 664 without scrolling:

```
 1 Welcome              2 Your move            3 A day                4 Your games
 ┌──────────────────┐   ┌──────────────────┐   ┌──────────────────┐   ┌──────────────────┐
 │ [mark]           │   │ ● ○ ○       Skip │   │ ● ● ○       Skip │   │ ● ● ●       Skip │
 │ Chess Trainer    │   │                  │   │ Ten minutes      │   │ Play on          │
 │ Ten minutes a    │   │ ┌──────────────┐ │   │ a day            │   │ Chess.com?       │
 │ day. A short     │   │ │              │ │   │                  │   │ Practice is      │
 │ lesson, positions│   │ │    board     │ │   │ 1 Learn          │   │ built from your  │
 │ to solve, and a  │   │ │              │ │   │   a short lesson │   │ own games.       │
 │ check on what    │   │ └──────────────┘ │   │ 2 Practise       │   │ [ username     ] │
 │ stuck.           │   │ White to move.   │   │   positions to   │   │ [ Find me      ] │
 │                  │   │ Checkmate in one.│   │   solve          │   │                  │
 │ [Try a position] │   │                  │   │ 3 Check          │   │ I don't play on  │
 │ I have an account│   │ (after: Checkmate│   │   what stuck     │   │ Chess.com        │
 │ Free. No account │   │  [Continue])     │   │ What you miss    │   │                  │
 │ needed. What is  │   │                  │   │ comes back.      │   │                  │
 │ saved            │   │                  │   │ [Continue]       │   │                  │
 └──────────────────┘   └──────────────────┘   └──────────────────┘   └──────────────────┘
```

- Screen 2 is a real mate in one from the installed pack (Lichess, CC0), written into the
  code with its id so it needs no download; legality and the mate are decided by the chess
  library. A right move rings the board green and says "Checkmate." A wrong move shakes it
  and is taken back; after two, "Show the answer" plays it. Nothing is recorded: it is a
  tour, and Progress stays honest. The instruction names the task ("Checkmate in one") as
  the app's mate-in-one exercise does; it explains nothing about how.
- Screen 3 is the app's own vocabulary for a day: Learn, Practise, Check, and one line that
  missed positions come back.
- Screen 4 is the existing Chess.com step (found by name, confirmed by ratings, skippable).
- "I have an account" on screen 1 signs in with Google straight away (the installed iPhone
  app of someone who signed up in Safari, a second device).
- "What is saved" opens the page of that name (below).
- Leaving the tour by any route marks it done on the device. Picking a look is no longer on
  the way in: Clubroom is the default and the choice stays on the Account page.
- Motion: the board's own piece animation, the green ring, a fade between screens; all off
  under reduced motion.

### Guests, and becoming an account

- A guest's database is `chess-trainer:guest-<random id>`; the id is kept in the device's
  storage (`ct.guest`). Role `member` (no flags, no GitHub copy, no courses), as friends had.
- For a guest the app is whole: Today, Learn, Practice, Progress, backup file. Today greets
  without a name ("Good evening"). The corner shows a plain person glyph instead of an
  initial and opens Account.
- **Asking to sign in**, never in the way of practice:
  - at the end of the first finished session, in the summary: "Keep your progress. It is on
    this device only." with "Continue with Google";
  - on Today, a quiet line under the card once the guest has answered ten positions, with
    "Not now" that hides it for a week;
  - always on the Account page.
- **Sign-in from a guest** (`src/account/device.ts`, unit-tested in every branch):
  - the account has no database on this device: the guest database becomes the account's
    (a mapping `ct.db.<uid>` kept in storage; no copying), and the guest id is cleared so a
    later guest on this device starts clean;
  - the account already has one here: the guest's backup is merged into it by the existing
    restore (`importBackup`), then the guest database is deleted;
  - then, as today, the account's copy is pulled and merged when online. A guest with
    practice is not held behind "Getting your progress"; the merge happens behind the app.
  - **The account's settings win** (builder's call, from the review). The restore takes the
    later change per setting, and a guest's are always the later ones: a Chess.com name
    typed in the tour would replace the account's, and every device of the account would
    then drop its games; an opened lesson would move the account's place in it back. So at
    sign-in every portable setting of the guest is given the oldest possible change time
    before anything is merged, in both branches: where the account has a value it wins, and
    the guest's only fill what the account lacks. A guest's games of another Chess.com name
    are dropped by the existing check when the account's name arrives.
  - The admin's adoption of the pre-accounts database (`ct.legacyOwner`) is checked first and
    is unchanged. A guest database on a device where the admin signs in is merged by the same
    rule as anyone's (builder's call): what he answered as a guest becomes part of his
    history, so every live check of the guest path is made in a throwaway browser profile,
    never in his Chrome.
- **Signing out** returns the device to a new guest with the tour marked done (the Welcome
  screen with "Try a position" and "I have an account", not the whole tour).
- **Install**, where it now lives: after sign-in from the summary, and on the Account page.
  On iPhone, iPad and Safari on the Mac the card says the one thing that matters: "On an
  iPhone the Home Screen app keeps its own data. Sign in there with the same Google account
  and your progress follows." A guest who installs without signing in starts clean, and the
  card says that too. Android and desktop Chrome get the browser's own install button.

### Server rules (`firebase/firestore.rules`)

- `admins/{email}`: unchanged.
- `blocked/{email}`: admin reads and writes; a signed-in address reads its own (that is how
  the app learns it). Replaces `invites`, which is removed from the rules and the code.
- `member()` becomes: a verified Google address that is not blocked. Everything under
  `users/` keeps its present rules with that meaning.
- The account copy: a chunk's id must be 0 to 15, so an account can hold at most about
  16 MiB.
- A person may delete their own profile, copy and counts. The copy can be written only while
  the profile exists, so a device that has not yet heard of a deletion cannot put it back.
- `usage/{id}` (new), `id = <uid>_<dayNum>_<device>`:
  - create and update: signed in (anonymous counts), `uid` is the caller's, `dayNum` (whole
    days since 1970 in the person's local time) is within eight days back and one ahead of
    the server's clock, only the listed fields, each a bounded number, a boolean or a short
    string from a fixed set;
  - read, list and delete: the admin, or the person for records whose `uid` is their own
    (so "delete my account" can find them).
- Tested in `firebase/rules.test.ts` for every collection and role: admin, account, blocked,
  unverified, anonymous, another person.

### Daily counts (`src/account/usage.ts`)

One record per person, device and local day, derived from the device's own database each
time (so sending twice changes nothing):

| field | meaning |
|---|---|
| `uid`, `dayNum`, `day`, `device` | who (account or anonymous id), which day, which device (first 8 characters of its id) |
| `since` | the first day this person was seen on this device, for who-comes-back |
| `guest` | true while not signed in |
| `was` | the anonymous id this device had before it signed in, written on the account's records, so a guest who signed in is one person in the counts |
| `answers`, `lessonSteps` | positions answered and lesson steps done that day, counted from the rows this database's own device id recorded (rows merged in from another device are that device's) |
| `started`, `finished` | daily sessions started and finished on this device, from a tally in the device's storage (session rows carry no device id and merge across devices) |
| `minutes` | minutes with the app in front, from the same tally |
| `tour` | how far the tour got on its day: 0–4, or absent |
| `installed`, `platform`, `chesscom`, `v` | Home Screen app or browser; ios / android / mac / other; whether a Chess.com name is linked (not the name); app version |

Sent when the app opens, when the numbers change (at most every five minutes) and when the
app goes to the background; the last seven days are checked so an offline day is not lost.
About ten writes per person per day at most. Nothing else is sent, and no failure is shown:
counting never interrupts anything. In local mode nothing is counted.

The device id belongs to a database, not to the hardware, so on the day a guest signs in
the anonymous record and the account's record can carry the same answers under the same
device. The dashboard therefore reads a person as the account together with every anonymous
id its records name in `was`, and, where two records share person, day and device, takes the
larger of each number instead of adding them.

### Blocking, and the people list

"Manage access" becomes part of the admin page. Each account in the list has "Block" (and
"Unblock"); a blocked account sees "This account can't use Chess Trainer" with "Download your
progress" and "Use another account". "Delete their saved progress" stays, for a blocked
account. The admin cannot be blocked.

### The admin page (`#/admin`, the admin only, from Account)

A dashboard read from `usage` (the last 90 days, one read per record, on open and on
"Refresh") and `users`:

- **At a glance:** people today, in the last 7 days, in the last 30 days, each with the
  figure for the period before; accounts in total; new people this week.
- **People per day:** bars for 30 or 90 days, new against returning.
- **Practice per day:** positions answered, same axis of days.
- **A first visit:** of the people first seen in the last 30 days: opened, finished the tour,
  answered a position, finished a session, signed in, came back on another day. Counts, with
  the share of the first step beside each.
- **Coming back:** people first seen in each of the last eight weeks, and how many of them
  were seen one, two, three and four weeks later. Counts in every cell; a week with fewer
  than five people is shown but marked as too few to read.
- **How they use it:** installed against browser; iPhone, Android, Mac, other; Chess.com
  linked or not; app versions in use.
- **Accounts:** name, address, first seen, last seen, days active, positions answered,
  Chess.com linked; Block.
- **Share:** the link, with the share button.
- One sentence at the foot on what is counted and what is not.

Charts are plain SVG in the app's chart vocabulary (`src/ui/charts.tsx`), checked with the
dataviz method for both schemes; every share is shown with its count. Guests are counted and
never listed.

### Sharing

- `src/ui/Share.tsx`: "Share Chess Trainer". Where the device has a share sheet
  (`navigator.share`) it opens with the app's name, one sentence and the link; elsewhere the
  link is copied and the button says "Link copied" for two seconds.
- Where: the Account page; the end-of-session summary, as a quiet link under the main
  buttons; the admin page.
- The link is the published address, built in at deploy time (`VITE_PUBLIC_URL`, set by
  `scripts/deploy-pages.sh` from its arguments); a local build shares its own address.
- `index.html`: a description a stranger understands, Open Graph and Twitter tags with a
  1200 by 630 picture (`public/share.png`, drawn from the app's mark and a board), and
  `noindex` removed (builder's call: open to anyone includes being findable).

### What is saved (`#/about`, from the tour, Account and the admin page's foot)

In plain words, five short paragraphs: what stays on the device; what is saved to your
account when you sign in, and that the person who runs the app can see your name, address
and how much you practise, and, as the owner of the Firebase project, could open the saved
copy; what is counted for everyone, guests included, and what never is; that your Chess.com
games are read by your device from Chess.com's public data; and where the lessons and
positions come from (Lasker 1918 and Capablanca 1921, Lichess puzzles CC0, Stockfish), with
a link to the source. Ends with **Delete my account and saved progress** (signed in), with a
confirmation. What it does (builder's call, from the review, which found the first version
could not work):

- Deletes the person's count records, the saved copy and the profile, then the Google
  sign-in entry itself, so the address is gone from the project. Google asks for a fresh
  sign-in before removing an entry; when it does, the page says "Sign in once more to
  finish" and finishes after it.
- Counts made as a guest before signing in stay: they sit under an anonymous id nobody can
  sign in as again, and with the account's records gone they point at no one. The page says
  so in a sentence.
- On this device nothing is lost: the account's database becomes the device's guest
  database, and the person goes on as a guest.
- Another device of the same account finds, at its next open with a connection, a kept
  answer and no profile. That means deleted: it does not create the profile again, signs
  out, and keeps its database as a guest's. A profile is created only on a sign-in with no
  kept answer.

The backup page gains **Erase this device** (confirmation, then the database is deleted and
the app starts as new), which did not exist.

### Hide what is empty

- **Today:** the practice block names own games only when the device holds analysed games.
- **Practice:** with no Chess.com name, the three own-games rows are one row, "Practise from
  your own games: link Chess.com". With a name and no analysed games yet, one row saying they
  are being read. Topics show a figure only once tested (no "Untested").
- **Progress:** with nothing answered and no games, one card: what will appear here, and
  "Start today's training". After that, a card is shown once it has something in it; the
  game cards appear with the first analysed game. "More" stays. With no Chess.com name, one
  row offers the link. The owner's Progress, which has all of it, does not change.

### A shorter first day

- An account or guest with no finished session, other than the admin, is offered 10 minutes;
  the other lengths stay where they are. After the first finished session the default is the
  length last chosen (30 if none was).
- A lesson's source line says its year and that it is the book's own words ("Edward Lasker,
  1918, in the book's words"), where today it gives author and title only.

### Plain words

| Now | Becomes |
|---|---|
| "First looks only", "First looks" / "Again" | "New positions only", "New" / "Seen before" |
| "Untested" (each row) | nothing until tested |
| "Length and baseline", "Take the baseline" | "Session length", "Skip what you know (optional)" |
| "Concept checks" | "Topics passed" |
| "By invitation. Your progress is saved to your account in Kyran's Firebase project." | "Free. No account needed." and the What is saved page |
| "Not on the list yet" | removed |

"About this measure" texts that explain a first look are reworded to match. The builder may
find more of the same kind; the rule is that no screen uses a word the person has not been
told.

### The owner's phone

Opens as today on its kept answer; no tour, no look question, no sign-in. First open after
the update: the rules already allow him (admin), counting starts for him too (he is a person
in the counts, marked as the admin on the dashboard's list), and "Manage access" on Account
reads "Admin". His default session length stays 30.

### Setup, in the owner's Chrome (with his go-ahead)

1. Firebase console: Authentication, Sign-in method, switch on Anonymous.
2. Firebase console: Firestore, Rules, replace with `firebase/firestore.rules`, publish, read
   back and compare.
Order at release: rules first (they are a superset for the owner and for counting), then the
app.

## Verification

- Unit: which database an account gets in every branch (new, guest adopted, guest merged,
  the admin's old database); the daily record from fixture attempts across a midnight and two
  devices; the dashboard's sums (people per day, new against returning, the first-visit
  steps, the weekly table, a guest who signed in counted once) from fixture records; the
  share text and its fallback; the first-day length rule.
- Rules, on the emulator: every collection and role above, the bounds on a count record, the
  chunk limit, self-deletion, a blocked account.
- Browser, both engines, stand-in service: a new device reaches a movable board in two taps;
  the tour to Today with 10 minutes; skip at each screen; a guest practises, signs in and
  keeps every answer; sign-in to an account that has a copy merges; sign-out and back; a
  blocked account; the admin page from fixture counts; share (copy fallback); what is saved
  and deletion; nothing empty on Practice and Progress for a new person; the owner's path
  (kept answer, old database) untouched. Existing tests of invites are replaced by these.
- By eye at 390 by 664, three looks, light and dark: the tour, Today as a guest, the sign-in
  card, Practice and Progress when new, the admin page, What is saved.
- Live after the deploy: a throwaway browser goes through the tour and solves the position
  on the published site (possible again now that no sign-in is needed), and its count
  appears on the admin page in the owner's Chrome; the owner's Chrome still opens on Today
  with his progress. Not verifiable by the builder: a stranger's real Google sign-in from a
  guest on a phone, and the installed iPhone app.
- Then the audits the owner asked for, by subagents, each with its own brief: security of
  the rules and abuse of the free plan; privacy and rights for a public app; the first run on
  each kind of device, offline and with storage blocked; accessibility; wording and empty
  states app-wide; what breaks at a hundred and at a thousand people. Findings are fixed
  where they are defects and listed where they are decisions.

## Settled with the owner, 2026-11-30

- **The design is approved** as written here.
- **Lasker's lessons outside the United States: keep them for everyone.** The app is
  published from the US by a US person, as Project Gutenberg publishes the same book. The
  What is saved page names the source and its US status, and the ADR records the risk that
  a rights holder abroad could object. The alternative he was offered, showing them to the
  admin only, was declined.
- **The two Firebase console steps** are made by the builder in the owner's Chrome.

## Left to the builder

File layout, exact wording within the table's intent, which mate in one, the picture for
link previews, chart details, the ticker's mechanics, the week's "Not now" on the sign-in
line, how the stand-in service models anonymous ids.
