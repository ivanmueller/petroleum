// Dates and volumes as the legend writes them ("15 Jan 2026", "Oct 2026", "12,345").

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A `YYYY-MM-DD` date as written, with no time zone applied; anything else is shown as given. */
export function day(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && month ? `${String(Number(m[3]))} ${month} ${m[1] ?? ''}` : value;
}

/** A moment (an ISO time) as its day in Alberta, where the loads run. */
export function dayOf(moment: string): string {
  const t = new Date(moment);
  if (Number.isNaN(t.getTime())) return moment;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Edmonton',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(t);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return day(`${get('year')}-${get('month')}-${get('day')}`);
}

/** A `YYYY-MM` month as "Oct 2026". */
export function month(value: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  const name = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && name ? `${name} ${m[1] ?? ''}` : value;
}

/** A unit as an answer names it, written as a person reads it. */
export function unit(value: string): string {
  return ({ m3: 'm³', e3m3: '10³m³' } as Record<string, string>)[value] ?? value;
}

export function count(value: number): string {
  return value.toLocaleString('en-CA');
}
