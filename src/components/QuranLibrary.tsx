import { Pressable } from './Pressable';
import { Text, TextInput, useTextScale } from '../text-size';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Modal, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { useTafsirLibrary } from '../use-tafsir-library';
import { ScreenLayer } from './ScreenLayer';
import { QuranScreen, type QuranReaderSettings } from './QuranScreen';
import { addQuranBook, MAX_QURAN_BOOKS, type QuranBook } from '../domain/quran-books';
import {BookPlan,ReadingBackup} from './ReadingTools';
import type { useQuranBooks } from '../use-quran-books';
import { SavedDataError } from './SavedDataError';
import { getVerse, getSurah } from '../domain/quran';
import { getMushafPageVerses, KHATM_DUA_PAGE, LAST_READER_PAGE } from '../data/mushaf';
import { MUSHAF_PAGE_ASSETS } from '../data/mushaf-assets';
import { preloadMushafPage } from '../mushaf-resources';
import { bilingual, isRTL, localeFor, type Language } from '../i18n';
import { useReaderStyles } from '../quran-theme-context';
import type { QuranAudioController } from '../use-quran-audio';

type Props = { headerHeight?: number; navigationHeight?: number; homeRequest: number; tafsirLibrary: ReturnType<typeof useTafsirLibrary>; shelf:ReturnType<typeof useQuranBooks>; selectedId:string|null; setSelectedId:(id:string|null)=>void; active: boolean; language: Language; audio: QuranAudioController; settings: QuranReaderSettings; onReadingChromeChange: (visible: boolean) => void; };

