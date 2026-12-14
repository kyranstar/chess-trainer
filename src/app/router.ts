import { useEffect, useRef, useState } from 'react';

export interface Route {
  parts: string[];
  query: URLSearchParams;
}

const parse = (): Route => parseHash(window.location.hash);

/** The route an address's hash holds. */
export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#\/?/, '');
  const [path = '', qs = ''] = raw.split('?');
  // A part with a broken escape ("%E0") is kept as it was typed: it matches no route, and the app
  // does not stop on an error screen that a reload brings back.
  const decode = (p: string) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  };
  return { parts: path.split('/').filter(Boolean).map(decode), query: new URLSearchParams(qs) };
}

export function useRoute(): Route {
  const initial = useRef(window.location.hash);
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => {
      setRoute(parse());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    // The address may have changed between the first render and this moment (the app opens
    // behind a sign-in or the tour; a link followed just then would otherwise be missed).
    if (window.location.hash !== initial.current) setRoute(parse());
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function href(path: string, query?: Record<string, string>): string {
  const qs = query ? `?${new URLSearchParams(query).toString()}` : '';
  return `#/${path}${qs}`;
}

export function go(path: string, query?: Record<string, string>): void {
  window.location.hash = href(path, query).slice(1);
}
