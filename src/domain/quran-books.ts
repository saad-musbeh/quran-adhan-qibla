import { readVerseBookmarks } from './quran-bookmarks.ts';
import { LAST_READER_PAGE, MUSHAF_PAGE_COUNT } from '../data/page-count.ts';
import { calendarDate } from './prayer-calendar.ts';

export type ReadingPlan = { target:number; completed:Record<string,string> };

function validPage(page:number) {
  return Number.isInteger(page) && page>=1 && page<=MUSHAF_PAGE_COUNT;
}
function readPlan(plan:ReadingPlan|undefined):ReadingPlan|undefined {
  if (!plan || !validPage(plan.target) || !plan.completed || typeof plan.completed!=='object') return;
  const completed:Record<string,string>={};
  for(const [page,day] of Object.entries(plan.completed)){
    if(validPage(Number(page)) && String(Number(page))===page && typeof day==='string' && /^\d{4}-\d{1,2}-\d{1,2}$/.test(day)) completed[page]=day;
  }
  return {target:plan.target,completed};
}

export function toggleRead(plan:ReadingPlan,page:number,now:Date):ReadingPlan {
  if(!validPage(page)) return plan;
  const completed={...plan.completed};
  if(completed[page]) delete completed[page];
  else completed[page]=calendarDate(now).join('-');
  return {...plan,completed};
}

export function readingProgress(plan:ReadingPlan,now:Date) {
  const dates=Object.values(plan.completed), day=calendarDate(now).join('-');
  const today=dates.filter(value=>value===day).length;
  let next=1;
  while(plan.completed[next]) next++;
  return {today,total:dates.length,next:validPage(next)?next:null};
}


export type QuranBook = { id: string; name: string; page: number; bookmarks: number[]; verseBookmarks: string[]; recent?: true; plan?: ReadingPlan };
export const QURAN_BOOKS_KEY = 'quran.reader.books.v1';
export const LEGACY_QURAN_KEYS = ['quran.reader.lastPage', 'quran.reader.bookmarks', 'quran.reader.verseBookmarks'] as const;
export const MAX_QURAN_BOOKS = 6;

function createBook(id: string): QuranBook {
  return { id, name: '', page: 1, bookmarks: [], verseBookmarks: [] };
}

export function createQuranBooks(): QuranBook[] {
  return [createBook('book-1')];
}

export function addQuranBook(books: QuranBook[]): QuranBook[] {
  if (books.length >= MAX_QURAN_BOOKS) return books;
  const id = Array.from({ length: MAX_QURAN_BOOKS }, (_, i) => `book-${i + 1}`).find(id => !books.some(book => book.id === id));
  return id ? [...books, createBook(id)] : books;
}

/** Move the pre-library reader into book 1, retaining the original keys. */
export function readLegacyQuranBooks(page: string | null, bookmarks: string | null, verseBookmarks: string | null): QuranBook[] {
  const parse = (raw: string | null): unknown => {
    try { return JSON.parse(raw ?? 'null'); } catch { return null; }
  };
  return readQuranBooks(JSON.stringify([{ ...createQuranBooks()[0], page: Number(page), bookmarks: parse(bookmarks), verseBookmarks: parse(verseBookmarks) }]));
}

export function readQuranBooks(json: string | null): QuranBook[] {
  const defaults = createQuranBooks();
  try {
    const value: unknown = JSON.parse(json ?? 'null');
    if (!Array.isArray(value)) return defaults;
    const seen = new Set<string>();
    // Keep the shelf order stable, including when older saved IDs have gaps.
    const restored = value.flatMap(saved => {
      if (!saved || typeof saved !== 'object' || !/^book-[1-6]$/.test(saved.id) || seen.has(saved.id)) return [];
      seen.add(saved.id);
      const book = createBook(saved.id);
      const plan=readPlan(saved.plan);
      return [{
        ...book,
        ...(saved.recent===true?{recent:true as const}:{}),
        ...(plan?{plan}:{}),
        name: typeof saved.name === 'string' ? saved.name.trim().slice(0, 40) : '',
        page: Number.isInteger(saved.page) && saved.page >= 1 && saved.page <= LAST_READER_PAGE ? saved.page : 1,
        bookmarks: Array.isArray(saved.bookmarks) ? [...new Set<number>(saved.bookmarks.filter((n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= LAST_READER_PAGE))].sort((a, b) => a - b) : [],
        verseBookmarks: readVerseBookmarks(JSON.stringify(saved.verseBookmarks)),
      }];
    });
    return restored.length ? restored : defaults;
  } catch { return defaults; }
}

export function selectBook(books:QuranBook[],id:string) {
  if (!books.some(book=>book.id===id)) return books;
  return books.map(book=>{
    const updated={...book};
    if(book.id===id) updated.recent=true;
    else delete updated.recent;
    return updated;
  });
}

export function readingBackup(books:QuranBook[], now:Date) {
  return JSON.stringify({version:1,created:now.toISOString(),books});
}

// Do not let the ordinary first-launch fallback replace a shelf on a damaged restore.
export function parseBackup(raw:string|null) {
  if(!raw) throw new Error('Missing backup');
  const data=JSON.parse(raw);
  if(data?.version!==1 || typeof data.created!=='string' || !Number.isFinite(Date.parse(data.created))
    || !Array.isArray(data.books) || !data.books.length) throw new Error('Invalid backup');
  const books=readQuranBooks(JSON.stringify(data.books));
  const stable=(v:unknown):unknown=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?
    Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([key,val])=>[key,stable(val)])):v;
  if(JSON.stringify(stable(data.books))!==JSON.stringify(stable(books))) throw new Error('Damaged backup');
  return {books,created:new Date(data.created)};
}
