/**
 * Screens in front of the app when accounts are on, and pieces they share with the tour and
 * the Account page (ADR-063, ADR-066): the splash, a blocked account, a sign-in that could not
 * be checked, bringing progress in, the install steps, and linking Chess.com. The way in
 * itself (the welcome screen and the tour) is in Tour.tsx.
 */
import Dexie from 'dexie';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { backupFileName, exportBackup, serializeBackup } from '../db/backup';
import { runSyncRound } from '../app/useAutoSync';
import { openDb, setMeta, type TrainerDB } from '../db/db';
import { CHESSCOM_API } from '../games/chesscom';
import { LICHESS, lichessName } from '../games/lichess';
import { type GamesSite, SITE_LABEL, storedName } from '../games/site';
import { accountDbName, dbKey, LEGACY_DB, LEGACY_OWNER_KEY } from './device';
import type { AccountService } from './types';

export function AppMark() {
  return <img className="onboard-mark" src="icon.svg" alt="" width={64} height={64} />;
}

export function Screen({ testid, children, className = '' }: { testid: string; children: ReactNode; className?: string }) {
  return <div className={`page onboard ${className}`.trim()} data-testid={testid}>{children}</div>;
}

export function Splash() {
  return <div className="page onboard" data-testid="splash" aria-busy="true" />;
}

