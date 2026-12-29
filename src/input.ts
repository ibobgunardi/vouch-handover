import { z } from "zod";
import { addDays, datesIn, isRealDate, localTime, morningOf } from "./time.ts";

const text = (max: number) => z.string().max(max);

export const requestSchema = z.object({
  hotel: z.object({
    id: text(100).min(1),
    name: text(200).min(1),
    timezone: z.string().regex(/^[+-](0\d|1[0-4]):[0-5]\d$/, "must be an offset such as +08:00"),
  }),
  events: z
    .array(
      z.object({
        id: text(100).min(1),
        timestamp: z.iso.datetime({ offset: true, message: "must be an ISO timestamp with an offset" }),
        type: text(100),
        room: text(50).nullish(),
        guest: text(200).nullish(),
        description: text(5000).nullish(),
        status: text(50).nullish(),
      }),
    )
    .max(1000),
  proseText: text(60_000),
  morningDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD")
    .refine(isRealDate, "is not a real calendar date"),
});

export type HandoverRequest = z.infer<typeof requestSchema>;

// One log entry in either format. `text` is always the original wording.
export type Entry = {
  id: string;
  kind: "event" | "prose";
  morning: string | null; // handover morning of the shift it was logged in; null when the log gives no date
  time: string | null; // hotel-local time, structured events only
  at: number; // sort key
  text: string;
  type?: string;
  room?: string | null;
  guest?: string | null;
  status?: string | null;
};

const isHeading = (block: string, near: string) => {
  if (block.includes("\n") || block.length > 140) return false;
  if (/^#{1,6}\s/.test(block)) return true;
  return /^\W*(night|shift|date)\b/i.test(block) && datesIn(block, near).length > 0;
};

// Split free text into verbatim excerpts: one per paragraph or bullet, dated by the heading above it.
export function splitProse(prose: string, near: string) {
  const entries: Entry[] = [];
  const undatedHeadings: string[] = [];
  let morning: string | null = null;
  let seenDate = false;
  const blocks = prose
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n|\n(?=\s*(?:[-*•]|\d+[.)])\s+)/)
    .map((b) => b.trim())
    .filter((b) => b && !/^[-*_=\s]+$/.test(b));

  const push = (raw: string) => {
    const body = raw.replace(/^(?:[-*•]|\d+[.)])\s+/, "").trim();
    if (body) entries.push({ id: `prose_${entries.length + 1}`, kind: "prose", morning, time: null, at: 0, text: body });
  };

  for (const block of blocks) {
    const [first = "", ...rest] = block.split("\n");
    const heading = isHeading(first, near) ? first : null;
    if (!heading) {
      // A quoted introduction above the first dated night describes the file, not a shift.
      if (!seenDate && block.split("\n").every((l) => l.startsWith(">"))) continue;
      push(block);
      continue;
    }
    const dates = datesIn(heading, near);
    if (dates.length) {
      seenDate = true;
      // "Night of 27 May → morning 28 May" names the morning; a single date is the evening the shift started, unless it says morning.
      morning = dates.length > 1 ? dates.at(-1)! : /morning/i.test(heading) && !/night/i.test(heading) ? dates[0]! : addDays(dates[0]!, 1);
    } else if (seenDate || !/^#\s/.test(heading)) {
      morning = null;
      undatedHeadings.push(heading);
    }
    if (rest.length) push(rest.join("\n"));
  }
  return { entries, undatedHeadings };
}

export function toEntries(req: HandoverRequest) {
  const tz = req.hotel.timezone;
  const events: Entry[] = req.events.map((e) => ({
    id: e.id,
    kind: "event",
    morning: morningOf(e.timestamp, tz),
    time: localTime(e.timestamp, tz),
    at: Date.parse(e.timestamp),
    text: e.description ?? "",
    type: e.type,
    room: e.room ?? null,
    guest: e.guest ?? null,
    status: e.status ?? null,
  }));
  const { entries: prose, undatedHeadings } = splitProse(req.proseText, req.morningDate);
  // Prose has no exact times: place it at the end of its shift, in written order.
  prose.forEach((p, i) => (p.at = p.morning ? Date.parse(`${p.morning}T07:00:00${tz}`) - 1000 + i : i));
  const taken = new Set(events.map((e) => e.id));
  for (const p of prose) while (taken.has(p.id)) p.id = `x${p.id}`;
  return { entries: [...events, ...prose].sort((a, b) => a.at - b.at), undatedHeadings };
}
