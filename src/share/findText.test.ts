import { describe, expect, it } from 'vitest';
import { findText } from './findText';

describe('the text that sends a position on', () => {
  it('one mark per move found, then the link', () => {
    expect(findText(['hit', 'help', 'miss'], 'https://x.test/#/try/a/b/c')).toBe('Chess Trainer · Find the move\n🟩🟨⬛\nhttps://x.test/#/try/a/b/c');
  });
  it('says nothing about the moves themselves', () => {
    const text = findText(['hit'], 'https://x.test/');
    expect(text).not.toMatch(/[a-h][1-8]/);
  });
});
