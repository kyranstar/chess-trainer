/**
 * Asking a guest to sign in, and offering the install, without getting in the way of practice
 * (ADR-066): in the summary of a finished session, as a quiet line on Today once ten positions
 * have been answered (with "Not now", which keeps it away for a week), and on the Account page.
 */
import { useEffect, useState } from 'react';
import { useAccount } from './context';
import { installPrompt, isInstalled, onInstallPromptChange, platform } from './install';
import { InstallSteps } from './Onboarding';

const LATER_KEY = 'ct.keepLater';
const INSTALL_LATER_KEY = 'ct.installLater';
const WEEK_MS = 7 * 86_400_000;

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

export function KeepProgress({ where }: { where: 'summary' | 'today' | 'account' }) {
  const account = useAccount();
  const { busy, error, signIn } = useSignIn();
  const [later, setLater] = useState(() => {
    const at = putAwaySince(LATER_KEY);
    return at !== null && Date.now() - at < WEEK_MS;
  });
  if (!account?.guest) return null;
  if (where === 'today') {
    if (later) return null;
    return (
      <p className="keep-line" data-testid="keep-progress">
        <span>Your progress is on this device only.</span>
        <button className="link" data-testid="keep-sign-in" disabled={busy} onClick={signIn}>Sign in to keep it</button>
        <button className="link quiet" data-testid="keep-later" onClick={() => { putAway(LATER_KEY); setLater(true); }}>Not now</button>
        {error && <span className="note is-error" role="alert" data-testid="sign-in-error">{error}</span>}
      </p>
    );
  }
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
 * How to put the app on the Home Screen. On an iPhone, an iPad and in Safari on the Mac the
 * installed app has storage of its own, so it starts empty until the same account signs in
 * there: the card says so, because that is the one thing that surprises.
 */
export function InstallCard({ where }: { where: 'today' | 'account' }) {
  const account = useAccount();
  const [, bump] = useState(0);
  const [away, setAway] = useState(() => putAwaySince(INSTALL_LATER_KEY) !== null);
  useEffect(() => onInstallPromptChange(() => bump((x) => x + 1)), []);
  if (isInstalled()) return null;
  const p = platform();
  const prompt = installPrompt();
  const separate = p === 'ios' || p === 'mac-safari';
  if (where === 'today') {
    // Offered once, to someone who has just signed in; never to the admin, whose devices are set up.
    if (!account || account.guest || account.admin || away) return null;
    if (!separate && !prompt) return null;
  }
  return (
    <section className="card" data-testid={where === 'today' ? 'install-card' : 'account-install'}>
      <h2>{p === 'mac-safari' ? 'Add it to your Dock' : 'Put it on your Home Screen'}</h2>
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
      {where === 'today' && <button className="link quiet" data-testid="install-later" onClick={() => { putAway(INSTALL_LATER_KEY); setAway(true); }}>Not now</button>}
    </section>
  );
}
