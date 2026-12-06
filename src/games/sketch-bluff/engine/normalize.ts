import type { BilingualText } from '../types';

export const MAX_TITLE_LENGTH = 60;

/** Tidy a typed title so every option on the board reads the same way. */
export function tidyTitle(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?,;:]+$/u, '')
    .slice(0, MAX_TITLE_LENGTH)
    .toLocaleLowerCase('en');
}

/** Comparison key: lower case, letters and digits only. Hebrew niqqud and geresh are dropped. */
export function matchKey(text: string): string {
  return text
    .toLocaleLowerCase('en')
    .normalize('NFKD')
    .replace(/[֑-ׇ]/g, '')
    .trim()
    .replace(/^(a|an|the)\s+/u, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/** True when two titles say the same thing in either language. */
export function sameTitle(a: BilingualText, b: BilingualText): boolean {
  const aEn = matchKey(a.en);
  const aHe = matchKey(a.he);
  const bEn = matchKey(b.en);
  const bHe = matchKey(b.he);
  return (aEn !== '' && aEn === bEn) || (aHe !== '' && aHe === bHe);
}
