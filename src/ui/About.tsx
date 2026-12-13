/**
 * "What is saved" (ADR-066): what stays on the device, what is saved to an account and who
 * can see it, what is counted for everyone, where a person's games come from, and where the
 * chess comes from. Open to anyone before they start (from the welcome screen) and from the
 * Account page. For someone signed in it ends with deleting the account.
 *
 * It is the one place these facts are stated; when what is stored or counted changes, this
 * page changes with it (the counted fields are listed in src/account/types.ts, `UsageDay`).
 */
import { APPCHECK_SITE_KEY } from '../account/service';
import { useState } from 'react';
import { useAccount } from '../account/context';
import { href } from '../app/router';

const SOURCE_URL = 'https://github.com/kyranstar/chess-trainer';

function DeleteAccount() {
  const account = useAccount();
  const [stage, setStage] = useState<'idle' | 'asking' | 'working' | 'reauth'>('idle');
  const [error, setError] = useState<string | null>(null);
  if (!account || account.guest) return null;
  const { service, uid } = account;
  async function run(freshSignIn: boolean) {
    setStage('working');
    setError(null);
    try {
      if (freshSignIn) await service.signIn();
      // Done: the device is signed out and goes on as a guest (the gate reloads the app).
      if ((await service.deleteAccount(uid)) === 'reauth') setStage('reauth');
    } catch (e) {
      setError((e as Error).message || 'It could not be deleted just now. Try again with a connection.');
      setStage(freshSignIn ? 'reauth' : 'asking');
    }
  }
  return (
    <section className="card about-delete" data-testid="about-delete">
      <h2>Delete my account</h2>
      <p>This deletes what is saved in your account: your progress, your name and address, your daily counts and your sign-in. What is on this device stays, and you go on here without an account.</p>
      <p className="muted small">Counts from before you signed in stay. They are kept under a random id that then points to no one.</p>
      {error && <p className="note is-error" data-testid="delete-error">{error}</p>}
      {stage === 'reauth' ? (
        <>
          <p className="note">Google asks for a fresh sign-in before it removes one. Sign in once more to finish.</p>
          <div className="actions"><button className="danger" data-testid="delete-reauth" onClick={() => void run(true)}>Sign in and finish</button></div>
        </>
      ) : stage === 'idle' ? (
        <div className="actions"><button data-testid="delete-account" onClick={() => setStage('asking')}>Delete my account and saved progress</button></div>
      ) : (
        <div className="actions">
          <button className="danger" data-testid="delete-account-confirm" disabled={stage === 'working'} onClick={() => void run(false)}>{stage === 'working' ? 'Deleting' : 'Delete for good'}</button>
          <button data-testid="delete-account-cancel" disabled={stage === 'working'} onClick={() => setStage('idle')}>Keep it</button>
        </div>
      )}
    </section>
  );
}

/** A guest has no account to delete, but the counts kept under their random id are theirs to remove. */
function DeleteCounts() {
  const account = useAccount();
  const [state, setState] = useState<'idle' | 'working' | 'done' | 'failed'>('idle');
  if (!account?.guest) return null;
  const service = account.service;
  async function run() {
    setState('working');
    try {
      await service.deleteCounts();
      setState('done');
    } catch {
      setState('failed');
    }
  }
  return (
    <p className="about-counts">
      {state === 'done'
        ? <span data-testid="counts-deleted">The counts kept for this browser are deleted. Counting goes on from now.</span>
        : <button className="link" data-testid="delete-counts" disabled={state === 'working'} onClick={() => void run()}>{state === 'failed' ? 'They could not be deleted just now. Try again' : 'Delete the counts kept for this browser'}</button>}
    </p>
  );
}

