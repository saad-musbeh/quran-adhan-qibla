import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarDate, addDays, nextMidnight, timesOnDate } from './prayer-calendar.ts';
import { validateSavedLocation } from './saved-location.ts';

test('travel date follows the chosen city across midnight and daylight saving',()=>{
  const now=new Date('2026-12-18T22:30Z');
  assert.deepEqual(calendarDate(now,'Asia/Riyadh'),[2026,12,19]);
  assert.deepEqual(calendarDate(now,'Europe/London'),[2026,12,18]);
  assert.deepEqual(calendarDate(now,'Pacific/Auckland'),[2026,12,19]);
  assert.deepEqual(calendarDate(now,'Pacific/Honolulu'),[2026,12,18]);
  assert.equal(nextMidnight(new Date('2026-03-29T00:01Z'),'Europe/London').toISOString(),'2026-03-29T23:00:00.000Z');
  assert.equal(nextMidnight(new Date('2026-10-24T23:01Z'),'Europe/London').toISOString(),'2026-10-26T00:00:00.000Z');
  assert.deepEqual(addDays([2028,2,28],1),[2028,2,29]);
});

test('date-line adjustment selects a whole solar day, never a fixed clock shift',()=>{
  const result=timesOnDate([2026,1,1],'Pacific/Kiritimati',([y,m,d])=>Array(6).fill(new Date(Date.UTC(y,m-1,d,22))));
  assert.equal(result[2].toISOString(),'2025-12-31T22:00:00.000Z');
});

test('only a supported city zone is retained and old locations remain usable',()=>{
  const value={source:'city',cityId:1,latitude:51,longitude:0,timestamp:1,timeZone:'Europe/London',useCityTime:true};
  assert.deepEqual(validateSavedLocation(value),value);
  assert.equal(validateSavedLocation({...value,timeZone:'Unknown/Zone'})?.useCityTime,undefined);
  assert.equal(validateSavedLocation({...value,source:'map'})?.timeZone,undefined);
});