/** Drawn after the system's own symbols, so the step can be matched to what is on the screen. */
function ShareGlyph() {
  return (
    <svg className="glyph" viewBox="0 0 24 24" aria-hidden>
      <path d="M12 3v12M8 7l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
function AddGlyph() {
  return (
    <svg className="glyph" viewBox="0 0 24 24" aria-hidden>
      <rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 8.5v7M8.5 12h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
function OpenGlyph() {
  return <img className="glyph" src="icon.svg" alt="" />;
}

/** The steps to add the app to the Home Screen (or, on a Mac with Safari, the Dock). */
export function InstallSteps({ mac = false }: { mac?: boolean }) {
  return (
    <ol className="install-steps">
      {mac ? (
        <>
          <li><ShareGlyph /><span>In Safari’s menu bar, choose <strong>File</strong>, then <strong>Add to Dock</strong>.</span></li>
          <li><AddGlyph /><span>Choose <strong>Add</strong>.</span></li>
          <li><OpenGlyph /><span>Open <strong>Chess Trainer</strong> from your Dock.</span></li>
        </>
      ) : (
        <>
          <li><ShareGlyph /><span>Tap <strong>Share</strong> in Safari’s toolbar.</span></li>
          <li><AddGlyph /><span>Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</span></li>
          <li><OpenGlyph /><span>Open <strong>Chess Trainer</strong> from your Home Screen.</span></li>
        </>
      )}
    </ol>
  );
}

async function ownDb(uid: string): Promise<TrainerDB | null> {
  let name = accountDbName(uid);
  try {
    if (localStorage.getItem(LEGACY_OWNER_KEY) === uid) name = LEGACY_DB;
    else name = localStorage.getItem(dbKey(uid)) ?? name;
  } catch {
    // Storage blocked: only the account's own database is looked for.
  }
  if (!(await Dexie.exists(name))) return null;
  const db = openDb(name);
  return (await db.attempts.count()) > 0 || (await db.lessonEvents.count()) > 0 ? db : null;
}

async function downloadBackup(db: TrainerDB): Promise<void> {
  const backup = await exportBackup(db);
  const file = new File([serializeBackup(backup)], backupFileName(backup), { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** An address the admin has blocked (or one Google has not verified): nothing of the app, but the person's own practice can be taken away. */
export function Blocked({ service, uid, email }: { service: AccountService; uid: string; email: string }) {
  const [own, setOwn] = useState<TrainerDB | null>(null);
  useEffect(() => {
    void ownDb(uid).then(setOwn);
  }, [uid]);
  return (
    <Screen testid="blocked">
      <AppMark />
      <h1>This account can’t use Chess Trainer</h1>
      <p className="lede"><strong>{email}</strong> has been blocked by the person who runs the app.</p>
      <div className="actions stack">
        <button className="primary big" data-testid="switch-account" onClick={() => void service.signOut().then(() => service.signIn()).catch(() => {})}>Use another account</button>
        {own && <button className="big" data-testid="download-own" onClick={() => void downloadBackup(own)}>Download your progress</button>}
        <button className="big" data-testid="blocked-leave" onClick={() => void service.signOut()}>Go on without an account</button>
      </div>
    </Screen>
  );
}

export function AccessError({ service, message }: { service: AccountService; message: string }) {
  return (
    <Screen testid="access-error">
      <AppMark />
      <h1>Can’t sign in right now</h1>
      <p className="lede">{message}</p>
      <div className="actions stack">
        <button className="primary big" data-testid="access-retry" onClick={() => service.recheck()}>Try again</button>
        <button className="big" onClick={() => void service.signOut()}>Use another account</button>
      </div>
    </Screen>
  );
}

export function Restoring() {
  return (
    <Screen testid="restoring">
      <AppMark />
      <h1>Getting your progress</h1>
    </Screen>
  );
}

interface Player { username: string; name: string | null; avatar: string | null; ratings: { label: string; value: number }[] }

/** The name as people give it: typed, with an @, or as the address of their Chess.com page. */
export function chesscomName(typed: string): string {
  const t = typed.trim();
  const fromAddress = /chess\.com\/(?:member|players?|stats\/[a-z]+\/[a-z]+|profile)\/([^/?#\s]+)/i.exec(t)?.[1];
  return (fromAddress ?? t).replace(/^@/, '').trim().toLowerCase();
}

async function lookUp(name: string): Promise<Player | 'none'> {
  const base = `${CHESSCOM_API}/${encodeURIComponent(chesscomName(name))}`;
  const opts: RequestInit = { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15_000) };
  const res = await fetch(base, opts);
  if (res.status === 404) return 'none';
  if (!res.ok) throw new Error(`Chess.com answered ${res.status}. Try again in a minute.`);
  const p = (await res.json()) as { username?: string; name?: string; avatar?: string };
  const stats = (await fetch(`${base}/stats`, opts).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))) as Record<string, { last?: { rating?: number } } | undefined>;
  const ratings = ([['Rapid', 'chess_rapid'], ['Blitz', 'chess_blitz'], ['Daily', 'chess_daily']] as const)
    .map(([label, key]) => ({ label, value: stats[key]?.last?.rating }))
    .filter((r): r is { label: 'Rapid' | 'Blitz' | 'Daily'; value: number } => typeof r.value === 'number');
  return { username: p.username ?? chesscomName(name), name: p.name ?? null, avatar: p.avatar ?? null, ratings };
}

/** The same for a Lichess account (ADR-103): one request, which carries the ratings too. Lichess has no pictures. */
async function lookUpLichess(name: string): Promise<Player | 'none'> {
  const res = await fetch(`${LICHESS}/api/user/${encodeURIComponent(lichessName(name))}`, { headers: { Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15_000) });
  if (res.status === 404) return 'none';
  if (!res.ok) throw new Error(`Lichess answered ${res.status}. Try again in a minute.`);
  const p = (await res.json()) as { username?: string; disabled?: boolean; profile?: { realName?: string; firstName?: string; lastName?: string }; perfs?: Record<string, { rating?: number; games?: number } | undefined> };
  if (p.disabled || !p.username) return 'none';
  const real = p.profile?.realName ?? ([p.profile?.firstName, p.profile?.lastName].filter(Boolean).join(' ') || null);
  const ratings = ([['Rapid', 'rapid'], ['Blitz', 'blitz'], ['Classical', 'classical']] as const)
    .map(([label, key]) => ({ label, value: (p.perfs?.[key]?.games ?? 0) > 0 ? p.perfs?.[key]?.rating : undefined }))
    .filter((r): r is { label: 'Rapid' | 'Blitz' | 'Classical'; value: number } => typeof r.value === 'number');
  return { username: p.username, name: real, avatar: null, ratings };
}

/** Find a Chess.com or Lichess account and confirm it by its name and ratings. Used on first open and on the Account page. */
export function LinkChessCom({ db, service, uid, onDone, skipLabel, compact = false, heading = 'Your games', lede = 'Practice is built from your own games.', site: firstSite = 'chess.com' }: {
  db: TrainerDB;
  /** The account whose profile also notes the link; a guest has none. */
  service?: AccountService; uid?: string;
  onDone: () => void; skipLabel: string;
  /** Inside the Account page: no heading of its own. */
  compact?: boolean;
  heading?: string; lede?: string;
  /** The site chosen when the screen opens: the one already linked, if any. */
  site?: GamesSite;
}) {
  const [site, setSite] = useState<GamesSite>(firstSite);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<Player | null>(null);
  // As a screen of its own (the tour), its heading takes the focus once, when it appears.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  async function check() {
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const p = await (site === 'lichess' ? lookUpLichess : lookUp)(name);
      if (p === 'none') setError(`No ${SITE_LABEL[site]} player is called “${site === 'lichess' ? lichessName(name) : chesscomName(name)}”.`);
      else setFound(p);
    } catch (e) {
      // No answer in time, or no connection: said in one plain sentence, not in the browser's own words.
      const silent = e instanceof TypeError || ['AbortError', 'TimeoutError'].includes((e as { name?: string }).name ?? '');
      setError(silent ? `${SITE_LABEL[site]} could not be reached. Check the connection and try again.` : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function confirm(p: Player) {
    await setMeta(db, 'chesscom.username', storedName(site, p.username));
    // Read the new account now: the last read of another account or site would otherwise hold for hours.
    void runSyncRound(db, true);
    // The profile notes that games are linked, not the name or the site (ADR-066): those stay in the person's own data.
    if (service && uid) void service.saveProfile(uid, { chesscom: 'linked' }).catch(() => {});
    onDone();
  }
  return (
    <div className="link-chesscom" data-testid="link-chesscom">
      {!compact && <h1 ref={title} tabIndex={-1}>{heading}</h1>}
      {!compact && <p className="lede">{lede}</p>}
      {found ? (
        <>
          <div className="player-card" data-testid="chesscom-found">
            {found.avatar ? <img src={found.avatar} alt="" width={56} height={56} referrerPolicy="no-referrer" /> : <span className="player-initial" aria-hidden>{(found.name ?? found.username)[0]!.toUpperCase()}</span>}
            <div>
              <p className="player-name">{found.name ?? found.username}</p>
              <p className="muted small">{found.username} on {SITE_LABEL[site]}</p>
              {found.ratings.length > 0 && <p className="player-ratings">{found.ratings.map((r) => <span key={r.label}>{r.label} <strong>{r.value}</strong></span>)}</p>}
            </div>
          </div>
          <div className="actions stack">
            <button className="primary big" data-testid="chesscom-confirm" onClick={() => void confirm(found)}>That’s me</button>
            <button className="big" data-testid="chesscom-not-me" onClick={() => setFound(null)}>Not me</button>
          </div>
        </>
      ) : (
        <form className="actions stack" onSubmit={(e) => { e.preventDefault(); void check(); }}>
          <div className="site-choice" role="group" aria-label="Where you play" data-testid="games-site">
            {(['chess.com', 'lichess'] as const).map((s) => (
              <button key={s} type="button" aria-pressed={site === s} data-testid={`games-site-${s === 'lichess' ? 'lichess' : 'chesscom'}`} onClick={() => { setSite(s); setError(null); }}>{SITE_LABEL[s]}</button>
            ))}
          </div>
          <label className="field">
            <span>{SITE_LABEL[site]} username</span>
            <input type="text" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" value={name} data-testid="chesscom-input" onChange={(e) => setName(e.target.value)} />
          </label>
          {error && <p className="note is-error" role="alert" data-testid="chesscom-error">{error}</p>}
          <button className="primary big" type="submit" data-testid="chesscom-check" disabled={busy || !name.trim()}>{busy ? 'Looking…' : 'Find me'}</button>
        </form>
      )}
      <button className="link quiet-link" data-testid="chesscom-skip" onClick={onDone}>{skipLabel}</button>
    </div>
  );
}
