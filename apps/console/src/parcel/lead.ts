// What a line of the Overview is read for (F-556): the answer it opens with, set apart from the words
// that explain it. A line that opens with no answer (a dash, "No …", a name) is all of one weight.

const ANSWER =
  /^(?:C\$[\d.,]*\d(?: million|\/ha)?|\d[\d.,]* (?:km\b|of \d+ zones offered|agreements?\b|producing wells?\b))/;
const STOPS = 'No surface access';

export function leadOf(text: string): { lead: string; stops: boolean; rest: string } {
  const stops = text.startsWith(STOPS);
  const lead = stops ? STOPS : (ANSWER.exec(text)?.[0] ?? '');
  return { lead, stops, rest: text.slice(lead.length) };
}
