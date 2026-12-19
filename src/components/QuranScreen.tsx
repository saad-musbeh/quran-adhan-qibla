import { Pressable as NativePressable } from 'react-native';
import { Pressable } from './Pressable';
import { useQuranAudioTiming } from '../quran-audio-context';
import { Text, TextInput, textScaleForSize, useTextScale } from '../text-size';
import { ReaderNumberEntry } from './ReaderNumberEntry';
import { bilingual, localizeCopy, isRTL, localeFor, type Language } from '../i18n';
import { useReaderStyles } from '../quran-theme-context';
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, BackHandler, Modal, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { getSurah, getVerse, surahs, allVerses, type Verse } from '../domain/quran';
import { parseLocalizedInteger } from '../domain/localized-number';
import { normalizeQuranSearch, matchingSurahs, createVerseSearch } from '../domain/quran-search';
import { mushafSpreadPages } from '../domain/mushaf-page-turns';
import { MushafPageView } from './MushafPageView';
import { TafsirSheet } from './TafsirSheet';
import { RepeatRangeSheet } from './RepeatRangeSheet';
import { VerseRangeIcon } from './VerseRangeIcon';
import { useVerseLoopPicker } from '../use-verse-loop-picker';
import { DownloadManager } from './DownloadManager';
import { useTafsirLibrary } from '../use-tafsir-library';
import { verseFromFields, printedPageVerses, chapterNames, juzArabic } from '../domain/quran-reader';
import { toggleRead, type QuranBook } from '../domain/quran-books';
import { MUSHAF_PAGE_ASSETS } from '../data/mushaf-assets';
import { getMushafPageVerses, getMushafVersePage, KHATM_DUA_PAGE, LAST_READER_PAGE } from '../data/mushaf';
import { RECITERS, type QuranAudioController } from '../use-quran-audio';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import Ionicons from '@expo/vector-icons/Ionicons';

export type QuranReaderSettings = { fontSize: number; nightMode: boolean };
type Props = { headerHeight?: number; tafsirLibrary: ReturnType<typeof useTafsirLibrary>; book: QuranBook; onBookChange:(change:(book:QuranBook)=>QuranBook)=>void; onCloseBook:()=>void; active?: boolean; language: Language; audio: QuranAudioController; settings: QuranReaderSettings; onReadingChromeChange?:(visible:boolean)=>void };
type Picker = 'surah' | 'search' | 'bookmarks' | null;
const PAGE_COUNT = 604;
// 6% side margins and an 84% artwork height keep the 345 × 550 source
// calligraphy proportions while using more of the available reading area.
const READER_PAGE_ASPECT = 0.60;
const labels = {
  ar: { page:'الصفحة', pagePart:'الجزء المعروض', previous:'السابق', next:'التالي', previousPage:'الصفحة السابقة', nextPage:'الصفحة التالية', khatmDua:'دعاء ختم القرآن', bookmark:'إضافة إشارة مرجعية', saved:'إزالة الإشارة المرجعية', openBook:'فتح المصحف', bookTitle:'قراءة المصحف', surah:'السورة', juz:'الجزء', search:'بحث في القرآن', bookmarks:'الإشارات المرجعية', close:'إغلاق', choose:'اختر', empty:'لا توجد نتائج', play:'تشغيل', pause:'إيقاف مؤقت', audioControls:'أدوات التلاوة', prevVerse:'الآية السابقة', nextVerse:'الآية التالية', replay:'إعادة الآية', stop:'إيقاف', reciter:'القارئ', speed:'سرعة التلاوة', repeat:'تكرار نطاق الآيات', decreaseFont:'تصغير الخط', increaseFont:'تكبير الخط', night:'الوضع الليلي', downloads:'تنزيل السور للاستماع دون اتصال', download:'تنزيل', delete:'حذف التنزيل', confirmDelete:'هل تريد حذف التسجيل المحفوظ لهذه السورة؟', cancel:'إلغاء التنزيل', online:'التنزيل يحتاج إلى اتصال بالإنترنت.', offline:'لا يوجد اتصال. التنزيلات المحفوظة متاحة دون اتصال.', progress:'التنزيل جارٍ', range:'النطاق: سورة، من آية إلى آية', from:'من', to:'إلى', apply:'تطبيق', clear:'مسح التكرار', listening:'استمع إلى القرآن', unknown:'البيانات الصوتية غير متاحة حالياً', pageOf:'من', invalidRange:'تحقق من رقم السورة ونطاق الآيات.', activeRange:'نطاق التكرار النشط', retry:'إعادة المحاولة', attribution:'نص القرآن: تنزيل — tanzil.net', audioAttribution:'التلاوات الصوتية: EveryAyah', downloadFailed:'تعذر تنزيل السورة.', deleteFailed:'تعذر حذف التنزيل.', playbackFailed:'تعذّر تشغيل التلاوة.', retryConnection:'تحقق من الاتصال وحاول مجدداً.' },
  en: { page:'Page', pagePart:'Displayed part', previous:'Previous part', next:'Next part', previousPage:'Previous page', nextPage:'Next page', khatmDua:'Khatm dua', bookmark:'Bookmark this page', saved:'Remove bookmark', openBook:'Open book reader', bookTitle:'Quran reading', close:'Close', surah:'Surah', juz:'Juz', search:'Search the Quran', bookmarks:'Bookmarks', choose:'Choose', empty:'No results', play:'Play', pause:'Pause', audioControls:'Audio controls', prevVerse:'Previous verse', nextVerse:'Next verse', replay:'Replay verse', stop:'Stop', reciter:'Reciter', speed:'Recitation speed', repeat:'Repeat verse range', decreaseFont:'Decrease text size', increaseFont:'Increase text size', night:'Night reading', downloads:'Download surahs for offline listening', download:'Download', delete:'Delete download', confirmDelete:'Delete the saved audio for this surah?', cancel:'Cancel download', online:'Downloads require an internet connection.', offline:'You are offline. Saved downloads remain available.', progress:'Downloading', range:'Range: surah, from verse to verse', from:'From', to:'To', apply:'Apply', clear:'Clear repeat', listening:'Listen to the Quran', unknown:'Audio data is temporarily unavailable', pageOf:'of', invalidRange:'Check the surah and verse range.', activeRange:'Active repeat range', retry:'Retry', attribution:'Quran text: Tanzil — tanzil.net', audioAttribution:'Recitations: EveryAyah', downloadFailed:'Could not download this surah.', deleteFailed:'Could not delete this download.', playbackFailed:'Could not play this recitation.', retryConnection:'Check your connection and try again.' },
};

