import type {ReciterId} from '../data/reciters.ts';
export type AudioDownload = {reciter: string; surah: number; bytes: number; verses: number; total: number; complete: boolean};

export function summarizeAudioDownload(reciter: string, surah: number, total: number, files: readonly {name: string; size: number}[]): AudioDownload {
  const verses = new Map<number, number>();
  const continuousBytes = files.find(file => file.name === 'surah.mp3' && Number.isFinite(file.size) && file.size > 0)?.size ?? 0;
  for (const file of files) {
    const match = /^(\d{3})(\d{3})\.mp3$/.exec(file.name);
    if (!match || Number(match[1]) !== surah || !Number.isFinite(file.size) || file.size <= 0) continue;
    const verse = Number(match[2]);
    if (verse >= 1 && verse <= total) verses.set(verse, file.size);
  }
  return {reciter, surah, bytes:continuousBytes + [...verses.values()].reduce((a,b)=>a+b,0), verses:verses.size, total, complete:verses.size === total && continuousBytes > 0};
}

// Metadata sampled 2026-12-19. See docs/QURAN-AUDIO.md for sources and assumptions.
// EveryAyah archive, continuous recordings for surahs 18, 36 and 1, in bytes.
const sizes:Record<ReciterId,number[]> = {
  husary: [2473661710, 45935480, 22915958, 935074],
  ghamdi: [446662812, 21097312, 9493301, 577295],
  alafasy: [1707811817, 31938492, 16963851, 837734],
  sudais: [612152391, 23794568, 12718649, 584094],
  abdulbasit: [2703478666, 9328349, 3488414, 188417],
  minshawi: [1667534510, 33646454, 15251650, 840426],
  shuraym: [1055115403, 20585170, 9884159, 613096],
  maher: [1212901732, 11170388, 5602543, 330623],
  ajamy: [1561278696, 32471749, 16170295, 880306],
  hudhaify: [1733755052, 15160433, 8464563, 513430],
  basfar: [2581600489, 28786348, 13509104, 799836],
  fares: [622879357, 32583605, 16419556, 889291],
  dossary: [1503371701, 27902951, 14662002, 774896],
  qatami: [1181572090, 22174167, 11608368, 483656],
  qasim: [1773628866, 17123636, 8149723, 691288],
  budair: [1311659223, 58415514, 33671507, 2222041],
  rifai: [2154664127, 27671284, 13831399, 791078],
  jibreel: [1500630322, 28281059, 14742106, 746717],
  jaber: [734566880, 41770883, 18715210, 1379102],
  shaatree: [1431225194, 29297848, 12428180, 1012463],
};
// Whitespace-separated tokens per surah, derived from the bundled display edition.
const weights = [29, 6607, 3697, 4013, 3014, 3298, 3530, 1312, 2667, 1958, 2054, 1894, 929, 885, 664, 1963, 1642, 1653, 1002, 1391, 1231, 1351, 1087, 1412, 929, 1351, 1207, 1512, 1042, 868, 582, 390, 1368, 939, 841, 749, 877, 772, 1254, 1289, 838, 932, 864, 364, 512, 674, 567, 600, 376, 389, 371, 324, 372, 350, 354, 380, 617, 513, 476, 373, 233, 184, 194, 263, 311, 263, 348, 307, 262, 222, 229, 292, 213, 264, 165, 250, 182, 176, 180, 133, 104, 81, 172, 108, 111, 61, 73, 92, 139, 82, 54, 71, 40, 27, 34, 73, 30, 98, 36, 41, 36, 28, 14, 34, 23, 17, 25, 10, 26, 20, 23, 15, 23, 20];
const totalWeight=weights.reduce((sum,n)=>sum+n,0);

export function estimatedDownloadBytes(voice:ReciterId,saved:readonly AudioDownload[],surah?:number) {
  const [archive,kahf,yasin,fatiha]=sizes[voice];
  const bySurah=new Map(saved.filter(item=>item.reciter===voice).map(item=>[item.surah,item]));
  const rate=(kahf+yasin)/(weights[17]+weights[35]);
  function remaining(n:number){
    const local=bySurah.get(n);
    if(local?.complete)return 0;
    const continuous=n===1?fatiha:weights[n-1]*rate;
    const verses=archive*weights[n-1]/totalWeight;
    // A partial entry may already exceed its estimate. Never label it complete.
    return Math.max(1,Math.round(continuous+verses)-(local?.bytes??0));
  }
  return surah===undefined?weights.reduce((sum,_,index)=>sum+remaining(index+1),0):remaining(surah);
}
