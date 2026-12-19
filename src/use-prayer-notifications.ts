import {nextMidnight} from './domain/prayer-calendar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { enqueueNotificationReconcile } from './notification-queue';
import Constants from 'expo-constants';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Notifications from 'expo-notifications';
import type { PrayerSettings } from './domain/prayers';
import type { Coordinates } from './domain/location';
import { adhanSoundForPrayer, prayerSoundChannelId, type PrayerSoundSettings } from './domain/adhan-voices';
import { isPrayerTimesAvailable, prayerTimes } from '../modules/islamic-core';
import { allowsPrayerNotifications, prayerSoundMuted } from './domain/notification-permission';
import { canScheduleExactAlarms } from './prayer-notification-permissions';
import { buildPrayerNotificationSchedule, isPrayerNotificationOwned, isPrayerTestNotification, IOS_PENDING_NOTIFICATION_LIMIT, PRAYER_NOTIFICATION_NAMESPACE, type PrayerNotification, type NotifiablePrayer, NOTIFIABLE_PRAYERS } from './domain/prayer-notifications';

if (Platform.OS === 'android' || Platform.OS === 'ios') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export type PrayerNotificationStatus =
  | 'unsupported'
  | 'disabled'
  | 'needs-location'
  | 'permission-required'
  | 'calculation-unavailable'
  | 'ready'
  | 'channel-muted'
  | 'error';
export type PrayerNotificationTiming = 'exact' | 'may-be-delayed';
export type PrayerNotificationLabels = {
  title: string;
  channelName: string;
  body: (prayer: NotifiablePrayer) => string;
  testTitle?: string;
  testBody?: string;
};
type Inputs = { zone?:string;
  /** Wait until persisted preferences and location have hydrated before reconciling OS alarms. */
  ready?: boolean;
  enabled: boolean;
  /** iOS budget after reserving enabled devotional reminders and test alerts. */
  notificationLimit?: number;
  location: Pick<Coordinates, 'latitude' | 'longitude'> | null;
  settings: PrayerSettings;
  /** Rebuild existing notifications after app-language changes. */
  language: string;
  labels: PrayerNotificationLabels;
  /** Each prayer keeps its reminder when its Adhan sound is disabled. */
  prayerSounds?: PrayerSoundSettings;
  /** Legacy single sound, used only without per-prayer settings. */
  sound?: string | null;
};

const initialState = {
  status: 'disabled' as PrayerNotificationStatus,
  scheduledCount: 0,
  through: null as PrayerNotification|null,
  error: null as string | null,
  timing: null as PrayerNotificationTiming | null,
};

function soundForPrayer(input: Inputs, prayer: NotifiablePrayer): string | null {
  return input.prayerSounds ? adhanSoundForPrayer(input.prayerSounds, prayer, Platform.OS) : input.sound ?? null;
}

async function ensureSoundChannel(sound: string | null, name: string): Promise<string> {
  const channelId = prayerSoundChannelId(sound);
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(channelId, {
    name,
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    sound,
  });
  return channelId;
}

