/**
 * What a shared link shows (ADR-066): the tags a chat app or a social site reads to draw a
 * preview. They need absolute addresses, so they are added only to a build that knows where
 * it is published (`VITE_PUBLIC_URL`, set by scripts/deploy-pages.sh); see vite.config.ts.
 */
export const APP_DESCRIPTION = 'Ten minutes of chess a day: a short lesson, positions to solve, and a check on what stuck. Free, works offline.';

export interface HeadTag { tag: 'meta'; attrs: Record<string, string>; injectTo: 'head' }

export function socialTags(publicUrl: string | undefined): HeadTag[] {
  if (!publicUrl) return [];
  const base = publicUrl.endsWith('/') ? publicUrl : `${publicUrl}/`;
  const og = (property: string, content: string): HeadTag => ({ tag: 'meta', attrs: { property, content }, injectTo: 'head' });
  const named = (name: string, content: string): HeadTag => ({ tag: 'meta', attrs: { name, content }, injectTo: 'head' });
  return [
    og('og:type', 'website'), og('og:site_name', 'Chess Trainer'), og('og:title', 'Chess Trainer'), og('og:description', APP_DESCRIPTION),
    og('og:url', base), og('og:image', `${base}share.png`), og('og:image:width', '1200'), og('og:image:height', '630'),
    og('og:image:alt', 'Chess Trainer: a chess position on a green and buff board'),
    named('twitter:card', 'summary_large_image'), named('twitter:title', 'Chess Trainer'), named('twitter:description', APP_DESCRIPTION), named('twitter:image', `${base}share.png`),
  ];
}
