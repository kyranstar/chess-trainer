import { useEffect, useRef, useState } from 'react';

export interface Route {
  parts: string[];
  query: URLSearchParams;
}

function parse(): Route {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [path = '', qs = ''] = raw.split('?');
  return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(qs) };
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
