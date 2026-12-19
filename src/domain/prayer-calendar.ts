export type CalendarDate = [number, number, number];

export function supportedZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 100) return false;
  try {
    new Intl.DateTimeFormat('en-US', {timeZone:value}).formatToParts(0);
    return true;
  } catch { return false; }
}

let formatter: Intl.DateTimeFormat | undefined;
let cachedZone: string | undefined;
export function calendarDate(now: Date, timeZone?: string): CalendarDate {
  if (!timeZone) return [now.getFullYear(), now.getMonth()+1, now.getDate()];
  if (!formatter || cachedZone !== timeZone) {
    formatter = new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', {
      timeZone, year:'numeric', month:'numeric', day:'numeric',
    });
    cachedZone = timeZone;
  }
  const parts = formatter.formatToParts(now);
  const part = (name:string) => Number(parts.find(p => p.type===name)?.value);
  return [part('year'),part('month'),part('day')];
}

export function addDays([y,m,d]: CalendarDate, days: number): CalendarDate {
  const date = new Date(Date.UTC(y,m-1,d+days));
  return [date.getUTCFullYear(), date.getUTCMonth()+1, date.getUTCDate()];
}

// Find the first instant of the next civil date, including zones that skip midnight.
export function nextMidnight(now:Date, zone?:string) {
  if (!zone) return new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
  const today = calendarDate(now,zone).join('-');
  let lo = now.getTime(), hi = lo + 36 * 3600000;
  while (hi-lo>1) {
    const mid = Math.floor((lo+hi)/2);
    if (calendarDate(new Date(mid),zone).join('-')===today) lo=mid;
    else hi=mid;
  }
  return new Date(hi);
}

// Political date lines may put solar noon on a different civil date.
export function timesOnDate(date: CalendarDate, zone: string|undefined, calculate: (date:CalendarDate)=>Date[]) {
  const result = calculate(date);
  if (!zone) return result;
  const actual = calendarDate(result[2],zone);
  if (actual.join()===date.join()) return result;
  const ordinal = ([y,m,d]:CalendarDate)=>Date.UTC(y,m-1,d);
  const corrected = calculate(addDays(date,(ordinal(date)-ordinal(actual))/86400000));
  if (calendarDate(corrected[2],zone).join()!==date.join()) throw new RangeError('Unavailable civil date');
  return corrected;
}
