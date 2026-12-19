import { useState } from 'react';
import { Alert, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { bilingual, isRTL, localeFor, type Language } from '../i18n';
import { parseBackup, readingBackup, readingProgress, type QuranBook, type ReadingPlan } from '../domain/quran-books';
import { parseLocalizedInteger } from '../domain/localized-number';
import { useReaderTheme } from '../quran-theme-context';
import { Pressable } from './Pressable';
import { Text, TextInput } from '../text-size';

function Action({title,onPress}:{title:string;onPress:()=>void}) {
  const {theme}=useReaderTheme();
  return <Pressable accessibilityRole="button" style={{minHeight:46,justifyContent:'center',padding:5}} onPress={onPress}>
    <Text style={{color:theme.accent,textAlign:'center',fontSize:15}}>{title}</Text>
  </Pressable>;
}

export function BookPlan({plan,language,save,open}:{plan?:ReadingPlan;language:Language;save:(plan?:ReadingPlan)=>void;open:(page:number)=>void}) {
  const [editing,setEditing]=useState(false);
  const [draft,setDraft]=useState('');
  const {theme}=useReaderTheme();
  const number=(n:number)=>n.toLocaleString(localeFor(language),{useGrouping:false});
  const status=plan&&readingProgress(plan,new Date());
  const target=parseLocalizedInteger(draft);
  const valid=target!==null&&target>0&&target<=604;
  const title=bilingual(language,'خطة الختمة','Khatmah plan');
  const cancel=bilingual(language,'إلغاء','Cancel');
  const label=bilingual(language,'صفحات يوميًا','Pages per day');
  const clear=bilingual(language,'حذف الخطة والتقدّم','Remove plan and progress');
  return <View style={{gap:2}}>
    {status&&plan&&<>
      <Text style={{color:theme.appText,textAlign:'center',writingDirection:isRTL(language)?'rtl':'ltr'}}>
        {bilingual(language,'اليوم {today} من {goal} · الختمة {read} من {total}','Today {today} of {goal} · Khatmah {read} of {total}',
          {today:number(status.today),goal:number(plan.target),read:number(status.total),total:number(604)})}
      </Text>
      {status.next!==null&&<Action title={bilingual(language,'متابعة من صفحة {n}','Continue from page {n}',{n:number(status.next)})} onPress={()=>open(status.next!)}/>}
    </>}
    {!editing?<Action title={title} onPress={()=>{setDraft(plan?number(plan.target):'');setEditing(true);}}/>:<>
      <Text style={{color:theme.appText,textAlign:'center'}}>{label}</Text>
      <TextInput accessibilityLabel={label} keyboardType="number-pad" value={draft} onChangeText={setDraft}
        style={{color:theme.appText,borderColor:theme.appBorder,borderRadius:10,borderWidth:1,minHeight:48,textAlign:'center'}}/>
      {valid?<Action title={bilingual(language,'حفظ','Save')} onPress={()=>{save({target,completed:plan?.completed??{}});setEditing(false);}}/>:
        <Text style={{color:theme.appText,textAlign:'center'}}>{number(1)} – {number(604)}</Text>}
      {plan&&<Action title={clear} onPress={()=>Alert.alert(title,clear,[{text:cancel,style:'cancel'},{text:clear,style:'destructive',onPress:()=>{save();setEditing(false);}}])}/>}
      <Action title={cancel} onPress={()=>setEditing(false)}/>
    </>}
  </View>;
}

const backupKey='quran.books.snapshot.1', undoKey='quran.books.beforeRestore.1';
export function ReadingBackup({books,language,replace}:{books:QuranBook[];language:Language;replace:(books:QuranBook[])=>Promise<void>}) {
  const {theme}=useReaderTheme();
  const [expanded,setExpanded]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const cancel=bilingual(language,'إلغاء','Cancel');
  const saved=bilingual(language,'تم حفظ النسخة على هذا الجهاز','Backup saved on this device');
  const restore=bilingual(language,'استعادة النسخة','Restore backup');
  const failure=bilingual(language,'تعذّر إكمال العملية. تحقّق من وجود نسخة صالحة ومساحة كافية.','Could not finish. Check for a valid backup and enough free space.');
  async function run(action:()=>Promise<void>){
    if(busy)return;
    setBusy(true);setNotice('');
    try { await action(); } catch { setNotice(failure); } finally {setBusy(false);}
  }
  function load(key:string) {
    void run(async()=>{
      const snapshot=parseBackup(await AsyncStorage.getItem(key));
      Alert.alert(restore,bilingual(language,'استبدال مكتبتك بنسخة {date}؟ سنحفظ المكتبة الحالية للتراجع.','Replace your library with the backup from {date}? Your current library will be saved for undo.',{date:snapshot.created.toLocaleString(localeFor(language))}),
        [{text:cancel,style:'cancel'},{text:restore,onPress:()=>void run(async()=>{
          await AsyncStorage.setItem(undoKey,readingBackup(books,new Date()));
          await replace(snapshot.books);
          setNotice(bilingual(language,'تمت الاستعادة','Library restored'));
        })}]);
    });
  }
  return <View style={{gap:4}}>
    <Action title={bilingual(language,'النسخ الاحتياطي المحلي','Local backup')} onPress={()=>setExpanded(!expanded)}/>
    {expanded&&<>
      <Text style={{color:theme.appMuted,textAlign:'center'}}>{bilingual(language,'تُحفظ المصاحف والإشارات والخطط داخل التطبيق فقط وتُحذف عند إزالته.','Copies, bookmarks and goals stay inside this app and are lost if you uninstall it.')}</Text>
      <Action title={bilingual(language,'حفظ نسخة','Save backup')} onPress={()=>void run(async()=>{
        const write=async()=>{await AsyncStorage.setItem(backupKey,readingBackup(books,new Date()));setNotice(saved);};
        if(await AsyncStorage.getItem(backupKey)) {
          const overwrite=bilingual(language,'استبدال النسخة السابقة','Replace previous backup');
          Alert.alert(overwrite,undefined,[{text:cancel,style:'cancel'},{text:overwrite,onPress:()=>void run(write)}]);
        } else await write();
      })}/>
      <Action title={restore} onPress={()=>load(backupKey)}/>
      <Action title={bilingual(language,'تراجع عن الاستعادة','Undo restore')} onPress={()=>load(undoKey)}/>
      {!!notice&&<Text accessibilityRole="alert" style={{color:theme.appText,textAlign:'center'}}>{notice}</Text>}
    </>}
  </View>;
}