export function QuranLibrary(props: Props) {
  const textScale = useTextScale();
  const { colors, styles } = useReaderStyles(baseStyles), { language, active } = props;
  const rtl = isRTL(language);
  const window=useWindowDimensions();
  const [shelfWidth,setShelfWidth]=useState(window.width);
  const columns=shelfWidth/(textScale*window.fontScale)>=720?3:shelfWidth/(textScale*window.fontScale)>=350?2:1;
  const cardWidth=(Math.min(shelfWidth,1100)-32-(columns-1)*12)/columns;
  const { books, setBooks, ready, loadFailed, retry } = props.shelf;
  const {selectedId,setSelectedId}=props;
  const [foreground,setForeground]=useState(AppState.currentState==='active');
  useEffect(()=>{const subscription=AppState.addEventListener('change',state=>setForeground(state==='active'));return()=>subscription.remove();},[]);
  const [editing, setEditing] = useState<QuranBook | null>(null), [name, setName] = useState('');
  const nameOf = (book: QuranBook) => book.name || bilingual(language, 'المصحف {n}', 'Quran {n}', { n: (books.indexOf(book) + 1).toLocaleString(localeFor(language)) });
  useEffect(()=>{
    if (!ready) return;
    if(!active)return;
    const timer=setTimeout(()=>{void preloadMushafPage(MUSHAF_PAGE_ASSETS[books[0].page]).catch(()=>undefined);},60);
    return()=>clearTimeout(timer);
  },[ready,active]);
  useEffect(() => { if (active && !selectedId) props.onReadingChromeChange(true); }, [active, selectedId, props.onReadingChromeChange]);
  useEffect(() => { setEditing(null); }, [props.homeRequest]);
  const choose = (id: string) => { setSelectedId(id); props.onReadingChromeChange(false); };
  const saved = books.find(book => book.id === selectedId);
  const updateBook = (id: string, change: (book: QuranBook) => QuranBook) => setBooks(values => values.map(book => book.id === id ? change(book) : book));
  return <View style={[styles.root,{backgroundColor:colors.appBackground}]}>
    <ScreenLayer active={!selectedId} background={colors.appBackground}>
      <ScrollView onLayout={event=>setShelfWidth(event.nativeEvent.layout.width)} contentContainerStyle={[styles.shelf,{paddingTop:(props.headerHeight??Math.max(48,48*textScale))+10,paddingBottom:Math.max(80,80*textScale,(props.navigationHeight??64)+16)}]}>
        <Text style={[styles.heading,rtl&&styles.rtl]}>{bilingual(language,'مكتبتي القرآنية','My Quran library')}</Text>
        {props.shelf.saveFailed&&<Text accessibilityRole="alert" style={styles.heading}>{bilingual(language,'تعذّر حفظ آخر تغييرات المكتبة. تحقّق من المساحة المتاحة.','Latest library changes could not be saved. Check free space.')}</Text>}
        {loadFailed ? <SavedDataError language={language} onRetry={retry}/> : !ready && <ActivityIndicator color={colors.accent}/>}
        <View style={[styles.grid,rtl&&styles.reverse]}>{books.map(book => {
          const isKhatm=book.page>=KHATM_DUA_PAGE&&book.page<=LAST_READER_PAGE;
          const [s,a] = (isKhatm?'1:1':getMushafPageVerses(book.page)[0]??'1:1').split(':').map(Number);
          const verse = isKhatm?undefined:getVerse(s,a), surah = verse ? getSurah(verse.surah) : undefined;
          const name = nameOf(book);
          const position=isKhatm
            ? `${bilingual(language,'دعاء ختم القرآن','Khatm dua')} · ${(book.page-KHATM_DUA_PAGE+1).toLocaleString(localeFor(language),{useGrouping:false})}/${(LAST_READER_PAGE-KHATM_DUA_PAGE+1).toLocaleString(localeFor(language),{useGrouping:false})}`
            : `${surah?.arabicName} · ${bilingual(language,'صفحة {n}','Page {n}',{n:book.page.toLocaleString(localeFor(language))})}`;
          return <View key={book.id} style={[styles.card,{width:cardWidth,maxWidth:cardWidth,flexBasis:cardWidth,flexGrow:0}]}>
            <Pressable testID={`open-${book.id}`} accessibilityRole="button" accessibilityLabel={`${name} · ${position}`} disabled={!ready} onPressIn={()=>{void preloadMushafPage(MUSHAF_PAGE_ASSETS[book.page]).catch(()=>undefined);}} onPress={()=>choose(book.id)} style={styles.cover}>
              <View pointerEvents="none" style={styles.coverFrame}><Ionicons name="book-outline" size={32} color={colors.accent}/><Text numberOfLines={2} style={[styles.bookName,{writingDirection:rtl?'rtl':'ltr'}]}>{name}</Text></View>
              <Text style={styles.position}>{position}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={bilingual(language,'تسمية {name}','Rename {name}',{name})} disabled={!ready} testID={`rename-${book.id}`} style={styles.rename} onPress={()=>{setEditing(book);setName(book.name)}}><Ionicons name="pencil-outline" size={15} color={colors.accent}/><Text style={styles.renameText}>{bilingual(language,'تسمية المصحف','Rename book')}</Text></Pressable>
            {ready&&<BookPlan key={JSON.stringify(book.plan)} language={language} plan={book.plan} save={plan=>updateBook(book.id,b=>({...b,plan}))}
              open={page=>{updateBook(book.id,b=>({...b,page}));choose(book.id);}}/>}
          </View>;
        })}
        {books.length < MAX_QURAN_BOOKS && <Pressable testID="add-quran-book" accessibilityRole="button" accessibilityLabel={bilingual(language,'إضافة مصحف','Add Quran')} disabled={!ready} onPress={()=>setBooks(addQuranBook)} style={[styles.cover,{width:cardWidth,justifyContent:'center',alignItems:'center'}]}>
          <Ionicons name="add-circle-outline" size={36} color={colors.accent}/>
          <Text style={styles.bookName}>{bilingual(language,'إضافة مصحف','Add Quran')}</Text>
        </Pressable>}
        </View>
        {ready&&<ReadingBackup books={books} language={language} replace={props.shelf.restore}/>}
      </ScrollView>
    </ScreenLayer>
    {active&&foreground&&saved&&<QuranScreen {...props} onReadingChromeChange={visible=>props.onReadingChromeChange(selectedId?visible:true)} active={active} book={saved} onBookChange={change=>updateBook(saved.id,change)} onCloseBook={()=>{setSelectedId(null);props.onReadingChromeChange(true)}}/>}
    <Modal transparent visible={Boolean(editing)} animationType="fade" onRequestClose={()=>setEditing(null)}>
      <View style={styles.overlay}><View style={styles.editor}>
        <Text style={[styles.heading,rtl&&styles.rtl]}>{bilingual(language,'تسمية المصحف','Rename book')}</Text>
        <TextInput testID="book-name-input" autoFocus value={name} maxLength={40} onChangeText={setName} accessibilityLabel={bilingual(language,'اسم المصحف','Book name')} placeholder={bilingual(language,'اسم المصحف','Book name')} placeholderTextColor={colors.appMuted} style={[styles.input,rtl&&styles.rtl]}/>
        <View style={[styles.actions,rtl&&styles.reverse]}>
          <Pressable testID="save-book-name" accessibilityRole="button" style={styles.button} onPress={()=>{if(editing)updateBook(editing.id,book=>({...book,name:name.trim()}));setEditing(null)}}><Text style={styles.buttonText}>{bilingual(language,'حفظ','Save')}</Text></Pressable>
          <Pressable accessibilityRole="button" style={styles.button} onPress={()=>setEditing(null)}><Text style={styles.buttonText}>{bilingual(language,'إلغاء','Cancel')}</Text></Pressable>
        </View>
      </View></View>
    </Modal>
  </View>;
}
const baseStyles = StyleSheet.create({
  root:{flex:1},shelf:{width:'100%',maxWidth:1100,alignSelf:'center',paddingTop:58,paddingHorizontal:16,paddingBottom:80,gap:12},heading:{fontSize:23,fontWeight:'600',color:'#FAF7EF'},hint:{fontSize:13,lineHeight:21,color:'#BCD0DF'},grid:{flexDirection:'row',flexWrap:'wrap',gap:12},reverse:{flexDirection:'row-reverse'},card:{width:'48%',flexGrow:1,flexBasis:'45%',maxWidth:'49%',gap:2},cover:{minHeight:154,padding:10,gap:10,borderRadius:18,borderWidth:1,borderColor:'#DBAB68',backgroundColor:'#15342E'},coverFrame:{flex:1,minHeight:103,borderRadius:12,borderWidth:1,borderColor:'#DBAB68',alignItems:'center',justifyContent:'center',gap:8,padding:6},bookName:{width:'100%',alignSelf:'stretch',flexShrink:0,lineHeight:27,color:'#FAF7EF',fontSize:17,fontWeight:'600',textAlign:'center'},position:{width:'100%',lineHeight:18,color:'#BCD0DF',fontSize:11,textAlign:'center'},rename:{minHeight:44,flexDirection:'row',gap:5,alignItems:'center',justifyContent:'center'},renameText:{fontSize:11,color:'#DBAB68'},rtl:{textAlign:'right',writingDirection:'rtl'},overlay:{flex:1,justifyContent:'center',padding:24,backgroundColor:'#0009'},editor:{padding:18,gap:16,borderRadius:20,borderWidth:1,borderColor:'#DBAB68',backgroundColor:'#18334A'},input:{minHeight:48,paddingHorizontal:12,borderWidth:1,borderColor:'#DBAB68',borderRadius:10,fontSize:17,color:'#FAF7EF'},actions:{flexDirection:'row',gap:10},button:{flex:1,minHeight:44,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#DBAB68',borderRadius:12},buttonText:{color:'#FAF7EF',fontSize:16},
});
