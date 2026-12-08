/**
 * The books the lessons quote are Project Gutenberg e-texts, which write italics as _words_
 * and a dash as "--". They are shown as printed: italics in italics, the dash as a dash
 * (owner's flag of 4 December: "_Check and Checkmate._--The King is said to be in _check_"
 * on the screen). The stored text is left as it is: each paragraph is found word for word in
 * its source.
 */
export interface BookRun {
  text: string;
  em: boolean;
}

/** An underscore that opens a word and one that closes it, with something between. */
const ITALIC = /(?<![\p{L}\p{N}])_(?=\S)([^_]*?\S)_(?![\p{L}\p{N}])/gu;

export function bookRuns(text: string): BookRun[] {
  const s = text.replace(/--/g, '—');
  const out: BookRun[] = [];
  let last = 0;
  for (const m of s.matchAll(ITALIC)) {
    if (m.index > last) out.push({ text: s.slice(last, m.index), em: false });
    out.push({ text: m[1]!, em: true });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last), em: false });
  return out;
}
