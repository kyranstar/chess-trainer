// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseHash } from './router';

describe('the route in the address', () => {
  it('reads the parts and the query', () => {
    expect(parseHash('#/try/a%20b/c?x=1')).toMatchObject({ parts: ['try', 'a b', 'c'] });
    expect(parseHash('#/try/a/c?x=1').query.get('x')).toBe('1');
  });

  it('keeps a part with a broken escape as typed, so a bad link cannot leave the app on an error screen', () => {
    expect(parseHash('#/try/%E0/x/y').parts).toEqual(['try', '%E0', 'x', 'y']);
  });
});