export function QuranScreen({headerHeight, tafsirLibrary, book, onBookChange, onCloseBook, active: readerActive = true, language, audio, settings, onReadingChromeChange }: Props) { const {colors,styles}=useReaderStyles(baseStyles);
  const textScale = useTextScale();
  const [quranFontLoaded] = useFonts({ AmiriQuran: require('../../assets/quran/AmiriQuran.ttf') });
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const c = localizeCopy(language, labels); const rtl = isRTL(language);
  const {page,bookmarks,verseBookmarks}=book;
  const setPage=(page:number)=>onBookChange(book=>({...book,page}));
  const setBookmarks=(change:(values:number[])=>number[])=>onBookChange(book=>({...book,bookmarks:change(book.bookmarks)}));
  const setVerseBookmarks=(change:(values:string[])=>string[])=>onBookChange(book=>({...book,verseBookmarks:change(book.verseBookmarks)}));
  const [audioVisible,setAudioVisible]=useState(false);
  const [numberEditing,setNumberEditing]=useState(false);
  const [chromeVisible,setChromeVisible]=useState(false);
  const [lastInteraction, setLastInteraction] = useState(0);
  const [screenReaderEnabled, setScreenReaderEnabled] = useState(false);
  const [readerSize, setReaderSize] = useState({ width: windowWidth, height: windowHeight });
  const [picker, setPicker] = useState<Picker>(null);
  const [query, setQuery] = useState('');
  const [tafsirKey, setTafsirKey] = useState<string | null>(null);
  const loop = useVerseLoopPicker(language,audio);
  const versesOnPage = useMemo(() => printedPageVerses(page), [page]);
  const active = parseVerseKey(audio.currentVerseKey);
  const dark = settings.nightMode;
  useEffect(()=>{if(!readerActive)return;const back=BackHandler.addEventListener('hardwareBackPress',()=>{onCloseBook();return true});return()=>back.remove();},[readerActive,onCloseBook]);
  useEffect(() => { if (!readerActive) setChromeVisible(false); }, [readerActive]);
  useEffect(()=>{if(loop.pickMode)setChromeVisible(false)},[loop.pickMode]);
  useEffect(() => { onReadingChromeChange?.(chromeVisible); }, [chromeVisible, onReadingChromeChange]);
  useEffect(() => { onReadingChromeChange?.(false); return () => onReadingChromeChange?.(false); }, []);
  useEffect(() => {
    let alive = true;
    const update = (enabled: boolean) => { if (alive) { setScreenReaderEnabled(enabled); if (enabled) setChromeVisible(true); } };
    void AccessibilityInfo.isScreenReaderEnabled().then(update);
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', update);
    return () => { alive = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    if (!chromeVisible || screenReaderEnabled || picker || audioVisible || numberEditing || loop.visible) return;
    const timer = setTimeout(() => setChromeVisible(false), 6000);
    return () => clearTimeout(timer);
  }, [chromeVisible, screenReaderEnabled, lastInteraction, picker, audioVisible, numberEditing, loop.visible]);
  useEffect(() => {
    if (readerActive && !loop.pickMode && active && audio.status === 'playing') {
      const playingVerse = getVerse(active.surah, active.verse);
      if (playingVerse) {
        const target = getMushafVersePage(playingVerse.surah, playingVerse.number);
        if (target && !getMushafPageVerses(page).includes(audio.currentVerseKey!)) setPage(target);
      }
    }
  }, [audio.currentVerseKey, audio.status]);
  const toggleVerseBookmark = (key: string) => setVerseBookmarks(values => values.includes(key) ? values.filter(value => value !== key) : [...values, key]);
  const [highlight,setHighlight] = useState<string|null>(null);
  useEffect(()=>{ if (audio.status==='playing' || loop.pickMode) setHighlight(null); },[audio.status,audio.currentVerseKey,loop.pickMode]);
  const go = (n: number) => { setHighlight(null); setPage(Math.min(LAST_READER_PAGE, Math.max(1, n))); };
  const toggleBookmark = (targetPage=page) => setBookmarks(xs => xs.includes(targetPage) ? xs.filter(x => x !== targetPage) : [...xs, targetPage].sort((a,b) => a-b));
  const onSelectVerse = (v: Verse, listen = false) => {
    go(getMushafVersePage(v.surah,v.number) ?? 1);
    if (listen) void audio.playVerse(v.surah, v.number);
    else setHighlight(v.surah + ':' + v.number);
  };
  const setPickerAndReset = (value: Picker) => { setQuery(''); setPicker(value); };
  const spread=readerSize.width>=760&&readerSize.height>=320&&windowWidth>windowHeight;
  const shownPages=mushafSpreadPages(page,spread);
  const firstPage=shownPages[0];
  const firstPageVerses=firstPage===page?versesOnPage:printedPageVerses(firstPage);
  const availablePageWidth = (readerSize.width - (spread ? 20 : 4)) / (spread ? 2 : 1);
  const pageHeight = Math.min(Math.max(0, readerSize.height - 8), availablePageWidth / READER_PAGE_ASPECT);
  const pageWidth = Math.min(availablePageWidth, pageHeight * READER_PAGE_ASPECT);
  const step=spread?2:1;
  const onKhatmPage=page>=KHATM_DUA_PAGE;
  const movePage=(delta:number)=>go(firstPage+delta*(onKhatmPage?1:step));
  return <View testID="quran-reader" style={[styles.immersiveRoot,{backgroundColor:colors.appBackground,paddingTop:headerHeight??Math.max(48,48*textScale)}]} onTouchStart={() => setLastInteraction(Date.now())}>
    <View style={[styles.immersiveSpread,spread&&{flexDirection:'row-reverse',gap:12}]} onLayout={event => {
    const { width, height } = event.nativeEvent.layout;
    setReaderSize(current => current.width === width && current.height === height ? current : { width, height });
    }}>
      <View style={[styles.immersivePaperFrame, { width: pageWidth*(onKhatmPage?1:(spread?2:1)), height: pageHeight }]}>
        <MushafPageView theme={colors} {...loopPageProps(loop,audio)} zoom={textScaleForSize(settings.fontSize)} pageStep={step} page={firstPage} asset={MUSHAF_PAGE_ASSETS[firstPage]} verses={firstPageVerses} surahNames={chapterNames(firstPageVerses)} juzName={juzArabic(firstPageVerses[0]?.juz??1)} language={language} dark={dark} activeKey={highlight ?? audio.currentVerseKey} bookmarkedKeys={verseBookmarks} onTafsirVerse={key=>{tafsirLibrary.openLibrary();setChromeVisible(false);setTafsirKey(key);}} onBookmarkVerse={toggleVerseBookmark} onTap={()=>{if(!loop.pickMode)setChromeVisible(value=>!value)}} onPlayVerse={key=>playKey(audio,key)} onPageSwipe={(_delta,target)=>{go(target);setChromeVisible(false);}}/>
      </View>
    <VerseLoopPrompt loop={loop} language={language}/>
    {chromeVisible&&!loop.pickMode&&<View pointerEvents="box-none" style={styles.chromeLayer}>
      <View style={styles.readerTools}>
      <View style={[styles.immersiveTopControls,rtl&&styles.reverse]}>
        <Pressable accessibilityRole="button" testID="reader-library" accessibilityLabel={bilingual(language,"العودة إلى مكتبتي القرآنية","Back to my Quran library")} style={styles.chromeButton} onPress={onCloseBook}><Ionicons name="library-outline" size={22} color={colors.accent}/></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={c.bookmarks} style={styles.chromeButton} onPress={()=>setPickerAndReset('bookmarks')}><Ionicons name="bookmark-outline" size={23} color={colors.appText}/></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={c.search} style={styles.immersiveSearch} onPress={()=>setPickerAndReset('search')}><Ionicons name="search" size={24} color={colors.accent}/><Text style={[styles.immersiveSearchLabel,rtl&&styles.rtl]}>{c.search}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={c.surah} style={styles.chromeButton} onPress={()=>setPickerAndReset('surah')}><Ionicons name="list" size={24} color={colors.appText}/></Pressable>
        {screenReaderEnabled && <Pressable accessibilityRole="button" accessibilityLabel={bilingual(language, 'إخفاء أدوات القراءة', 'Hide reader tools')} style={styles.chromeButton} onPress={()=>setChromeVisible(false)}><Ionicons name="close" size={22} color={colors.appText}/></Pressable>}
      </View>
      {book.plan&&!onKhatmPage&&<View style={[{flexDirection:'row',flexWrap:'wrap',justifyContent:'center'},rtl&&styles.reverse]}>
        {shownPages.map(n=><Pressable key={n} style={styles.settingChoice} accessibilityRole="checkbox" accessibilityState={{checked:!!book.plan?.completed[n]}}
          onPress={()=>{const now=new Date();onBookChange(b=>b.plan?{...b,plan:toggleRead(b.plan,n,now)}:b);}}>
          <Ionicons size={21} name={book.plan?.completed[n]?'checkbox':'square-outline'} color={colors.accent}/>
          <Text style={styles.note}>{bilingual(language,'قرأت صفحة {n}','Read page {n}',{n:localDigits(n,language)})}</Text>
        </Pressable>)}
      </View>}
      {!onKhatmPage&&<View style={[styles.readerNumberRow,rtl&&styles.reverse]}>
        <ReaderNumberEntry kind="page" value={page} language={language} onNavigate={go} onEditingChange={setNumberEditing}/>
        <ReaderNumberEntry kind="juz" value={versesOnPage[0]?.juz??1} language={language} onNavigate={go} onEditingChange={setNumberEditing}/>
      </View>}
      </View>
      <View style={[styles.immersiveBottomControls,rtl&&styles.reverse]}>
        <Pressable accessibilityRole="button" accessibilityLabel={c.previousPage} disabled={firstPage<=1} style={styles.chromeButton} onPress={()=>movePage(-1)}><Ionicons name={rtl?'chevron-forward':'chevron-back'} size={23} color={colors.appText}/></Pressable>
        <Text testID="reader-page-number" style={styles.chromePageText}>{onKhatmPage?`${c.khatmDua} · ${localDigits(page-KHATM_DUA_PAGE+1,language)}/${localDigits(2,language)}`:`${shownPages.map(number=>localDigits(number,language)).join('–')} / ${localDigits(PAGE_COUNT,language)}`}</Text>
        <Pressable accessibilityRole="button" testID="reader-next-page" accessibilityLabel={c.nextPage} disabled={shownPages[shownPages.length-1]>=LAST_READER_PAGE} style={styles.chromeButton} onPress={()=>movePage(1)}><Ionicons name={rtl?'chevron-back':'chevron-forward'} size={23} color={colors.appText}/></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={c.bookmark} accessibilityState={{selected:bookmarks.includes(page)}} style={styles.chromeButton} onPress={()=>toggleBookmark()}><Ionicons name={bookmarks.includes(page)?'bookmark':'bookmark-outline'} size={22} color={colors.accent}/></Pressable>
      </View>
    </View>}
    </View>
    <ReaderAudioBar language={language} audio={audio} part={versesOnPage} onOpen={()=>setAudioVisible(true)} onRepeat={loop.open}/>
    <ReaderPicker language={language} visible={picker !== null} type={picker} query={query} setQuery={setQuery} quranFontLoaded={quranFontLoaded} onClose={() => setPicker(null)} onChoosePage={go} onChooseSurah={n => go(getMushafVersePage(n,1) ?? 1)} onChooseVerse={onSelectVerse} bookmarks={bookmarks} verseBookmarks={verseBookmarks} onChooseBookmark={v=>go(getMushafVersePage(v.surah,v.number)??1)} onRemoveVerseBookmark={toggleVerseBookmark} />
    <TafsirSheet library={tafsirLibrary} verseKey={tafsirKey} language={language} dark={dark} quranFontLoaded={quranFontLoaded} onClose={()=>setTafsirKey(null)}/>
    <RepeatRangeSheet initialRange={loop.initialRange} onChooseOnPage={loop.beginPicking} visible={loop.visible} language={language} audio={audio} initialVerseKey={audio.currentVerseKey??(versesOnPage[0]?`${versesOnPage[0].surah}:${versesOnPage[0].number}`:null)} onClose={loop.close}/>
    <AudioDock language={language} audio={audio} part={versesOnPage} visible={audioVisible} onClose={()=>setAudioVisible(false)} />

  </View>;
}


function AudioTime({language,testID}:{language:Language;testID:string}) {
 const {styles}=useReaderStyles(baseStyles);
 const {currentTime,duration}=useQuranAudioTiming();
 return <Text testID={testID} style={styles.audioMeta}>{formatTime(currentTime,language)} / {formatTime(duration,language)}</Text>;
}

function ReaderAudioBar({language,audio,part,onOpen,onRepeat}:{language:Language;audio:QuranAudioController;part:readonly Verse[];onOpen:()=>void;onRepeat:()=>void}) {
 const {colors,styles}=useReaderStyles(baseStyles);
 const c=localizeCopy(language,labels), rtl=isRTL(language);
 const current=parseVerseKey(audio.currentVerseKey), shown=(current?getVerse(current.surah,current.verse):audio.fullSurah?getVerse(audio.fullSurah,1):undefined)??part[0];
 const playing=audio.status==='playing'||audio.status==='loading';
 const invoke=(fn:()=>void|Promise<void>)=>{try{void Promise.resolve(fn()).catch(()=>undefined);}catch{/* The controller reports playback errors. */}};
 return <View testID="reader-audio-bar" style={styles.readerAudioBar}>
  <View style={[styles.readerAudioMeta,rtl&&styles.reverse]}>
   <Text testID="reader-audio-reference" numberOfLines={1} style={[styles.audioMeta,styles.flex,rtl&&styles.rtl]}>{audio.error?localizePlaybackError(audio.error,c):audio.status==='loading'?bilingual(language,'جارٍ تحميل التلاوة…','Buffering recitation…'):shown?`${getSurah(shown.surah)?.arabicName}${audio.fullSurah&&!current?'':` · ${localDigits(shown.number,language)}`}`:c.listening}</Text>
   <AudioTime language={language} testID="reader-audio-time"/>
  </View>
  <View style={[styles.audioControls,rtl&&styles.reverse]}>
   <AudioButton compact testID="reader-audio-previous" label={c.prevVerse} icon={rtl?'play-skip-forward':'play-skip-back'} disabled={!current||(!audio.repeatRange&&current.surah===1&&current.verse===1)} onPress={()=>invoke(audio.previousVerse)}/>
   <AudioButton compact testID="reader-audio-replay" label={audio.fullSurah?bilingual(language,'إعادة السورة','Replay surah'):c.replay} icon="refresh" onPress={()=>shown&&invoke(()=>current||audio.fullSurah?audio.replayVerse():audio.playSurah(shown.surah))}/>
   <AudioButton compact testID="reader-audio-play-pause" label={playing?c.pause:audio.status==='error'?c.retry:c.play} icon={playing?'pause':'play'} primary onPress={()=>togglePagePlayback(audio,part)}/>
   <AudioButton compact testID="reader-audio-next" label={c.nextVerse} icon={rtl?'play-skip-back':'play-skip-forward'} disabled={!current} onPress={()=>invoke(audio.nextVerse)}/>
   <AudioButton compact testID="reader-audio-stop" label={c.stop} icon="stop" disabled={!current&&!audio.fullSurah} onPress={audio.stop}/>
   <Pressable accessibilityRole="button" testID="reader-audio-repeat" accessibilityLabel={c.repeat} accessibilityState={{selected:Boolean(audio.repeatRange)}} style={styles.chromeButton} onPress={onRepeat}><VerseRangeIcon color={audio.repeatRange?colors.accent:colors.appText}/></Pressable>
   <Pressable testID="reader-audio-controls" accessibilityRole="button" accessibilityLabel={c.reciter} style={styles.audioCompactReciter} onPress={onOpen}>
    <Ionicons name="mic-outline" size={20} color={colors.accent}/><Text numberOfLines={1} style={styles.audioButtonText}>{c.reciter}</Text><Ionicons name="chevron-down" size={12} color={colors.accent}/>
   </Pressable>
  </View>
 </View>;
}


type VerseLoopController = ReturnType<typeof useVerseLoopPicker>;
function loopPageProps(loop:VerseLoopController,audio:QuranAudioController){
 return {loopPickMode:loop.pickMode,loopStartKey:loop.startKey??(audio.repeatRange?`${audio.repeatRange.surah}:${audio.repeatRange.start}`:null),loopEndKey:loop.startKey?loop.endKey:(audio.repeatRange?`${audio.repeatRange.surah}:${audio.repeatRange.end}`:null),onLoopStart:loop.startAt,onLoopEnd:loop.endAt,onLoopPick:loop.pick};
}
function VerseLoopPrompt({loop,language,book=false}:{loop:VerseLoopController;language:Language;book?:boolean}){ const {colors,styles}=useReaderStyles(baseStyles);
 if(!loop.pickMode)return null;
 const ar=isRTL(language);const first=loop.startKey?.split(':').map(Number);
 const title=bilingual(language, (loop.pickMode==='start'?'اضغط على آية البداية':'اضغط على آية النهاية إن أردت'), (loop.pickMode==='start'?'Tap the starting ayah':'Tap an ending ayah to shorten the loop'));
 return <View style={[styles.loopPrompt,{top:book?64:12}]}>
  <View style={{flex:1,gap:3}}><Text accessibilityLiveRegion="polite" style={[styles.loopPromptText,ar&&styles.rtl]}>{title}</Text>{first?<Text style={[styles.loopPromptReference,ar&&styles.rtl]}>{getSurah(first[0])?.arabicName} · {localDigits(first[1],language)}</Text>:null}</View>
  <Pressable accessibilityRole="button" accessibilityLabel={loop.pickMode==='end'?(bilingual(language, 'استخدام نهاية السورة', 'Use end of surah')):(bilingual(language, 'إلغاء اختيار الآيات', 'Cancel ayah selection'))} onPress={loop.cancel} style={[styles.chromeButton,loop.pickMode==='end'&&{width:104}]}>{loop.pickMode==='end'?<Text style={{color:colors.ink,fontWeight:'600',fontSize:13}}>{bilingual(language, 'نهاية السورة', 'Surah end')}</Text>:<Ionicons name="close" size={22} color={colors.ink}/>}</Pressable>
 </View>;
}

type PickerProps = { language: Language; visible: boolean; type: Picker; query: string; setQuery: (s:string)=>void; quranFontLoaded:boolean; onClose:()=>void; onChoosePage:(n:number)=>void; onChooseSurah:(n:number)=>void; onChooseVerse:(v:Verse, listen?:boolean)=>void; bookmarks:number[]; verseBookmarks:string[]; onChooseBookmark:(v:Verse)=>void; onRemoveVerseBookmark:(key:string)=>void };
function ReaderPicker({ language, visible, type, query, setQuery, quranFontLoaded, onClose, onChoosePage, onChooseSurah, onChooseVerse, bookmarks, verseBookmarks, onChooseBookmark, onRemoveVerseBookmark }: PickerProps) { const {colors,styles}=useReaderStyles(baseStyles);
  const c=localizeCopy(language, labels); const rtl=isRTL(language); const insets=useSafeAreaInsets();
  const filteredSurahs = useMemo(()=>matchingSurahs(query,surahs),[query]);
  const [offset,setOffset]=useState(0);
  const [chapter,setChapter]=useState(''), [ayah,setAyah]=useState('');
  useEffect(()=>{setOffset(0);setChapter('');setAyah('');},[type]);
  const needsText=type==='search' && !!normalizeQuranSearch(query) && parseLocalizedInteger(query)===null;
  const [index,setIndex]=useState<ReturnType<typeof createVerseSearch>[]|null>(null);
  useEffect(()=>{
    if(!needsText){setIndex(null);return;}
    const chunks:ReturnType<typeof createVerseSearch>[]=[];
    const verses=allVerses();
    let offset=0;
    // Yield to typing, scrolling and modal dismissal between bounded batches.
    function build(){
      const simple=require('../data/quran-search.json').text;
      const start=performance.now();
      do {
        chunks.push(createVerseSearch(verses.slice(offset,offset+64),simple));
        offset+=64;
      } while(offset<verses.length && performance.now()-start<6);
      if(offset<verses.length) timer=setTimeout(build,0);
      else setIndex(chunks);
    }
    let timer=setTimeout(build,0);
    return ()=>clearTimeout(timer);
  },[needsText]);
  const results = useMemo(()=>{
    if(type!=='search')return [];
    const n=parseLocalizedInteger(query);
    if(n!==null)return allVerses().filter(v=>v.number===n);
    return index?.flatMap(search=>search(query))??[];
  },[type,index,query]);
  const direct = verseFromFields(chapter,ayah);
  const open = (verse:Verse,listen=false)=>{onChooseVerse(verse,listen);onClose();};
  const batch = 40;
  const ayahLabel = bilingual(language,'رقم الآية','Ayah number');
  const surahLabel = bilingual(language,'رقم السورة','Surah number');
  return <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
    <View style={[styles.modalRoot,{paddingTop:insets.top,paddingBottom:insets.bottom}]}>
      <View style={[styles.modalHeader,rtl&&styles.reverse]}><Text style={styles.modalTitle}>{type==='surah'?c.surah:type==='search'?c.search:c.bookmarks}</Text><Pressable accessibilityRole="button" accessibilityLabel={c.close} style={styles.close} onPress={onClose}><Text style={styles.gold}>×</Text></Pressable></View>
      {(type==='search'||type==='surah') && <TextInput value={query} accessibilityLabel={c.search} onChangeText={value=>{setQuery(value);setOffset(0)}} placeholder={c.search} placeholderTextColor={colors.appMuted} style={[styles.search,rtl&&styles.rtl]} autoFocus={type==='search'} />}
      <ScrollView key={offset} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
        {type==='search'&&!query.trim()&&<>
          <View style={[{flexDirection:'row',gap:8,flexWrap:'wrap'},rtl&&styles.reverse]}>
            <TextInput style={[styles.rangeInput,{flexGrow:1},rtl&&styles.rtl]} testID="search-surah-number" accessibilityLabel={surahLabel} placeholder={surahLabel} placeholderTextColor={colors.appMuted} keyboardType="number-pad" value={chapter} onChangeText={setChapter}/>
            <TextInput style={[styles.rangeInput,{flexGrow:1},rtl&&styles.rtl]} testID="search-ayah-number" accessibilityLabel={ayahLabel} placeholder={ayahLabel} placeholderTextColor={colors.appMuted} keyboardType="number-pad" value={ayah} onChangeText={setAyah}/>
          </View>
          {direct ? <Pressable accessibilityRole="button" testID="search-open-ayah" style={styles.listItem} onPress={()=>open(direct)}>
            <Text style={styles.listMain}>{bilingual(language,'فتح الآية','Open ayah')} · {getSurah(direct.surah)?.arabicName} · {localDigits(direct.number,language)}</Text>
          </Pressable> : chapter&&ayah ? <Text accessibilityRole="alert" style={styles.note}>{bilingual(language,'تحقّق من رقم السورة ورقم الآية','Check the surah and ayah numbers')}</Text> : null}
        </>}
        {(type==='surah'||(type==='search'&&!!normalizeQuranSearch(query)&&!offset))&&filteredSurahs.map(s=><Pressable key={s.number} testID={`reader-surah-${s.number}`} style={[styles.listItem,styles.surahChoice,rtl&&styles.reverse]} onPress={()=>{onChooseSurah(s.number);onClose();}}><Text style={[styles.listMain,styles.surahChoiceName]}>{s.arabicName}</Text><Text style={[styles.listSub,styles.surahChoiceNumber]}>{localDigits(s.number,language)}</Text></Pressable>)}
        {needsText&&!index&&<ActivityIndicator accessibilityLabel={c.search} color={colors.accent}/> }
        {type==='search'&&results.length>0&&<>
          <Text style={[styles.note,rtl&&styles.rtl]} accessibilityLiveRegion="polite">{bilingual(language,'الآيات {start}–{end} من {total}','Ayahs {start}–{end} of {total}',{start:localDigits(offset+1,language),end:localDigits(Math.min(offset+batch,results.length),language),total:localDigits(results.length,language)})}</Text>
          {offset>0&&<Pressable style={styles.listItem} accessibilityRole="button" onPress={()=>setOffset(offset-batch)}><Text style={styles.listMain}>{c.previous}</Text></Pressable>}
          {results.slice(offset,offset+batch).map(v=><View key={v.globalNumber} style={[styles.verseBookmarkRow,rtl&&styles.reverse]}>
            <View style={styles.flex}><VerseRow v={v} language={language} quranFontLoaded={quranFontLoaded} onPress={()=>open(v)}/></View>
            <Pressable style={styles.close} accessibilityRole="button" accessibilityLabel={bilingual(language,'استماع','Listen')+' · '+getSurah(v.surah)?.arabicName+' · '+localDigits(v.number,language)} onPress={()=>open(v,true)}><Ionicons name="play" size={22} color={colors.accent}/></Pressable>
          </View>)}
          {offset+batch<results.length&&<Pressable style={styles.listItem} accessibilityRole="button" onPress={()=>setOffset(offset+batch)}><Text style={styles.listMain}>{bilingual(language,'عرض المزيد','Show more')}</Text></Pressable>}
        </>}
        {type==='bookmarks'&&verseBookmarks.map(key=>{const [s,a]=key.split(':').map(Number);const verse=getVerse(s,a);return verse?<View key={key} style={[styles.verseBookmarkRow,rtl&&styles.reverse]}><View style={styles.flex}><VerseRow v={verse} language={language} quranFontLoaded={quranFontLoaded} onPress={()=>{onChooseBookmark(verse);onClose();}}/></View><Pressable accessibilityRole="button" accessibilityLabel={bilingual(language, 'إزالة إشارة الآية', 'Remove verse bookmark')} style={styles.close} onPress={()=>onRemoveVerseBookmark(key)}><Ionicons name="bookmark" size={22} color={colors.accent}/></Pressable></View>:null;})}
        {type==='bookmarks'&&!bookmarks.length&&!verseBookmarks.length&&<Text style={styles.note}>{bilingual(language, 'لا توجد إشارات مرجعية بعد', 'No bookmarks yet')}</Text>}
        {type==='bookmarks'&&bookmarks.map(n=><Pressable key={n} style={styles.listItem} onPress={()=>{onChoosePage(n);onClose();}}><Text style={styles.listMain}>{n>=KHATM_DUA_PAGE&&n<=LAST_READER_PAGE?`${bilingual(language,'دعاء ختم القرآن','Khatm dua')} · ${localDigits(n-KHATM_DUA_PAGE+1,language)}/${localDigits(LAST_READER_PAGE-KHATM_DUA_PAGE+1,language)}`:`${c.page} ${localDigits(n,language)}`}</Text></Pressable>)}
        {((type==='search'&&(!needsText||!!index)&&query.trim()&&!filteredSurahs.length&&!results.length)||(type==='surah'&&query&&!filteredSurahs.length))&&<Text style={styles.note}>{c.empty}</Text>}
      </ScrollView>
    </View>
  </Modal>;
}
function VerseRow({v,language,quranFontLoaded,onPress}:{v:Verse;language:Language;quranFontLoaded:boolean;onPress:()=>void}) { const {styles}=useReaderStyles(baseStyles); const s=getSurah(v.surah);return <Pressable accessibilityRole="button" style={styles.listItem} onPress={onPress}><Text style={[styles.listMain,quranFontLoaded&&styles.quranSearchText]} numberOfLines={2}>{v.text}</Text><Text style={styles.listSub}>{s?.arabicName} · {localDigits(v.number,language)}</Text></Pressable>; }

function AudioDock({language,audio,part,visible,onClose}:{language:Language;audio:QuranAudioController;part:readonly Verse[];visible:boolean;onClose:()=>void}) {
 const {colors,styles}=useReaderStyles(baseStyles);
 const [choosingReciter,setChoosingReciter]=useState(false);
 const c=localizeCopy(language, labels), rtl=isRTL(language), insets=useSafeAreaInsets();
 const current=parseVerseKey(audio.currentVerseKey);
 const shown=(current?getVerse(current.surah,current.verse):audio.fullSurah?getVerse(audio.fullSurah,1):undefined)??part[0];
 const playing=audio.status==='playing'||audio.status==='loading';
 const reciter=RECITERS.find(r=>r.id===audio.reciter)!;
 const invoke=(fn:()=>void|Promise<void>)=>{try{void Promise.resolve(fn()).catch(()=>undefined);}catch{/* The controller reports playback errors. */}};
 useEffect(()=>{setChoosingReciter(visible)},[visible]);
 return <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
   <View accessibilityViewIsModal style={[styles.audioOverlay,{paddingTop:insets.top,paddingBottom:Math.max(12,insets.bottom)}]}>
    <NativePressable accessibilityRole="button" accessibilityLabel={c.close} style={StyleSheet.absoluteFill} onPress={onClose}/>
    <ScrollView style={styles.audioPanel} keyboardShouldPersistTaps="handled">
     <View style={[styles.modalHeader,rtl&&styles.reverse]}>
      <Text style={[styles.modalTitle,{flex:1}]}>{shown?`${getSurah(shown.surah)?.arabicName}${audio.fullSurah&&!current?'':` · ${localDigits(shown.number,language)}`}`:c.listening}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={c.close} style={styles.close} onPress={onClose}><Ionicons name="close" color={colors.accent} size={25}/></Pressable>
     </View>
     <Pressable testID="audio-reciter-picker" accessibilityRole="button" accessibilityLabel={`${c.reciter}: ${language==='ar'?reciter.arabicName:reciter.name}`} accessibilityState={{expanded:choosingReciter}} onPress={()=>setChoosingReciter(v=>!v)} style={[styles.reciterPicker,rtl&&styles.reverse]}>
      <Ionicons name="mic-outline" size={20} color={colors.accent}/>
      <View style={styles.flex}><Text style={[styles.settingNote,rtl&&styles.rtl]}>{c.reciter}</Text><Text style={[styles.settingText,rtl&&styles.rtl]}>{language==='ar'?reciter.arabicName:reciter.name}</Text></View>
      <Ionicons name={choosingReciter?'chevron-up':'chevron-down'} size={19} color={colors.accent}/>
     </Pressable>
     {choosingReciter&&<ScrollView style={styles.reciterList} contentContainerStyle={{gap:6,paddingVertical:8}}>
      <ReciterChoices language={language} audio={audio} onChoose={()=>setChoosingReciter(false)}/>
     </ScrollView>}
     <View style={[styles.audioControls,rtl&&styles.reverse]}>
      <AudioButton testID="audio-previous" label={c.prevVerse} icon={rtl?'play-skip-forward':'play-skip-back'} disabled={!current||(!audio.repeatRange&&current.surah===1&&current.verse===1)} onPress={()=>invoke(audio.previousVerse)}/>
      <AudioButton testID="audio-replay" label={audio.fullSurah?bilingual(language,'إعادة السورة','Replay surah'):c.replay} icon="refresh" onPress={()=>shown&&invoke(()=>current||audio.fullSurah?audio.replayVerse():audio.playSurah(shown.surah))}/>
      <AudioButton testID="audio-play-pause" label={playing?c.pause:c.play} icon={playing?'pause':'play'} primary onPress={()=>togglePagePlayback(audio,part)}/>
      <AudioButton testID="audio-next" label={c.nextVerse} icon={rtl?'play-skip-back':'play-skip-forward'} disabled={!current} onPress={()=>invoke(audio.nextVerse)}/>
      <AudioButton testID="audio-stop" label={c.stop} icon="stop" disabled={!current&&!audio.fullSurah} onPress={audio.stop}/>
     </View>
     <View style={[styles.audioMetaRow,rtl&&styles.reverse]}>
      <AudioTime language={language} testID="audio-time"/>
      <Pressable accessibilityRole="button" accessibilityLabel={`${c.speed}: ${localDigits(audio.playbackRate,language)}×`} style={styles.audioRetry} onPress={()=>{const rates=[0.75,1,1.25,1.5,2];audio.setPlaybackRate(rates[(rates.indexOf(audio.playbackRate)+1)%rates.length]);}}><Text style={styles.audioRetryText}>{localDigits(audio.playbackRate,language)}×</Text></Pressable>
     </View>
     <Pressable testID="audio-play-surah" accessibilityRole="button" style={styles.settingChoice} onPress={()=>shown&&invoke(()=>audio.playSurah(shown.surah))}><Text style={styles.settingText}>{bilingual(language,'تشغيل السورة كاملة','Play full surah')}</Text></Pressable>
     <Text style={[styles.settingNote,rtl&&styles.rtl]}>{bilingual(language,'تشغيل السورة كتسجيل واحد دون فواصل تبديل الآيات. تنزيل السورة يتيح ذلك دون إنترنت أيضًا.','Play the surah as one recording without ayah file transitions. Download the surah for continuous offline playback too.')}</Text>
     <Text style={[styles.settingLabel,rtl&&styles.rtl]}>{bilingual(language,'نهاية السورة','At surah end')}</Text>
     <View accessibilityRole="radiogroup" style={[styles.wrap,rtl&&styles.reverse]}>
      {([{id:'stop',label:c.stop},{id:'next',label:bilingual(language,'السورة التالية','Next surah')},{id:'repeat',label:bilingual(language,'تكرار السورة','Repeat surah')}] as const).map(mode=><Pressable key={mode.id} testID={`audio-surah-end-${mode.id}`} accessibilityRole="radio" accessibilityState={{checked:audio.surahEnd===mode.id}} onPress={()=>audio.setSurahEnd(mode.id)} style={[styles.speedButton,audio.surahEnd===mode.id&&styles.selected]}><Text style={styles.settingText}>{mode.label}</Text></Pressable>)}
     </View>
     {audio.status!=='idle'&&<Text testID="audio-status" accessibilityLiveRegion="polite" style={styles.audioMeta}>{audio.status==='loading'?bilingual(language,'جارٍ تحميل التلاوة…','Buffering recitation…'):audio.status==='playing'?bilingual(language,'جارٍ التشغيل','Playing'):audio.status==='paused'?bilingual(language,'متوقف مؤقتًا','Paused'):audio.status==='error'?bilingual(language,'تعذّر التشغيل','Playback failed'):bilingual(language,'اختر تشغيل للاستماع','Tap Play to listen')}</Text>}
     {!audio.isOnline&&<Text style={styles.audioMeta}>{c.offline}</Text>}
     {audio.error&&<View style={[styles.audioMetaRow,rtl&&styles.reverse]}><Text accessibilityRole="alert" style={[styles.audioMeta,styles.audioError]}>{localizePlaybackError(audio.error,c)}</Text><Pressable accessibilityRole="button" accessibilityLabel={c.retry} style={styles.audioRetry} onPress={()=>invoke(audio.retryPlayback)}><Text style={styles.audioRetryText}>{c.retry}</Text></Pressable></View>}
    </ScrollView>
   </View>
 </Modal>;
}
function AudioButton({testID,label,icon,onPress,primary,disabled=false,compact=false}:{testID?:string;label:string;icon:React.ComponentProps<typeof Ionicons>['name'];onPress:()=>void;primary?:boolean;disabled?:boolean;compact?:boolean}) {
 const {colors,styles}=useReaderStyles(baseStyles);
 return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[styles.audioButton,compact&&styles.audioCompact,primary&&styles.audioPrimary,disabled&&styles.disabled]}>
  <Ionicons name={icon} size={23} color={primary?colors.appAccentInk:colors.appText}/>
  {!compact&&<Text numberOfLines={2} style={[styles.audioButtonText,primary&&styles.audioPrimaryText]}>{label}</Text>}
 </Pressable>;
}
function ReciterChoices({language,audio,onChoose}:{language:Language;audio:QuranAudioController;onChoose?:()=>void}) {
 const {colors,styles}=useReaderStyles(baseStyles), rtl=isRTL(language);
 const [query,setQuery]=useState('');
 const match=normalizeQuranSearch(query).toLocaleLowerCase();
 const voices=RECITERS.filter(reader=>normalizeQuranSearch(`${reader.name} ${reader.arabicName}`).toLocaleLowerCase().includes(match));
 const searchLabel=bilingual(language,'بحث عن قارئ','Search reciters');
 return <View style={{gap:8}}>
  <TextInput accessibilityLabel={searchLabel} value={query} onChangeText={setQuery} placeholder={searchLabel} placeholderTextColor={colors.appMuted} autoCorrect={false} style={[styles.rangeInput,rtl&&styles.rtl]}/>
  {voices.map(r=><Pressable key={r.id} testID={`reciter-${r.id}`} accessibilityRole="radio" accessibilityLabel={language==='ar'?r.arabicName:r.name} accessibilityState={{checked:audio.reciter===r.id}} style={[styles.settingChoice,audio.reciter===r.id&&styles.selected,rtl&&styles.reverse]} onPress={()=>{audio.setReciter(r.id);onChoose?.();}}><Text style={[styles.settingText,{flex:1}]}>{language==='ar'?r.arabicName:r.name}</Text><Ionicons name={audio.reciter===r.id?'radio-button-on':'radio-button-off'} color={colors.accent} size={20}/></Pressable>)}
  {!voices.length&&<Text style={styles.settingNote}>{bilingual(language,'لا يوجد قارئ مطابق','No matching reciter')}</Text>}
 </View>;
}

