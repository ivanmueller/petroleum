// A downloaded file's own date (F-508): the day of the publisher's `Last-Modified`, from the
// headers curl wrote with `-D`, or none. Only the last response counts (a redirect's or a failed
// attempt's headers come before it), and only an HTTP date in its one standard form (RFC 9110,
// IMF-fixdate: `Sun, 06 Nov 1994 08:49:37 GMT`) naming a real day. Anything else is no date,
// never a guess and never the run's own day. The loaders read `-` as no date.
//
//   node scripts/last-modified.js <headers file>   prints YYYY-MM-DD or -

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FIXDATE =
  /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT$/;

/** The UTC day of an IMF-fixdate, or null when the text is not one or names no real moment. */
export function httpDay(value) {
  const m = FIXDATE.exec(value);
  if (!m) return null;
  const [, weekday, dd, mon, yyyy, hh, mi, ss] = m;
  const day = Number(dd);
  const month = MONTHS.indexOf(mon);
  const year = Number(yyyy);
  const [h, min, s] = [Number(hh), Number(mi), Number(ss)];
  if (h > 23 || min > 59 || s > 60) return null;
  const at = new Date(Date.UTC(year, month, day, h, min, Math.min(s, 59)));
  // A day the month does not have (31 Feb) rolls over: refused, as is a wrong weekday.
  if (at.getUTCFullYear() !== year || at.getUTCMonth() !== month || at.getUTCDate() !== day)
    return null;
  if (DAYS[at.getUTCDay()] !== weekday) return null;
  return `${yyyy}-${String(month + 1).padStart(2, '0')}-${dd}`;
}

/** The day of the last response's Last-Modified in a curl `-D` headers text, or null. */
export function lastModifiedDay(text) {
  const lines = String(text)
    .split('\n')
    .map((l) => l.replace(/\r$/, ''));
  let values = [];
  for (const line of lines) {
    // Each response begins with its status line: what came before belongs to another response.
    if (/^HTTP\/\S+\s/.test(line)) values = [];
    const m = /^last-modified[ \t]*:(.*)$/i.exec(line);
    if (m) values.push(m[1].trim());
  }
  // Two different dates in one response are no date: neither is known to be the file's (R1-01).
  if (values.length === 0 || values.some((v) => v !== values[0])) return null;
  return httpDay(values[0]);
}

function main(argv) {
  const [file] = argv;
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    process.stderr.write(`No headers to read at ${String(file)}: the file has no date.\n`);
  }
  process.stdout.write(`${lastModifiedDay(text) ?? '-'}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
