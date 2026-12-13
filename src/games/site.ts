/**
 * Which site the learner's games come from (ADR-103). The linked account is one stored value,
 * `chesscom.username`, so that it travels between devices as a single setting and every
 * "are games linked?" check keeps working: a plain name is a Chess.com account, and
 * `lichess:<name>` is a Lichess account (Chess.com names cannot contain a colon).
 */
export type GamesSite = 'chess.com' | 'lichess';

export interface LinkedAccount {
  site: GamesSite;
  name: string;
}

const LICHESS = 'lichess:';

export function linkedAccount(stored: string | null | undefined): LinkedAccount | null {
  const s = (stored ?? '').trim();
  if (!s) return null;
  if (s.toLowerCase().startsWith(LICHESS)) {
    const name = s.slice(LICHESS.length).trim();
    return name ? { site: 'lichess', name } : null;
  }
  return { site: 'chess.com', name: s };
}

export function storedName(site: GamesSite, name: string): string {
  const n = name.trim();
  return site === 'lichess' ? `${LICHESS}${n}` : n;
}

export const SITE_LABEL: Record<GamesSite, string> = { 'chess.com': 'Chess.com', lichess: 'Lichess' };

/** "Chess.com" or "Lichess" for the stored value; Chess.com when nothing is linked. */
export function siteLabelOf(stored: string | null | undefined): string {
  return SITE_LABEL[linkedAccount(stored)?.site ?? 'chess.com'];
}

/** The address of the player's profile on their site. */
export function profileUrl(account: LinkedAccount): string {
  return account.site === 'lichess'
    ? `https://lichess.org/@/${encodeURIComponent(account.name)}`
    : `https://www.chess.com/member/${encodeURIComponent(account.name)}`;
}
