# Signing in is asked for on the way in (ADR-068)

Date: 2026-12-01. The owner, the evening the easier start was published:

> can we streamline the process to sign in - for first time users, they often miss the fact they have to sign in with google, which I want them to do. And signing in with chess.com is also high value but shouldn't block. I just think we need better suggestibility and onboarding flow

## What was found

Since ADR-066 ("Try first") nobody was asked to sign in on the way in. A new person met the request in three places: a card in the summary of a *finished* session; a grey line under Today's buttons, shown only after ten answered positions, with "Not now" keeping it away a week; and the Account page, behind a round button with a figure and no word. The tour never mentioned an account, and the welcome screen says "No account needed". Someone who solved a few positions and left had not been asked at all. Chess.com was asked once, as the tour's last screen, and after that only by a row on Practice.

## The decision asked of the owner

Whether signing in becomes required (a wall up front, or after a first session), or a prominent step that can be passed. He chose **prominent and skippable**: trying without an account stays possible, and the invariant of ADR-066 ("nobody needs an account to start") stands.

## Approaches considered

1. **A wall after the tour's position.** The most sign-ins among those who stay and the most people lost at the door; reverses ADR-066. Not chosen by the owner.
2. **A wall after a first session.** The same reversal a day later. Not chosen.
3. **A step of the tour with the sign-in as its main button, and one visible next step on Today until it is done.** Chosen. The request is made at the moment a person has seen what the app is and before they have anything to lose, and it stays in sight afterwards without standing in the way of "Start training".

Where in the tour: after "Ten minutes a day" and before Chess.com. Signing in ends the tour (on a phone it leaves the page for Google's), so it cannot come before the screens a person should see; and Chess.com is better linked once the account is there, so it follows.

## Design

- **The tour's fourth screen**: "Keep your progress", "Sign in with Google and it is saved to your account, on any phone or computer.", "Without an account it stays on this device only, and a browser can clear it."; "Continue with Google" as the filled button, "Not now" as a link under it. A sign-in that does not finish says so and leaves both ways open. It shares the tour's fourth counted step with Chess.com, so the daily count and the server rules are unchanged.
- **Chess.com after it, and not in its way**: after "Not now" the tour goes on to "Play on Chess.com?" as before (not for someone new to chess). After a sign-in the same question is asked once, in the tour's place, when the account has opened: a mark is left on the device before the sign-in begins (`ct.afterSignIn`), because the page may be left and reloaded on the way. It is not asked where the account already has a name linked, nor after a sign-in made anywhere else in the app.
- **Today, for a guest**: the corner says "Sign in" (it was a figure in a circle), and under the day's buttons stands one next step from the first day, not after ten answers: "Not signed in. Your progress is on this device only." with "Sign in with Google" and "Not now" (away until the next day; it was a week). Once signed in, or put off for the day, the step is Chess.com for anyone with no name linked ("Play on Chess.com? Positions from your own games are added to practice.", "Link Chess.com", "Not now" for a week). One step at a time; never for the admin; Chess.com never for someone who said they are new to chess.
- **The Home Screen** (added the same evening, on the owner's question whether the prompt still existed): the install card is one of the next steps on Today, between signing in and Chess.com. An account on an iPhone, an iPad or Safari on the Mac gets the three steps; Android always; a desktop browser when it offers to install; the admin too. A guest on an iPhone is asked to sign in first, because the Home Screen app keeps its own data. "Not now" for a week. It was shown before only to a signed-in person who was not the admin, once.
- **Unchanged**: the card after a finished session, the Account page, the welcome screen and "What is saved". No new field is counted.

## Not built

A tour for someone who signs in from the welcome screen ("I have an account") with a brand-new account: they land on Today with the default level and are asked nothing. The step on Today (Chess.com) covers the rest.

## Verification

Browser (`e2e/accounts.spec.ts`, both browsers): the tour's sign-in screen and its way past; a guest's Today from the first open (corner, step, "Not now" for a day, Chess.com after it, a week for that); signing in from the tour, the Chess.com question in the tour's place, surviving a reload, asked once, and the guest's answer about their chess kept by the account; the same for someone new to chess with no Chess.com question; a sign-in that does not finish. By eye at 390 by 664 in Studio and Night.