type SettingsProps = { library:ReturnType<typeof useTafsirLibrary>; language: Language; audio: QuranAudioController };
export function QuranSettings({library,language,audio}:SettingsProps) {
 const {colors,styles}=useReaderStyles(baseStyles), c=localizeCopy(language,labels), rtl=isRTL(language);
 const [choosingReciter,setChoosingReciter]=useState(false);
 const reciter=RECITERS.find(reader=>reader.id===audio.reciter)!;
 return <View style={styles.settings}>
  <Pressable testID="settings-reciter-picker" accessibilityRole="button" accessibilityState={{expanded:choosingReciter}} accessibilityLabel={`${c.reciter}: ${language==='ar'?reciter.arabicName:reciter.name}`} onPress={()=>setChoosingReciter(value=>!value)} style={[styles.settingChoice,rtl&&styles.reverse]}><Text style={[styles.settingText,styles.flex]}>{c.reciter} · {language==='ar'?reciter.arabicName:reciter.name}</Text><Ionicons name={choosingReciter?'chevron-up':'chevron-down'} size={20} color={colors.accent}/></Pressable>
  {choosingReciter&&<ReciterChoices language={language} audio={audio} onChoose={()=>setChoosingReciter(false)}/>}
  <DownloadManager language={language} audio={audio} library={library}/>
 </View>;
}

