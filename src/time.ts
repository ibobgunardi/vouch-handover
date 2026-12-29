const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const SHIFT_END_HOUR = 7;

export function offsetMs(tz: string): number {
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(tz)!;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * HOUR + Number(m[3]) * 60_000);
}

export function isRealDate(iso: string): boolean {
  const t = Date.parse(`${iso}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === iso;
}

export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

const local = (ts: string, tz: string) => new Date(Date.parse(ts) + offsetMs(tz));
export const localDate = (ts: string, tz: string) => local(ts, tz).toISOString().slice(0, 10);
export const localTime = (ts: string, tz: string) => local(ts, tz).toISOString().slice(11, 16);

// The handover morning an entry belongs to: the first 07:00 (hotel time) at or after it. 07:00:00 itself still belongs to the ending shift.
export function morningOf(ts: string, tz: string): string {
  return new Date(Date.parse(ts) + offsetMs(tz) - SHIFT_END_HOUR * HOUR - 1 + DAY).toISOString().slice(0, 10);
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");

export const prettyDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]!.replace(/^./, (c) => c.toUpperCase())}`;
};

// Calendar dates written in a line of text. A date without a year takes the year that puts it closest to `near`.
export function datesIn(text: string, near: string): string[] {
  const found: { at: number; iso: string }[] = [];
  const add = (at: number, year: number | undefined, month: number, day: number) => {
    const y = Number(near.slice(0, 4));
    const options = (year ? [year] : [y - 1, y, y + 1]).map((v) => `${v}-${pad(month)}-${pad(day)}`).filter(isRealDate);
    const dist = (iso: string) => Math.abs(Date.parse(iso) - Date.parse(near));
    options.sort((a, b) => dist(a) - dist(b));
    if (options[0]) found.push({ at, iso: options[0] });
  };
  const mon = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) add(m.index, Number(m[1]), Number(m[2]), Number(m[3]));
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${mon}(?:\\s+(\\d{4}))?\\b`, "gi")))
    add(m.index, m[3] ? Number(m[3]) : undefined, MONTHS.indexOf(m[2]!.toLowerCase()) + 1, Number(m[1]));
  for (const m of text.matchAll(new RegExp(`\\b${mon}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*:)(?:,?\\s+(\\d{4}))?`, "gi")))
    if (!found.some((f) => f.at <= m.index && m.index - f.at < 8)) add(m.index, m[3] ? Number(m[3]) : undefined, MONTHS.indexOf(m[1]!.toLowerCase()) + 1, Number(m[2]));
  for (const m of text.matchAll(/(\d{1,2})月(\d{1,2})[日号]/g)) add(m.index, undefined, Number(m[1]), Number(m[2]));
  return found.sort((a, b) => a.at - b.at).map((f) => f.iso);
}
