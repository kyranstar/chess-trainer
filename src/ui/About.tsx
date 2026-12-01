/**
 * "What is saved" (ADR-066): what stays on the device, what is saved to an account and who
 * can see it, what is counted for everyone, where a person's games come from, and where the
 * chess comes from. Open to anyone before they start (from the welcome screen) and from the
 * Account page. For someone signed in it ends with deleting the account.
 *
 * It is the one place these facts are stated; when what is stored or counted changes, this
 * page changes with it (the counted fields are listed in src/account/types.ts, `UsageDay`).
 */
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

export function WhatIsSaved() {
  return (
    <div className="about" data-testid="what-is-saved">
      <h1>What is saved</h1>
      <section>
        <h2>On this device</h2>
        <p>Everything you do in the app is kept on this device: your answers, the lessons you have read, the games fetched for you. It works with no connection. Until you sign in, nothing leaves the device except the count described below.</p>
      </section>
      <section>
        <h2>In your account</h2>
        <p>If you sign in with Google, a copy of your progress is saved to your account, so another phone or computer picks up where this one left off. It is kept with Google Firebase, in a project run by Kyran, who made this app.</p>
        <p>He can see your name, your Google address and how much you practise. The app never shows him what you played; as the owner of that project he could open the saved copy.</p>
      </section>
      <section>
        <h2>What is counted</h2>
        <p>For everyone, signed in or not, the app keeps one small record a day: that it was opened, how many positions were answered and lesson steps done, sessions started and finished, minutes, whether it runs from the Home Screen or in a browser, the kind of device, whether a Chess.com name is linked, and the app’s version.</p>
        <p>Never positions, moves or games, and never your Chess.com name. Without an account the record is kept under a random id.</p>
      </section>
      <section>
        <h2>Your Chess.com games</h2>
        <p>If you give a Chess.com name, this device reads that player’s public games and ratings straight from Chess.com. They are analysed here, on the device, and are part of the progress saved to your account.</p>
      </section>
      <section>
        <h2>Where the chess comes from</h2>
        <p>The lessons are the words of two books: Edward Lasker, <cite>Chess and Checkers: The Way to Mastership</cite> (1918), and J. R. Capablanca, <cite>Chess Fundamentals</cite> (1921). Both are in the public domain in the United States, where this app is published.</p>
        <p>The positions are from the Lichess puzzle database, and the opening names and move counts from Lichess, all released into the public domain (CC0). Moves are checked by Stockfish (GPL-3.0), which runs on your device.</p>
        <p>The app is free and its source is open: <a href={SOURCE_URL} target="_blank" rel="noreferrer">{SOURCE_URL.replace('https://', '')}</a>.</p>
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
