/**
 * The admin page (ADR-066), the admin's alone: whether people use the app. People today and
 * over the last weeks, new against returning, practice per day, how far a first visit gets,
 * who comes back, how they use it, and the accounts, each of which can be blocked. It is read
 * from the daily count rows and the profiles; the sums are in dashboard.ts.
 *
 * It shows counts and profile facts, never anyone's practice. Guests are counted and never
 * listed. The server rules enforce who may read any of it; this page only asks.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { go, href } from '../app/router';
import { ShareButton } from '../ui/Share';
import { whenSaid } from './AccountPage';
import { AnswerBars, CohortTable, dayLabel, FirstVisitSteps, PeopleBars, share } from './adminCharts';
import { useAccount } from './context';
import { accountRows, cohorts, firstVisit, glance, people, perDay, splits } from './dashboard';
import { type CopyInfo, type Profile, USAGE_ROWS_MAX, type UsageDay } from './types';
import { dayNumOf } from './usage';

interface Loaded { usage: UsageDay[]; profiles: Profile[]; blocked: string[]; copies: Record<string, CopyInfo | null>; at: number }

/** How long a count row is kept. */
const KEEP_DAYS = 365;

const PLATFORM_NAME = { ios: 'iPhone or iPad', android: 'Android', mac: 'Mac', other: 'Other' } as const;

function Tile({ label, value, sub, testid }: { label: string; value: number; sub?: string; testid: string }) {
  return (
    <div className="tile" data-testid={testid}>
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      {sub && <span className="tile-sub">{sub}</span>}
    </div>
  );
}

