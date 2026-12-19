import { Pressable } from './Pressable';
import type {QuranBook} from '../domain/quran-books';
import type {PrayerOccurrence} from '../domain/prayers';
import { Text,useTextScale } from '../text-size';
import { useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { bilingual, isRTL, localeFor, translations, type Language } from '../i18n';
import type { Tab } from '../domain/navigation';
import { useReaderStyles } from '../quran-theme-context';
import { adhkarTitle } from '../adhkar-i18n';

export function MainMenu({language,onChoose,onLocation,onSettings,recent,bookNumber,onResume,upcoming,zone}: {
  recent?:QuranBook; bookNumber:number; onResume:()=>void; upcoming:PrayerOccurrence|null; zone?:string;
  language:Language;onChoose:(tab:Tab)=>void;onLocation:()=>void;onSettings:()=>void;
}) {
  const {colors,styles}=useReaderStyles(baseStyles),rtl=isRTL(language),t=translations[language];
  const window=useWindowDimensions();
  const [width,setWidth]=useState(window.width);
  const effectiveWidth=width/(window.fontScale*useTextScale());
  const columns=effectiveWidth>=340?2:1;
  const locale=localeFor(language);
  const num=(value:number)=>value.toLocaleString(locale,{useGrouping:false});
  const cardWidth=(Math.min(width,1100)-48-(columns-1)*16)/columns;
  const sections: {id:Tab;title:string;icon:React.ComponentProps<typeof Ionicons>['name']}[]=[
    {id:'quran',title:t.quran,icon:'book-outline'},
    {id:'adhan',title:t.adhan,icon:'time-outline'},
    {id:'qibla',title:t.qibla,icon:'compass-outline'},
    {id:'adhkar',title:adhkarTitle(language),icon:'leaf-outline'},
  ];
  return <ScrollView testID="main-menu" onLayout={event=>setWidth(event.nativeEvent.layout.width)} contentContainerStyle={styles.content}>
    <Text accessibilityRole="header" style={[styles.title,rtl&&styles.rtl]}>{bilingual(language,'القائمة الرئيسية','Main menu')}</Text>
    {upcoming&&<Pressable testID="home-next" accessibilityRole="button" onPress={()=>onChoose('adhan')} style={[styles.action,rtl&&styles.reverse]}>
      <Ionicons name="time-outline" size={24} color={colors.accent}/>
      <View style={{flex:1,gap:3}}>
        <Text style={[styles.actionText,rtl&&styles.rtl]}>{bilingual(language,'الصلاة القادمة','Next prayer')} · {t[upcoming.name]}</Text>
        <Text style={[styles.actionText,rtl&&styles.rtl]}>{upcoming.time.toLocaleString(locale,{timeZone:zone,weekday:'long',hour:'2-digit',minute:'2-digit'})} · {zone??Intl.DateTimeFormat().resolvedOptions().timeZone}</Text>
      </View>
    </Pressable>}
    {recent&&<Pressable testID="home-resume" accessibilityRole="button" onPress={onResume} style={[styles.action,rtl&&styles.reverse]}>
      <Ionicons name="book-outline" size={24} color={colors.accent}/>
      <View style={{flex:1,gap:3}}>
        <Text style={[styles.actionText,rtl&&styles.rtl]}>{bilingual(language,'متابعة القراءة','Continue reading')}</Text>
        <Text style={[styles.actionText,rtl&&styles.rtl]}>{recent.name||bilingual(language,'المصحف {n}','Quran {n}',{n:num(bookNumber)})} · {recent.page<=604?bilingual(language,'صفحة {n}','Page {n}',{n:num(recent.page)}):bilingual(language,'دعاء ختم القرآن','Khatm dua')}</Text>
      </View>
    </Pressable>}
    <View style={[styles.grid,rtl&&styles.reverse]}>{sections.map(section=><Pressable key={section.id} testID={`menu-${section.id}`} accessibilityRole="button" accessibilityLabel={section.title} onPress={()=>onChoose(section.id)} style={[styles.card,{width:cardWidth}]}>
      <View style={styles.cardFrame}><Ionicons name={section.icon} size={44} color={colors.accent}/><Text style={styles.cardTitle}>{section.title}</Text></View>
    </Pressable>)}</View>
    <View style={[styles.actions,rtl&&styles.reverse]}>
      <Pressable accessibilityRole="button" onPress={onLocation} style={styles.action}><Ionicons name="location-outline" size={22} color={colors.accent}/><Text style={styles.actionText}>{t.locationTitle}</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={onSettings} style={styles.action}><Ionicons name="settings-outline" size={22} color={colors.accent}/><Text style={styles.actionText}>{t.settings}</Text></Pressable>
    </View>
  </ScrollView>;
}
const baseStyles=StyleSheet.create({
  content:{flexGrow:1,width:'100%',maxWidth:1100,alignSelf:'center',padding:24,gap:14,justifyContent:'center'},
  title:{fontSize:28,fontWeight:'700',color:'#FAF7EF',textAlign:'center'},
  grid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'center',gap:16},reverse:{flexDirection:'row-reverse'},
  card:{minHeight:124,padding:7,borderRadius:22,borderWidth:1,borderColor:'#DBAB68',backgroundColor:'#15342E'},
  cardFrame:{flex:1,minHeight:108,padding:8,gap:12,alignItems:'center',justifyContent:'center',borderRadius:14,borderWidth:1,borderColor:'#DBAB68'},
  cardTitle:{width:'100%',alignSelf:'stretch',flexShrink:0,fontSize:19,fontWeight:'700',color:'#FAF7EF',textAlign:'center'},
  actions:{flexDirection:'row',flexWrap:'wrap',gap:12,justifyContent:'center'},action:{minHeight:48,paddingHorizontal:18,paddingVertical:10,gap:8,flexDirection:'row',alignItems:'center',borderRadius:14,borderWidth:1,borderColor:'#DBAB68'},actionText:{fontSize:15,color:'#FAF7EF'},rtl:{writingDirection:'rtl',textAlign:'right'},
});
