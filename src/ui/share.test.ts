import { describe, expect, it } from 'vitest';
import { SHARE_TEXT, shareApp, shareUrl } from './Share';

describe('the address that is shared', () => {
  it('is the published address when one is built in', () => {
    expect(shareUrl('https://example.github.io/chess-trainer/', { origin: 'http://localhost:4173', pathname: '/' })).toBe('https://example.github.io/chess-trainer/');
  });
  it('is otherwise this page\'s own, without the place inside the app', () => {
    expect(shareUrl(undefined, { origin: 'http://localhost:4173', pathname: '/chess-trainer/' })).toBe('http://localhost:4173/chess-trainer/');
    expect(shareUrl('', { origin: 'http://localhost:4173', pathname: '/' })).toBe('http://localhost:4173/');
  });
});

describe('sharing the app', () => {
  const URL_ = 'https://example.github.io/chess-trainer/';
  it('uses the share sheet where there is one', async () => {
    const shared: unknown[] = [];
    const copied: string[] = [];
    const nav = { share: async (d: unknown) => void shared.push(d), clipboard: { writeText: async (t: string) => void copied.push(t) } };
    expect(await shareApp(nav as never, URL_)).toBe('shared');
    expect(shared).toEqual([{ title: 'Chess Trainer', text: SHARE_TEXT, url: URL_ }]);
    expect(copied).toEqual([]);
  });
  it('copies the link where there is no share sheet', async () => {
    const copied: string[] = [];
    expect(await shareApp({ clipboard: { writeText: async (t: string) => void copied.push(t) } } as never, URL_)).toBe('copied');
    expect(copied).toEqual([URL_]);
  });
  it('a share sheet that was dismissed is nothing done, and nothing is copied behind the person\'s back', async () => {
    const copied: string[] = [];
    const nav = {
      share: async () => {
        throw new DOMException('dismissed', 'AbortError');
      },
      clipboard: { writeText: async (t: string) => void copied.push(t) },
    };
    expect(await shareApp(nav as never, URL_)).toBe('cancelled');
    expect(copied).toEqual([]);
  });
  it('a share sheet that fails for another reason falls back to copying', async () => {
    const copied: string[] = [];
    const nav = {
      share: async () => {
        throw new DOMException('not allowed', 'NotAllowedError');
      },
      clipboard: { writeText: async (t: string) => void copied.push(t) },
    };
    expect(await shareApp(nav as never, URL_)).toBe('copied');
    expect(copied).toEqual([URL_]);
  });
  it('with neither, it says it failed', async () => {
    expect(await shareApp({} as never, URL_)).toBe('failed');
    expect(await shareApp({ clipboard: { writeText: async () => { throw new Error('denied'); } } } as never, URL_)).toBe('failed');
  });
});