export function AdminPage() {
  const account = useAccount();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [span, setSpan] = useState<30 | 90>(30);
  const [confirming, setConfirming] = useState<string | null>(null);
  const today = dayNumOf(Date.now());
  const admin = !!account?.admin;

  const load = useCallback(async () => {
    if (!account?.admin) return;
    setBusy(true);
    try {
      // Counts are not kept for good: rows older than a year go, a few hundred at a time, whenever this page is opened.
      void account.service.pruneUsage(today - KEEP_DAYS).catch(() => {});
      const [usage, profiles, blocked] = await Promise.all([account.service.listUsage(today - 89), account.service.listProfiles(), account.service.listBlocked()]);
      // A blocked account's saved progress can be deleted; whether there is any is asked only for those.
      const copies: Record<string, CopyInfo | null> = {};
      await Promise.all(profiles.filter((p) => blocked.includes(p.email)).map(async (p) => {
        copies[p.uid] = await account.service.copyInfo(p.uid).catch(() => null);
      }));
      setData({ usage, profiles, blocked, copies, at: Date.now() });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [account, today]);
  useEffect(() => {
    if (account && !account.admin) go('today');
    else void load();
  }, [account, load]);

  const view = useMemo(() => {
    if (!data || !account) return null;
    const p = people(data.usage);
    return {
      glance: glance(p, today), days: perDay(p, today, span), first: firstVisit(p, today), weeks: cohorts(p, today), splits: splits(p, today),
      accounts: accountRows(data.profiles, p, data.blocked, account.uid),
    };
  }, [data, account, today, span]);

  if (!admin || !account) return null;

  /** A block, an unblock or a deleted copy: only what it changed is read again (the counts are several thousand reads, and are not changed by it). */
  async function act(fn: () => Promise<void>) {
    if (!account || !data) return;
    setBusy(true);
    try {
      await fn();
      const blocked = await account.service.listBlocked();
      const copies: Record<string, CopyInfo | null> = {};
      await Promise.all(data.profiles.filter((p) => blocked.includes(p.email)).map(async (p) => {
        copies[p.uid] = await account.service.copyInfo(p.uid).catch(() => null);
      }));
      setData({ ...data, blocked, copies });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page admin" data-testid="admin">
      <a className="back" href={href('account')}>Account</a>
      <div className="admin-head">
        <h1>Admin</h1>
        <button className="link" data-testid="admin-refresh" disabled={busy} onClick={() => void load()}>{busy ? 'Loading' : 'Refresh'}</button>
      </div>
      {error && <p className="note is-error" data-testid="admin-error">{error}</p>}
      {!view ? !error && <p className="muted">Loading</p> : (
        <>
          {data!.usage.length >= USAGE_ROWS_MAX && <p className="note" data-testid="admin-capped">Only the newest {USAGE_ROWS_MAX} daily rows are read, so the older days below are incomplete.</p>}
          <section className="tiles" data-testid="admin-glance" aria-label="At a glance">
            <Tile testid="glance-today" label="Today" value={view.glance.today} sub={view.glance.today === 1 ? 'person' : 'people'} />
            <Tile testid="glance-7" label="Last 7 days" value={view.glance.d7} sub={`${view.glance.prev7} the 7 before`} />
            <Tile testid="glance-30" label="Last 30 days" value={view.glance.d30} sub={`${view.glance.prev30} the 30 before`} />
          </section>
          <section className="tiles is-two" aria-label="Accounts and new people">
            <Tile testid="glance-new" label="New this week" value={view.glance.newThisWeek} sub="first seen in the last 7 days" />
            <Tile testid="glance-accounts" label="Accounts" value={data!.profiles.length} sub="signed in with Google, ever" />
          </section>

          <section className="pcard is-static" data-testid="admin-per-day">
            <div className="pcard-headrow">
              <h2>People per day</h2>
              <span className="span-pick" role="group" aria-label="How many days">
                {([30, 90] as const).map((n) => <button key={n} className={n === span ? 'chip is-on' : 'chip'} aria-pressed={n === span} data-testid={`admin-span-${n}`} onClick={() => setSpan(n)}>{n} days</button>)}
              </span>
            </div>
            <PeopleBars days={view.days} />
          </section>

          <section className="pcard is-static" data-testid="admin-practice">
            <h2>Positions answered per day<span className="meta">{view.days.reduce((t, d) => t + d.answers, 0)} in {span} days</span></h2>
            <AnswerBars days={view.days} />
          </section>

          <section className="pcard is-static" data-testid="admin-first-visit">
            <h2>A first visit<span className="meta">people who started in the last 30 days</span></h2>
            {view.first.opened === 0 ? <p className="pcard-empty">Nobody new in the last 30 days.</p> : <FirstVisitSteps v={view.first} />}
            <p className="pcard-sub">Counted from the first tap. Someone who leaves on the welcome screen is not counted.</p>
          </section>

          <section className="pcard is-static" data-testid="admin-cohorts">
            <h2>Coming back<span className="meta">seen again, by week</span></h2>
            <CohortTable weeks={view.weeks} />
            <p className="pcard-sub">Each cell: how many of that week’s new people were seen in the week named. A dot is a week that has not ended.</p>
          </section>

          <section className="pcard is-static" data-testid="admin-splits">
            <h2>How they use it<span className="meta">{view.splits.people} {view.splits.people === 1 ? 'person' : 'people'} in the last 30 days</span></h2>
            {view.splits.people === 0 ? <p className="pcard-empty">Nobody in the last 30 days.</p> : (
              <div className="usage-split">
                <h3>Where</h3>
                <p className="usage-row"><span>Home Screen app</span><strong>{share(view.splits.installed[0], view.splits.people)}</strong></p>
                <p className="usage-row"><span>In the browser</span><strong>{share(view.splits.installed[1], view.splits.people)}</strong></p>
                <h3>Device</h3>
                {(Object.keys(PLATFORM_NAME) as (keyof typeof PLATFORM_NAME)[]).filter((k) => view.splits.platform[k] > 0).map((k) => (
                  <p className="usage-row" key={k}><span>{PLATFORM_NAME[k]}</span><strong>{share(view.splits.platform[k], view.splits.people)}</strong></p>
                ))}
                <h3>Chess.com</h3>
                <p className="usage-row"><span>Linked</span><strong>{share(view.splits.chesscom[0], view.splits.people)}</strong></p>
                <h3>App version</h3>
                {view.splits.versions.map(([v, n]) => <p className="usage-row" key={v}><span>{v}</span><strong>{share(n, view.splits.people)}</strong></p>)}
              </div>
            )}
          </section>

          <section className="pcard is-static" data-testid="admin-accounts">
            <h2>Accounts<span className="meta">{view.accounts.length}</span></h2>
            <ul className="people">
              {view.accounts.map((r) => {
                const copy = data!.copies[r.uid];
                return (
                  <li key={r.uid} data-testid="account-row">
                    <div className="who">
                      <p className="name">{r.name}{r.self ? ' (you)' : ''}{r.blocked ? ' · blocked' : ''}</p>
                      <p className="muted small">{r.email}</p>
                      <p className="small" data-testid="account-facts">
                        {r.daysActive > 0 ? `${r.daysActive} ${r.daysActive === 1 ? 'day' : 'days'}, ${r.answers} positions` : 'No day counted yet'}
                        {' · '}first {dayLabel(r.firstSeen)}, last {r.lastSeen >= today ? 'today' : dayLabel(r.lastSeen)}
                        {' · '}{r.chesscom ? 'Chess.com linked' : 'no Chess.com'}
                      </p>
                    </div>
                    {!r.self && (r.blocked
                      ? <button data-testid="account-unblock" aria-label={`Unblock ${r.name}`} disabled={busy} onClick={() => void act(() => account.service.unblock(r.email))}>Unblock</button>
                      : <button data-testid="account-block" aria-label={`Block ${r.name}`} disabled={busy} onClick={() => void act(() => account.service.block(r.email))}>Block</button>)}
                    {r.blocked && copy && (
                      <div className="actions">
                        {confirming !== r.uid
                          ? <button data-testid="delete-copy" disabled={busy} onClick={() => setConfirming(r.uid)}>Delete their saved progress ({whenSaid(Date.parse(copy.exportTime))})</button>
                          : (
                            <>
                              <button className="danger" data-testid="delete-copy-confirm" disabled={busy} onClick={() => void act(async () => {
                                await account.service.deleteCopyOf(r.uid);
                                setConfirming(null);
                              })}>Delete for good</button>
                              <button onClick={() => setConfirming(null)}>Keep it</button>
                            </>
                          )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="pcard-sub">Guests are counted above and never listed. A blocked account can use nothing; its owner can still download what is on their own device.</p>
          </section>

          <section className="pcard is-static" data-testid="admin-share">
            <h2>Share</h2>
            <ShareButton />
          </section>

          <p className="admin-foot" data-testid="admin-foot">
            Counted per person per day: that the app was opened, positions answered, lesson steps, sessions, minutes, Home Screen app or browser, kind of device, whether Chess.com is linked, app version. Never positions, moves or games. <a href={href('about')}>What is saved</a>
          </p>
        </>
      )}
    </div>
  );
}