export function usePrayerNotifications(input: Inputs) {
  const [state, setState] = useState(initialState);
  const generation = useRef(0);
  const inputs = useRef(input);
  inputs.current = input;
  const mounted = useRef(true);
  const appPackage = Constants.expoConfig?.android?.package ?? 'org.saadmusbeh.quranadhanqibla';

  const enqueueReconcile = useCallback((repairAndroid=false) => {
    if (!mounted.current || inputs.current.ready === false) return;
    const ownGeneration = ++generation.current;
    enqueueNotificationReconcile(async () => {
      const current = () => ownGeneration === generation.current && inputs.current.ready !== false;
      const value = inputs.current;
      if (value.ready === false) return;
      const setStatus = (status: PrayerNotificationStatus, scheduledCount = 0, error: string | null = null, through:PrayerNotification|null=null) => {
        if (mounted.current && current()) setState({
          status,
          scheduledCount, through,
          error,
          timing: Platform.OS === 'android' ? (canScheduleExactAlarms() ? 'exact' : 'may-be-delayed') : null,
        });
      };
      if (Platform.OS !== 'android' && Platform.OS !== 'ios') { setStatus('unsupported'); return; }
      let calculating=false;
      let owned: Notifications.NotificationRequest[] = [];
      try {
        const pending = await Notifications.getAllScheduledNotificationsAsync();
        if (!current()) return;
        const allOwned = pending.filter(item => isPrayerNotificationOwned(item));
        owned = allOwned.filter(item => !isPrayerTestNotification(item));
        const cancelAllOwned = async () => {
          for (const item of allOwned) {
            if (!current()) return;
            await Notifications.cancelScheduledNotificationAsync(item.identifier);
          }
        };
        const cancelOwned = async () => {
          for (const item of owned) {
            if (!current()) return;
            await Notifications.cancelScheduledNotificationAsync(item.identifier);
          }
        };
        if (!value.enabled) {
          // The master toggle cancels every owned reminder, including a pending test alert.
          await cancelAllOwned();
          setStatus('disabled');
          return;
        }
        if (!value.location) {
          await cancelOwned();
          setStatus('needs-location');
          return;
        }
        const permission = await Notifications.getPermissionsAsync();
        if (!current()) return;
        if (!allowsPrayerNotifications(permission, Platform.OS)) {
          await cancelOwned();
          setStatus('permission-required');
          return;
        }
        if (!isPrayerTimesAvailable) {
          await cancelOwned();
          setStatus('calculation-unavailable');
          return;
        }
        const sounds = [...new Set(NOTIFIABLE_PRAYERS.map(prayer => soundForPrayer(value, prayer)))];
        let channelMuted = prayerSoundMuted(permission, Platform.OS, sounds.some(Boolean));
        for (const sound of sounds) {
          const channelId = await ensureSoundChannel(sound, value.labels.channelName);
          const channel = Platform.OS === 'android' ? await Notifications.getNotificationChannelAsync(channelId) : null;
          if (!current()) return;
          channelMuted ||= Platform.OS === 'android' && (channel?.importance === Notifications.AndroidImportance.NONE || (Boolean(sound) && channel?.sound === null));
        }
        const now = new Date();
        calculating=true;
        const schedule = buildPrayerNotificationSchedule(now, date => prayerTimes(
          value.location!.latitude, value.location!.longitude, date, value.settings,
        ), 8, value.zone); // Remaining prayers today plus seven following dates cover a full week between launches.
        calculating=false;
        if (!current()) return;
        const otherCount = pending.length-owned.length;
        const limit = Platform.OS==='ios' ? Math.min(value.notificationLimit??40,
          Math.max(0, IOS_PENDING_NOTIFICATION_LIMIT-otherCount)) : 40;
        const exact = Platform.OS==='android' && canScheduleExactAlarms();
        const expected = schedule.slice(0,limit).map(item=>({
          item, signature: JSON.stringify([item.key,item.at.getTime(),soundForPrayer(value,item.prayer),
            value.language,value.labels.title,value.labels.body(item.prayer),exact]),
        }));
        // Preserve valid requests through partial failures. Retire obsolete times and duplicates first.
        const instants=new Map(expected.map(e=>[e.signature,e.item.at.getTime()]));
        const matches=(request:Notifications.NotificationRequest)=>{
          const signature=request.content.data?.signature;
          if(typeof signature!=='string'||!instants.has(signature))return;
          // Android exposes the UTC trigger. iOS converts dates into time intervals,
          // so only the original absolute instant in our payload survives a round trip.
          const trigger=request.trigger as {type?:string;value?:number;date?:Date|number}|null;
          if(trigger?.type==='date' && Number(trigger.value??trigger.date)!==instants.get(signature))return;
          return signature;
        };
        const missing = new Set(instants.keys());
        const rearm=new Map<string,string>();
        for (const request of owned) {
          if (!current()) return;
          const key=matches(request);
          if (key && missing.delete(key)) {
            if(repairAndroid && Platform.OS==='android')rearm.set(key,request.identifier);
            continue;
          }
          await Notifications.cancelScheduledNotificationAsync(request.identifier);
        }
        for (const {item,signature} of expected) {
          if (!current()) return;
          if (!missing.has(signature)&&!rearm.has(signature)) continue;
          const sound = soundForPrayer(value, item.prayer);
          const channelId = prayerSoundChannelId(sound);
          const identifier = await Notifications.scheduleNotificationAsync({
            ...(rearm.has(signature)?{identifier:rearm.get(signature)}:{}),
            content: {
              title: value.labels.title,
              body: value.labels.body(item.prayer),
              sound: sound ?? false,
              data: {
                namespace: PRAYER_NOTIFICATION_NAMESPACE,
                prayer: item.prayer, signature,
                date: item.date.join('-'),
              },
            },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: item.at, ...(Platform.OS === 'android' ? {channelId} : {}) },
          });
          // An old native call may finish after a disable or location change.
          if (!current()) {
            await Notifications.cancelScheduledNotificationAsync(identifier);
            return;
          }
        }
        const confirmed=await Notifications.getAllScheduledNotificationsAsync();
        const signatures=new Set(confirmed.filter(request=>isPrayerNotificationOwned(request)&&!isPrayerTestNotification(request))
          .map(matches));
        let count=0;
        for (const entry of expected) {
          if (!signatures.has(entry.signature)) break;
          count++;
        }
        const status=count!==expected.length ? 'error' : channelMuted?'channel-muted':'ready';
        setStatus(status,count,null,expected[count-1]?.item??null);
      } catch (error) {
        if (!current()) return;
        // If the schedule could not be calculated, old city times cannot be trusted.
        if (calculating) {
          for (const request of owned) {
            if (!current()) return;
            await Notifications.cancelScheduledNotificationAsync(request.identifier).catch(()=>{});
          }
        }
        setStatus('error', 0, error instanceof Error ? error.message : String(error));
      }
    });
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; generation.current++; };
  }, []);

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // Primitive dependency also notices callers changing nested prayer choices in place.
  const prayerSoundsKey = input.prayerSounds ? NOTIFIABLE_PRAYERS.map(prayer => {
    const choice = input.prayerSounds![prayer];
    return `${prayer}:${choice.enabled}:${choice.voiceId}`;
  }).join('|') : '';
  useEffect(() => { enqueueReconcile(); }, [enqueueReconcile, input.ready, input.enabled, input.notificationLimit, input.location?.latitude, input.location?.longitude, input.settings.method, input.settings.hanafi, input.settings.ramadan, input.settings.highLatitudeRule, input.settings.polarRule, input.language, input.sound, prayerSoundsKey, input.zone, timezone]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      if (next === 'active') enqueueReconcile();
    });
    return () => subscription.remove();
  }, [enqueueReconcile]);

  // One calendar-midnight wake-up refreshes the seven-date horizon; this is not polling.
  useEffect(() => {
    if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !input.enabled || input.ready === false) return;
    let timer: ReturnType<typeof setTimeout>;
    const armNextMidnight = () => {
      const now = new Date();
      const midnight = nextMidnight(now,input.zone);
      timer = setTimeout(() => {
        enqueueReconcile();
        armNextMidnight();
      }, Math.max(1, midnight.getTime() - now.getTime() + 500));
    };
    armNextMidnight();
    return () => clearTimeout(timer);
  }, [enqueueReconcile, input.ready, input.enabled, input.notificationLimit, input.location?.latitude, input.location?.longitude, input.settings.method, input.settings.hanafi, input.settings.ramadan, input.settings.highLatitudeRule, input.settings.polarRule, input.language, input.sound, prayerSoundsKey, input.zone, timezone]);

  /** Call only from the user's explicit enable action. Mount and foreground never prompt. */
  const requestPermission = useCallback(async () => {
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') return false;
    const sounds = [...new Set(NOTIFIABLE_PRAYERS.map(prayer => soundForPrayer(inputs.current, prayer)))];
    for (const sound of sounds) await ensureSoundChannel(sound, inputs.current.labels.channelName);
    const existing = await Notifications.getPermissionsAsync();
    const result = allowsPrayerNotifications(existing, Platform.OS) && !prayerSoundMuted(existing, Platform.OS, sounds.some(Boolean)) ? existing : await Notifications.requestPermissionsAsync({ios:{allowAlert:true,allowSound:true,allowBadge:false}});
    enqueueReconcile();
    return allowsPrayerNotifications(result, Platform.OS);
  }, [enqueueReconcile]);

  /** Opens Android's Alarms & reminders access screen; the user can return to trigger reconciliation. */
  const openExactAlarmSettings = useCallback(async () => {
    if (Platform.OS !== 'android') return false;
    try {
      await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.REQUEST_SCHEDULE_EXACT_ALARM, {
        data: 'package:' + appPackage,
      });
      enqueueReconcile();
      return true;
    } catch {
      try {
        await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.APPLICATION_DETAILS_SETTINGS, {
          data: 'package:' + appPackage,
        });
        enqueueReconcile();
        return true;
      } catch { return false; }
    }
  }, [enqueueReconcile]);

  const openAppSettings = useCallback(async () => {
    if (Platform.OS === 'ios') {
      try { await Linking.openSettings(); return true; } catch { return false; }
    }
    if (Platform.OS !== 'android') return false;
    try {
      await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.APP_NOTIFICATION_SETTINGS, {
        extra: { 'android.provider.extra.APP_PACKAGE': appPackage },
      });
      enqueueReconcile();
      return true;
    } catch {
      try {
        await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.APPLICATION_DETAILS_SETTINGS, {
          data: 'package:' + appPackage,
        });
        enqueueReconcile();
        return true;
      } catch { return false; }
    }
  }, [enqueueReconcile]);

  /** Explicitly schedule a five-second test reminder on the configured prayer channel. */
  const testAlert = useCallback(async (prayer: NotifiablePrayer = 'fajr') => {
    if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || inputs.current.ready === false) return false;
    try {
      const value = inputs.current;
      if (!allowsPrayerNotifications(await Notifications.getPermissionsAsync(), Platform.OS)) return false;
      const sound = soundForPrayer(value, prayer);
      const channelId = await ensureSoundChannel(sound, value.labels.channelName);
      const pending = await Notifications.getAllScheduledNotificationsAsync();
      for (const item of pending) {
        if (isPrayerTestNotification(item)) await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
      const identifier = await Notifications.scheduleNotificationAsync({
        content: {
          title: value.labels.testTitle ?? value.labels.title,
          body: value.labels.testBody ?? value.labels.body(prayer),
          sound: sound ?? false,
          data: { namespace: PRAYER_NOTIFICATION_NAMESPACE, test: true, prayer },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(Date.now() + 5_000),
          ...(Platform.OS === 'android' ? {channelId} : {}),
        },
      });
      // A disable that lands while this async test was scheduling must still win.
      if (inputs.current.enabled !== true) {
        await Notifications.cancelScheduledNotificationAsync(identifier).catch(() => {});
        return false;
      }
      return true;
    } catch { return false; }
  }, []);

  return {
    ...state, zone:input.zone,
    reconcile: enqueueReconcile,
    repair:()=>enqueueReconcile(true),
    requestPermission,
    openExactAlarmSettings,
    openAppSettings,
    testAlert,
  };
}
