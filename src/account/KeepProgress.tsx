/**
 * Asking a guest to sign in, and offering the install, without getting in the way of practice
 * (ADR-066): in the summary of a finished session, on Today, and on the Account page.
 *
 * Since ADR-068 (owner: first-time users "often miss the fact they have to sign in with
 * google, which I want them to do") the ask is in the tour as well, and Today shows it from
 * the first day, as the one next step under the day's buttons: signing in first, then
 * putting the app on the Home Screen (owner, the same evening: "do we still have the prompt
 * to save the app as a pwa? i didn't see that but we should have that"; it was shown only to
 * a signed-in person who was not the admin, once), then Chess.com ("high value but shouldn't
 * block"). One at a time, each with "Not now".
 */
import { useEffect, useState } from 'react';
import { href } from '../app/router';
import { useAccount } from './context';
import { installPrompt, isInstalled, onInstallPromptChange, platform } from './install';
import { InstallSteps } from './Onboarding';

const LATER_KEY = 'ct.keepLater';
const INSTALL_LATER_KEY = 'ct.installLater';
const CHESSCOM_LATER_KEY = 'ct.chesscomLater';
const WEEK_MS = 7 * 86_400_000;
/** "Not now" on signing in keeps the line away until the next day. */
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

function putAway(key: string): void {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {
    // Storage refused: it is said again next time.
  }
}
function putAwaySince(key: string): number | null {
  try {
    const at = Number(localStorage.getItem(key));
    return Number.isFinite(at) && at > 0 ? at : null;
  } catch {
    return null;
  }
}

function useSignIn() {
  const account = useAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signIn = () => {
    if (!account) return;
    setBusy(true);
    setError(null);
    account.service.signIn().catch((e: Error) => setError(e.message || 'Sign-in did not finish.')).finally(() => setBusy(false));
  };
  return { busy, error, signIn };
}

export function KeepProgress({ where: _where }: { where: 'summary' | 'account' }) {
  const account = useAccount();
  const { busy, error, signIn } = useSignIn();
  if (!account?.guest) return null;
  return (
    <section className="card keep-card" data-testid="keep-progress">
      <h2>Keep your progress</h2>
      <p>It is on this device only, and a browser can clear what a site keeps (Safari does after a week without a visit). Sign in and it is saved to your account, and follows you to another phone or computer.</p>
      {error && <p className="note is-error" role="alert" data-testid="sign-in-error">{error}</p>}
      <button className="primary big" data-testid="keep-sign-in" disabled={busy} onClick={signIn}>Continue with Google</button>
    </section>
  );
}

/**
 * The one next step on Today for someone who has not set the app up (ADR-068): sign in, and
 * once that is done or put off, link Chess.com. Never both at once, never for the admin, and
 * Chess.com is not asked of someone who said they are new to chess.
 */
/**
 * Whether the install is offered on Today. Where the installed app keeps its own data (iPhone,
 * iPad, Safari on the Mac) a guest is not sent there: it would start from nothing; they are
 * asked to sign in first. On Android it is always offered; on a desktop browser when the browser can install it.
 */
function installOffered(account: { guest: boolean } | null): boolean {
  if (!account || isInstalled()) return false;
  const p = platform();
  const separate = p === 'ios' || p === 'mac-safari';
  if (separate) return !account.guest;
  // Android: Chrome's own prompt, or its menu where no prompt was offered. A desktop browser: only where it offers one.
  return p === 'android' || !!installPrompt();
}

