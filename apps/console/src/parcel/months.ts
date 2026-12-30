const MONTH = new Intl.DateTimeFormat('en-CA', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
/** '2026-11' as 'Nov 2026'. */
export function monthName(month: string) {
  const parts = MONTH.formatToParts(new Date(`${month}-01T00:00:00Z`));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('month').replace('.', '').slice(0, 3)} ${part('year')}`;
}
