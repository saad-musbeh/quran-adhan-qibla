import { parseLocalizedInteger } from './localized-number.ts';
import type { Surah, Verse } from './quran';

const ARABIC_MARKS = /[\u0640\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;

export function normalizeQuranSearch(value: string): string {
  return value.toLocaleLowerCase().normalize('NFKC').replace(ARABIC_MARKS, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim().replace(/\s+/g, ' ');
}


export function matchingSurahs(query: string, surahs: readonly Surah[]) {
  const needle = normalizeQuranSearch(query);
  const number = parseLocalizedInteger(query);
  return surahs.filter(s => number === s.number ||
    normalizeQuranSearch([s.arabicName, s.englishName, s.transliteration].join(' ')).includes(needle));
}

// Keep search keys only while the picker is open. Return the displayed edition.
export function createVerseSearch(verses: readonly Verse[], simple: readonly string[]) {
  const keys = verses.map(v => [normalizeQuranSearch(v.text), normalizeQuranSearch(simple[v.globalNumber - 1])]);
  return (query: string) => {
    const needle = normalizeQuranSearch(query);
    if (!needle) return [];
    const number = parseLocalizedInteger(query);
    return verses.filter((v,i) => number !== null ? v.number === number :
      keys[i][0].includes(needle) || keys[i][1].includes(needle));
  };
}
