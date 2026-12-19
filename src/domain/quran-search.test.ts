import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { normalizeQuranSearch, createVerseSearch, matchingSurahs } from './quran-search.ts';

globalThis.require = createRequire(import.meta.url);
const { surahs, allVerses } = await import('./quran.ts');
const verses=allVerses();
const simple = globalThis.require('../data/quran-search.json').text;
const search = createVerseSearch(verses, simple);

test('ordinary spellings find original verified ayahs once, in corpus order', () => {
  assert.equal(simple.length, verses.length);
  assert.equal(normalizeQuranSearch('بِسْمِ اللَّهِ'), 'بسم الله');
  assert.equal(normalizeQuranSearch(' أ إ آ ٱ ى ة '), 'ا ا ا ا ي ه');
  assert.equal(search('الرحمن الرحيم').length, 6);
  assert.equal(search('الكتاب').length, 162);
  assert.equal(search('العالمين')[0], verses[1]);
  assert.equal(search('السماوات').length, 183);
  assert.equal(search(verses[0].text)[0], verses[0]);
  assert.equal(search('الحمد لله').length, 23);
  assert.equal(search('الله').length, 1746);
  assert.deepEqual(search('  '), []);
  assert.deepEqual(search('not-a-verse'), []);
});

test('surah names do not flood text results and numbers accept localized digits', () => {
  assert.deepEqual(matchingSurahs('opening', surahs).map(s=>s.number), [1]);
  assert.deepEqual(matchingSurahs('الإخلاص', surahs).map(s=>s.number), [112]);
  assert.equal(search('يوسف').length, 26);
  assert.equal(search('opening').length, 0);
  assert.deepEqual(search('١'), search('1'));
  assert.equal(search('۲۵۵')[0].surah, 2);
});

test('index batches keep the same global IDs across the fortieth result',()=>{
  const expected=search('الكتاب');
  const batched=[];
  for(let i=0;i<verses.length;i+=64)batched.push(...createVerseSearch(verses.slice(i,i+64),simple)('الكتاب'));
  assert.equal(batched[40],expected[40]);
  assert.deepEqual(batched,expected);
});
