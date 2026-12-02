import { describe, expect, it } from 'vitest';
import { defaultLength } from './firstDay';

describe('how long a session is offered', () => {
  it('a new person is offered ten minutes', () => {
    expect(defaultLength({ finishedSessions: 0, role: 'member', chosen: undefined })).toBe(10);
  });
  it('the owner and a build without accounts are offered fifteen (it was thirty: his unfinished days were all thirty-minute days, ADR-070)', () => {
    expect(defaultLength({ finishedSessions: 0, role: 'admin', chosen: undefined })).toBe(15);
    expect(defaultLength({ finishedSessions: 0, role: 'local', chosen: undefined })).toBe(15);
    expect(defaultLength({ finishedSessions: 9, role: 'admin', chosen: 30 })).toBe(30); // a longer day he chose is kept
    expect(defaultLength({ finishedSessions: 0, role: 'admin', chosen: 15 })).toBe(15);
  });
  it('a length chosen is kept, on the first day too', () => {
    expect(defaultLength({ finishedSessions: 0, role: 'member', chosen: 20 })).toBe(20);
    expect(defaultLength({ finishedSessions: 3, role: 'member', chosen: 45 })).toBe(45);
    expect(defaultLength({ finishedSessions: 3, role: 'admin', chosen: 10 })).toBe(10);
  });
  it('ten stays the offer on later days until the person chooses a length: the tour said "Ten minutes a day"', () => {
    expect(defaultLength({ finishedSessions: 1, role: 'member', chosen: undefined })).toBe(10);
    expect(defaultLength({ finishedSessions: 40, role: 'member', chosen: undefined })).toBe(10);
  });
  it('a stored length that is not one of the offered ones is ignored', () => {
    expect(defaultLength({ finishedSessions: 0, role: 'member', chosen: 17 })).toBe(10);
    expect(defaultLength({ finishedSessions: 2, role: 'member', chosen: 0 })).toBe(10);
    expect(defaultLength({ finishedSessions: 2, role: 'admin', chosen: 0 })).toBe(15);
  });
});