export function WhatIsSaved() {
  return (
    <div className="about" data-testid="what-is-saved">
      <h1>What is saved</h1>
      <section>
        <h2>On this device</h2>
        <p>Everything you do in the app is kept on this device: your answers, the lessons you have read, the games fetched for you. It works with no connection. Until you sign in, nothing is sent to this app’s project except the count described below.</p>
        <p>A browser can clear what a site keeps: Safari does after seven days without a visit, unless the app is on the Home Screen. Signing in keeps a copy, and so does a backup file.</p>
      </section>
      <section>
        <h2>In your account</h2>
        <p>If you sign in with Google, a copy of your progress is saved to your account, so another phone or computer picks up where this one left off. It is kept with Google Firebase, in a project run by Kyran, who made this app.</p>
        <p>He can see your name, your Google address, whether games from Chess.com or Lichess are linked, and how much you practise. The app never shows him what you played; as the owner of that project he could open the saved copy.</p>
      </section>
      <section>
        <h2>What is counted</h2>
        <p>For everyone, signed in or not, the app keeps one small record a day: that it was opened, how many positions were answered and lesson steps done, sessions started and finished, minutes, how far the tour got, whether it runs from the Home Screen or in a browser, the kind of device, whether a Chess.com or Lichess name is linked, the app’s version, the first day this device was counted, and a short random code for this copy of the app.</p>
        <p>Never positions, moves or games, and never your Chess.com or Lichess name. Without an account the record is kept under a random id that Google’s sign-in service makes for this browser. If you sign in later, the earlier counts are joined to your account. Counts are deleted after a year.</p>
        <p>GitHub, which serves the app, and Google see your internet address, as any website does. Kyran does not.</p>
        {APPCHECK_SITE_KEY && (
          // Said only in a build where it is switched on (ADR-077).
          <p data-testid="about-appcheck">So that a script cannot fill the app’s storage or its counts, Google’s reCAPTCHA checks in the background that requests come from this app in a real browser. It asks you nothing. When you are online it loads a script from Google, which may set a cookie of its own.</p>
        )}
        <DeleteCounts />
      </section>
      <section>
        <h2>Your Chess.com or Lichess games</h2>
        <p>If you give a Chess.com or Lichess name, this device asks that site for the player’s public games and ratings. At first it reads the last twelve months, up to about 500 games, and after that each new game. They are analysed here, on the device. If you are signed in they are part of the copy saved to your account.</p>
      </section>
      <section>
        <h2>Where the chess comes from</h2>
        <p>The lessons are the words of five books: Edward Lasker, <cite>Chess Strategy</cite> (1915, translated by J. du Mont) and <cite>Chess and Checkers: The Way to Mastership</cite> (1918); J. R. Capablanca, <cite>Chess Fundamentals</cite> (1921); <cite>The Blue Book of Chess</cite> (1910, based on the work of Howard Staunton); and the article on chess in <cite>Hoyle’s Games Modernized</cite> (1909, edited by Professor Hoffmann). All five are in the public domain in the United States, where this app is published. The three lessons on the rules of the game, in which each rule is learned by making the move, are not from a book: they were written for this app. So are the sentences around the first positions to solve, each worked out on the position by the app’s rules of chess; the positions are from the Lichess puzzle database. The lesson on forks is cut, not reworded, from the Wikipedia article “Fork (chess)” (Wikipedia contributors, CC BY-SA 4.0), and that lesson is under the same licence.</p>
        <p>The positions are from the Lichess puzzle database, and the opening names and move counts from Lichess, all released into the public domain (CC0). Moves are checked by Stockfish (GPL-3.0), which runs on your device. The board is Lichess’s chessground and the pieces are by Colin M. L. Burnett (GPL). The typefaces are Atkinson Hyperlegible Next, Literata, Inter and Space Grotesk (SIL Open Font License).</p>
        <p>The app is free and its source is open: <a href={SOURCE_URL} target="_blank" rel="noreferrer">{SOURCE_URL.replace('https://', '')}</a>. It is not affiliated with Chess.com or Lichess.</p>
        <p data-testid="about-contact">Questions, mistakes and requests: <a href={`${SOURCE_URL}/issues`} target="_blank" rel="noreferrer">write an issue on GitHub</a>. Issues are public, so leave out anything private.</p>
      </section>
      <DeleteAccount />
    </div>
  );
}

/** The page inside the app. */
export function AboutPage() {
  return (
    <div className="page" data-testid="about-page">
      <a className="back" href={href('account')}>Account</a>
      <WhatIsSaved />
    </div>
  );
}