function playKey(audio:QuranAudioController,key:string) {const verse=parseVerseKey(key);if(verse)void audio.playVerse(verse.surah,verse.verse);}
function parseVerseKey(key:string|null):{surah:number;verse:number}|null { if(!key)return null;const [a,b]=key.split(':').map(Number);return Number.isInteger(a)&&Number.isInteger(b)?{surah:a,verse:b}:null; }
function togglePagePlayback(audio:QuranAudioController,page:readonly Verse[]) {
 if(audio.status==='error') void audio.retryPlayback();
 else if(audio.status==='playing'||audio.status==='loading') audio.pause();
 else { const current=parseVerseKey(audio.currentVerseKey); if((audio.fullSurah&&page.some(v=>v.surah===audio.fullSurah))||(current&&page.some(v=>v.surah===current.surah&&v.number===current.verse))) void audio.togglePlayback(); else if(page[0]) void audio.playSurah(page[0].surah); }
}
function localizePlaybackError(message:string|undefined,copy:typeof labels.en) {
 const reason=(message??'').toLocaleLowerCase();
 if(reason.includes('offline'))return copy.offline;
 if(reason.includes('connection')||reason.includes('did not load'))return copy.retryConnection;
 if(reason.includes('valid verse range'))return copy.invalidRange;
 return copy.playbackFailed;
}
function localDigits(n:number,language:Language) { return n.toLocaleString(localeFor(language), {useGrouping:false}); }
function formatTime(n:number,language:Language) { const seconds=Number.isFinite(n)&&n>=0?Math.floor(n):0;return `${localDigits(Math.floor(seconds/60),language)}:${(seconds%60).toLocaleString(localeFor(language),{minimumIntegerDigits:2,useGrouping:false})}`; }

