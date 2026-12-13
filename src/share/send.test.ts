import { describe, expect, it } from 'vitest';
import { sendDay } from './send';

const file = new File([new Uint8Array([1])], 'day.png', { type: 'image/png' });
const TEXT = 'Chess Trainer · Dec 8\n🟩 review';

describe("sending the day's card", () => {
  it('sends the picture and the text where files can be shared', async () => {
    const sent: ShareData[] = [];
    const how = await sendDay({ canShare: (d) => !!d.files, share: async (d) => void sent.push(d) }, { text: TEXT, file });
    expect(how).toBe('shared-image');
    expect(sent).toEqual([{ title: 'Chess Trainer', text: TEXT, files: [file] }]);
  });
  it('sends the text where files cannot be shared, or the picture is not ready', async () => {
    const sent: ShareData[] = [];
    const nav = { canShare: (d: ShareData) => !d.files, share: async (d: ShareData) => void sent.push(d) };
    expect(await sendDay(nav, { text: TEXT, file })).toBe('shared-text');
    expect(await sendDay(nav, { text: TEXT, file: null })).toBe('shared-text');
    expect(sent).toEqual([{ title: 'Chess Trainer', text: TEXT }, { title: 'Chess Trainer', text: TEXT }]);
  });
  it('copies the text where there is no share sheet', async () => {
    const copied: string[] = [];
    expect(await sendDay({ clipboard: { writeText: async (t) => void copied.push(t) } }, { text: TEXT, file })).toBe('copied');
    expect(copied).toEqual([TEXT]);
  });
  it('a dismissed sheet is nothing done, and nothing is copied', async () => {
    const copied: string[] = [];
    const nav = {
      canShare: () => true,
      share: async () => { throw new DOMException('dismissed', 'AbortError'); },
      clipboard: { writeText: async (t: string) => void copied.push(t) },
    };
    expect(await sendDay(nav, { text: TEXT, file })).toBe('cancelled');
    expect(copied).toEqual([]);
  });
  it('falls back to the text when sending the picture fails for another reason', async () => {
    const sent: ShareData[] = [];
    let first = true;
    const nav = {
      canShare: () => true,
      share: async (d: ShareData) => {
        if (first) { first = false; throw new DOMException('no', 'NotAllowedError'); }
        sent.push(d);
      },
    };
    expect(await sendDay(nav, { text: TEXT, file })).toBe('shared-text');
    expect(sent).toEqual([{ title: 'Chess Trainer', text: TEXT }]);
  });
  it('says so when nothing can be done', async () => {
    expect(await sendDay({}, { text: TEXT })).toBe('failed');
  });
});