export function NextStep({ chesscom, newToChess }: { chesscom: boolean; newToChess: boolean }) {
  const account = useAccount();
  const [, bump] = useState(0);
  useEffect(() => onInstallPromptChange(() => bump((x) => x + 1)), []);
  const [installLater, setInstallLater] = useState(() => {
    const at = putAwaySince(INSTALL_LATER_KEY);
    return at !== null && Date.now() - at < WEEK_MS;
  });
  const { busy, error, signIn } = useSignIn();
  const [signLater, setSignLater] = useState(() => {
    const at = putAwaySince(LATER_KEY);
    return at !== null && sameDay(at, Date.now());
  });
  const [linkLater, setLinkLater] = useState(() => {
    const at = putAwaySince(CHESSCOM_LATER_KEY);
    return at !== null && Date.now() - at < WEEK_MS;
  });
  if (!account) return null;
  if (account.guest && !signLater) {
    return (
      <div className="next-step" data-testid="keep-progress">
        <p><strong>Not signed in.</strong> Your progress is on this device only.</p>
        {error && <p className="note is-error" role="alert" data-testid="sign-in-error">{error}</p>}
        <div className="next-step-actions">
          <button data-testid="keep-sign-in" disabled={busy} onClick={signIn}>Sign in with Google</button>
          <button className="link quiet" data-testid="keep-later" onClick={() => { putAway(LATER_KEY); setSignLater(true); }}>Not now</button>
        </div>
      </div>
    );
  }
  // The Home Screen before Chess.com: an app with its own icon is opened again, and on an iPhone its data is not cleared after a week away.
  if (installOffered(account) && !installLater) return <InstallCard where="today" onLater={() => { putAway(INSTALL_LATER_KEY); setInstallLater(true); }} />;
  // The admin's own name is built from his games; he is not asked.
  if (!account.admin && !chesscom && !newToChess && !linkLater) {
    return (
      <div className="next-step" data-testid="link-chesscom-step">
        <p><strong>Play on Chess.com?</strong> Positions from your own games are added to practice.</p>
        <div className="next-step-actions">
          <a className="button" data-testid="link-chesscom-go" href={href('account')}>Link Chess.com</a>
          <button className="link quiet" data-testid="link-chesscom-later" onClick={() => { putAway(CHESSCOM_LATER_KEY); setLinkLater(true); }}>Not now</button>
        </div>
      </div>
    );
  }
  return null;
}

/**
 * How to put the app on the Home Screen. On an iPhone, an iPad and in Safari on the Mac the
 * installed app has storage of its own, so it starts empty until the same account signs in
 * there: the card says so, because that is the one thing that surprises.
 */
export function InstallCard({ where, onLater }: { where: 'today' | 'account'; onLater?: () => void }) {
  const account = useAccount();
  const [, bump] = useState(0);
  useEffect(() => onInstallPromptChange(() => bump((x) => x + 1)), []);
  if (isInstalled()) return null;
  const p = platform();
  const prompt = installPrompt();
  const separate = p === 'ios' || p === 'mac-safari';
  // On Today it is one of the next steps (see NextStep, which decides whether it is offered).
  return (
    <section className="card" data-testid={where === 'today' ? 'install-card' : 'account-install'}>
      <h2>{p === 'mac-safari' ? 'Add it to your Dock' : p === 'desktop' ? 'Install the app' : 'Put it on your Home Screen'}</h2>
      {where === 'today' && <p>It opens from its own icon, full screen, and works with no connection.</p>}
      {separate && (
        <p>{account?.guest
          ? 'Sign in first: the Home Screen app keeps its own data, and without an account it starts from nothing.'
          : 'The Home Screen app keeps its own data. Sign in there with the same Google account and your progress follows.'}</p>
      )}
      {prompt
        ? <button className="primary" data-testid="install-now" onClick={() => void prompt().then(() => bump((x) => x + 1))}>Install</button>
        : p === 'android'
          ? <p>In Chrome, open the menu (⋮) and choose <strong>Install app</strong>.</p>
          : separate
            ? <InstallSteps mac={p === 'mac-safari'} />
            : (
              <>
                <p className="muted small">On iPhone or iPad, in Safari:</p>
                <InstallSteps />
                <p className="muted small">On Android, in Chrome: menu (⋮), then <strong>Install app</strong>.</p>
              </>
            )}
      {where === 'today' && onLater && <button className="link quiet" data-testid="install-later" onClick={onLater}>Not now</button>}
    </section>
  );
}
