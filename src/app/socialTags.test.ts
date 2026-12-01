import { describe, expect, it } from 'vitest';
import { APP_DESCRIPTION, socialTags } from './socialTags';

describe('what a shared link shows', () => {
  it('nothing extra in a build with no published address', () => {
    expect(socialTags(undefined)).toEqual([]);
    expect(socialTags('')).toEqual([]);
  });
  it('a title, the sentence, the address and a picture at an absolute address', () => {
    const tags = socialTags('https://example.github.io/chess-trainer/');
    const of = (key: string) => tags.find((t) => t.attrs.property === key || t.attrs.name === key)?.attrs.content;
    expect(of('og:title')).toBe('Chess Trainer');
    expect(of('og:description')).toBe(APP_DESCRIPTION);
    expect(of('og:url')).toBe('https://example.github.io/chess-trainer/');
    expect(of('og:image')).toBe('https://example.github.io/chess-trainer/share.png');
    expect(of('og:image:width')).toBe('1200');
    expect(of('og:image:height')).toBe('630');
    expect(of('twitter:card')).toBe('summary_large_image');
    expect(tags.every((t) => t.tag === 'meta' && t.injectTo === 'head')).toBe(true);
  });
  it('an address given without its last slash still gives a right picture address', () => {
    const tags = socialTags('https://example.github.io/chess-trainer');
    expect(tags.find((t) => t.attrs.property === 'og:image')!.attrs.content).toBe('https://example.github.io/chess-trainer/share.png');
  });
  it('the sentence says what the app is to someone who has never seen it', () => {
    expect(APP_DESCRIPTION).toMatch(/chess/i);
    expect(APP_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });
});

describe('the page itself', () => {
  it('carries the same sentence and no longer asks search engines to stay away', async () => {
    const { readFileSync } = await import('node:fs');
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain(`<meta name="description" content="${APP_DESCRIPTION}" />`);
    expect(html).not.toContain('noindex');
  });
});
