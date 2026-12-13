// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { RunDots } from './Stage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('the run dots for a screen reader (ADR-096)', () => {
  it('are an image whose name is the count, so the label is read', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<RunDots done={2} total={8} />));
    const dots = host.querySelector('[data-testid="run-progress"]')!;
    expect(dots.getAttribute('role')).toBe('img');
    expect(dots.getAttribute('aria-label')).toBe('3 of 8');
    await act(async () => root.render(<RunDots done={8} total={8} />));
    expect(dots.getAttribute('aria-label')).toBe('8 of 8 done');
    await act(async () => root.unmount());
    host.remove();
  });
});
