import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { type QuranBook, createQuranBooks, readQuranBooks, readLegacyQuranBooks, LEGACY_QURAN_KEYS, QURAN_BOOKS_KEY } from './domain/quran-books';

/** A failed read must never turn the initial empty shelf into a storage write. */
export function useQuranBooks() {
  const [books, setBooks] = useState(createQuranBooks);
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const writes = useRef(Promise.resolve());
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  useEffect(() => {
    let alive = true;
    setLoadFailed(false);
    void (async () => {
      const json = await AsyncStorage.getItem(QURAN_BOOKS_KEY);
      // A stored library takes precedence over pre-library reading data.
      let restored;
      if (json !== null) restored = readQuranBooks(json);
      else {
        const legacy = await AsyncStorage.multiGet([...LEGACY_QURAN_KEYS]);
        restored = readLegacyQuranBooks(legacy[0][1], legacy[1][1], legacy[2][1]);
      }
      if (!alive) return;
      setBooks(restored);
      setReady(true);
    })().catch(() => { if (alive) setLoadFailed(true); });
    return () => { alive = false; };
  }, [attempt]);
  const persist = useCallback((shelf:QuranBook[])=>{
    const json = JSON.stringify(shelf);
    writes.current = writes.current.catch(() => undefined).then(() => AsyncStorage.setItem(QURAN_BOOKS_KEY, json));
    return writes.current;
  },[]);
  const restoredRef=useRef<QuranBook[]|null>(null);
  const restore = async (shelf:QuranBook[])=>{
    await persist(shelf);
    restoredRef.current=shelf;
    setBooks(shelf);
  };
  const [saveFailed,setSaveFailed]=useState(false);
  useEffect(() => {
    if (!ready) return;
    if(restoredRef.current===books){setSaveFailed(false);return;}
    let active=true;
    void persist(books).then(()=>{if(active)setSaveFailed(false);},()=>{if(active)setSaveFailed(true);});
    return ()=>{active=false;};
  }, [books, ready]);
  return { books, setBooks, restore, saveFailed, ready, loadFailed, retry };
}