const baseStyles=StyleSheet.create({
 loopPrompt:{position:'absolute',zIndex:20,elevation:20,left:12,right:12,minHeight:56,flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:12,paddingVertical:6,backgroundColor:'#FAF7EF',borderRadius:14,borderWidth:1,borderColor:'#BD8744'},loopPromptText:{color:'#18334A',fontSize:15,fontWeight:'600'},loopPromptReference:{color:'#526A7B',fontSize:12},
 verseBookmarkRow:{flexDirection:'row',alignItems:'center',gap:4},
 readerTools:{backgroundColor:'#18334A',paddingBottom:7},readerNumberRow:{flexDirection:'row',gap:8,paddingHorizontal:8},
 immersiveRoot:{flex:1,minHeight:0,width:'100%',backgroundColor:'#18334A',alignItems:'center',justifyContent:'center'},immersiveSpread:{flex:1,minHeight:0,width:'100%',alignItems:'center',justifyContent:'center'},immersivePaperFrame:{maxWidth:'100%',padding:1,borderWidth:1,borderColor:'#DBAB68',backgroundColor:'#DBAB68',borderRadius:12,shadowColor:'#000',shadowOpacity:.28,shadowRadius:5,shadowOffset:{width:1,height:2}},chromeLayer:{zIndex:10,elevation:6,position:'absolute',top:0,left:0,right:0,bottom:0,justifyContent:'space-between',paddingTop:4,paddingBottom:4},immersiveTopControls:{minHeight:48,flexDirection:'row',alignItems:'center',justifyContent:'space-around',paddingHorizontal:6,backgroundColor:'rgba(24,51,74,.96)'},immersiveBottomControls:{minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'space-around',paddingHorizontal:3,backgroundColor:'rgba(24,51,74,.96)'},chromeButton:{width:44,height:44,alignItems:'center',justifyContent:'center'},immersiveSearch:{minHeight:44,flex:1,marginHorizontal:6,borderRadius:22,backgroundColor:'#25465E',alignItems:'center',justifyContent:'center',flexDirection:'row',gap:5,paddingHorizontal:8},immersiveSearchLabel:{fontSize:14,color:'#FAF7EF',flexShrink:1},chromePageText:{color:'#DBAB68',fontSize:12},gold:{color:'#B18B3D',fontSize:20},quranSearchText:{fontSize:17,lineHeight:28,textAlign:'right',writingDirection:'rtl'},disabled:{opacity:.42},
 readerAudioBar:{width:'100%',minHeight:72,paddingHorizontal:6,paddingTop:4,paddingBottom:4,borderTopWidth:StyleSheet.hairlineWidth,borderColor:'#516C80'},audioCompactReciter:{width:44,minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center',gap:1},readerAudioMeta:{flexDirection:'row',alignItems:'center',gap:8,minHeight:20,paddingHorizontal:4},audioCompact:{flex:1,minHeight:44,height:44,paddingVertical:0},
 audioOverlay:{flex:1,justifyContent:'flex-end',paddingHorizontal:12,backgroundColor:'rgba(0,0,0,0.55)'},audioPanel:{width:'100%',maxWidth:600,maxHeight:'100%',flexGrow:0,alignSelf:'center',paddingHorizontal:12,paddingBottom:14,borderRadius:22,borderWidth:1,borderColor:'#516C80',backgroundColor:'#18334A'},audioControls:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',minHeight:44},reciterPicker:{minHeight:62,borderWidth:1,borderColor:'#DBAB68',borderRadius:12,flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:10,paddingVertical:8},reciterList:{maxHeight:210},audioButton:{flex:1,minWidth:44,minHeight:68,gap:6,paddingHorizontal:2,paddingVertical:8,alignItems:'center',justifyContent:'center',borderRadius:11},audioPrimary:{backgroundColor:'#DBAB68'},audioButtonText:{color:'#FAF7EF',fontSize:10,lineHeight:14,textAlign:'center',fontWeight:'600'},audioPrimaryText:{color:'#25465E'},audioMeta:{color:'#BCD0DF',fontSize:10,textAlign:'center',minHeight:13},audioError:{flex:1},audioMetaRow:{minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8},audioRetry:{minHeight:44,minWidth:54,alignItems:'center',justifyContent:'center'},audioRetryText:{color:'#DBAB68',fontSize:12,fontWeight:'700'},
 modalRoot:{flex:1,backgroundColor:'#14293C',paddingTop:10},modalHeader:{minHeight:58,paddingHorizontal:18,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},modalTitle:{flex:1,minWidth:0,color:'#FAF7EF',fontSize:20,fontWeight:'600'},close:{width:48,height:48,alignItems:'center',justifyContent:'center'},search:{marginHorizontal:16,marginBottom:10,minHeight:48,borderWidth:1,borderColor:'#516C80',borderRadius:12,paddingHorizontal:14,color:'#FAF7EF',fontSize:16},list:{paddingHorizontal:16,paddingBottom:30,gap:7},listItem:{minHeight:48,borderWidth:1,borderColor:'#516C80',borderRadius:12,padding:11,justifyContent:'center',gap:3},listMain:{color:'#FAF7EF',fontSize:15,textAlign:'right',writingDirection:'rtl'},listSub:{color:'#BCD0DF',fontSize:12},surahChoice:{flexDirection:'row',alignItems:'center',gap:12},surahChoiceName:{flex:1,minWidth:0,fontSize:18,lineHeight:30},surahChoiceNumber:{minWidth:36,flexShrink:0,fontSize:14,lineHeight:24,textAlign:'center'},note:{color:'#BCD0DF',padding:12},
 settings:{gap:8,paddingBottom:24},settingLabel:{color:'#DBAB68',fontSize:15,fontWeight:'700',marginTop:10},settingNote:{color:'#BCD0DF',fontSize:12,lineHeight:19},settingChoice:{minHeight:46,flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderWidth:1,borderColor:'#516C80',borderRadius:11,paddingHorizontal:12},settingText:{color:'#FAF7EF',fontSize:14},flex:{flex:1},wrap:{flexDirection:'row',gap:6},speedButton:{flex:1,minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:10,borderWidth:1,borderColor:'#516C80'},selected:{borderColor:'#DBAB68',backgroundColor:'#25465E'},rangeInput:{minHeight:44,borderWidth:1,borderColor:'#516C80',borderRadius:10,paddingHorizontal:10,color:'#FAF7EF'},rtl:{textAlign:'right',writingDirection:'rtl'},reverse:{flexDirection:'row-reverse'},
});
