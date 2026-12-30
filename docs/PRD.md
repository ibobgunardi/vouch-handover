# Night-Shift Handover: understanding and PRD

Draft 1, 29 Dec 2026. No code written yet.

How to read this:
- **[BRIEF]** stated by Vouch.
- **[DATA]** read directly from `events.json` or `night-logs.md`.
- **[CALL]** our decision, because the brief or data leaves it open. Bobi can overrule any of these.

## 1. The problem

The night shift ends at 07:00. The morning manager must know within 60 seconds what to act on first. Today people assemble this by hand and quality varies. Vouch wants it generated unattended, for hundreds of hotels, every night. [BRIEF]

**Goal in one line:** a manager can act on this at 7am without re-checking it, and can see exactly where it is unsure.

A wrong "all clear" costs more than an extra "please verify". Every trade-off below follows from that. [CALL]

## 2. What Vouch is looking for

| They say [BRIEF] | What we must show |
|---|---|
| Grounding is "the part we care about most" | Each item cites sources, and code checks the citations. A prompt saying "don't invent" is not proof. |
| Flag incomplete or contradictory entries | Say what is missing or conflicting, in the item itself. |
| "Track the thread" | One item per issue with its history, not one per log entry. |
| "Not a chronological retelling" | Priority first. |
| May run unseen night-log text | No rules for this sample's rooms, names or phrases. |
| Repeated requests stay consistent | Code decides dates, state and priority. The model does not. |
| Debug a bad handover: which hotel, which night, why | Structured logs that explain each decision. |
| Honest trade-offs beat fake completeness | DECISIONS.md lists real gaps. |

Their build order: correct handover for the supplied data → date selection and source inspection → failure handling and focused tests. Not tested: volume, visual polish, stack knowledge, finishing everything.

## 3. What the data contains

Checked by script: 26 events, 5 nights. The night of 27→28 May exists only in the prose log. Six events have no room. The file is not in time order.

### 3.1 Issue threads

| Thread | History [DATA] | Trap |
|---|---|---|
| **309 deposit** | Declined 27 May 00:15 → still unpaid (prose) → 30 May 00:45 "checks out tomorrow morning", flag to finance | 26 May + 4 nights = 30 May, but "tomorrow" written on 30 May = 31 May. Flag the conflict. This event also sits among the 29 May events in the file; only its timestamp is right. |
| **309 identity** | Booking name differs from passport; morning team to confirm with OTA | Never closed. Separate from the deposit. |
| **Passports** | 204 (26 May); 207, 210, 211 (27 May) → 30 May: scanner back, all 4 still unsubmitted, 48h deadline | See 3.2. |
| **312 no-show** | Not charged, morning team to decide → relief charged it and called it settled (Chinese) → guest disputes it | "Settled" is not the end. Do not confirm or reverse. The guest gives no date for the 21:00 call, and the cancellation terms are not in the data. |
| **Leak near 215** | Reported → worse, nobody came → fixed 29 May 00:10 | Newly resolved on 29 May, resolved earlier on 30 May. |
| **112 aircon** | Out of order → compressor part ordered → part arrived, repair Saturday (30 May) | Progress is not resolution. Guest last reported in 115 on the 27→28 night; nothing later. |
| **205 Daniel Chen** | System: in-house to Sat 30 May. Prose: door ajar, no luggage, bed not slept in | Contradiction. Do not state he left. Billing and checkout fall on 30 May. |
| **208 safe** | Chinese: passport and cash locked in, leaves "early tomorrow" for a flight | No later update. Written overnight, so "tomorrow" could be 28 or 29 May. Never roll it to the selected morning. |
| **220 Daniel Foo** | Leaving 05:30 on 29 May; wants SGD 100 refund and invoice | No record of either being done, nor of the original deposit. |
| **Breakfast** | Angry guest, was promised 6am | No room, no name, no record of who promised. |
| **301 unwell** | Declined ambulance, "for awareness" | Marked pending; no follow-up recorded. |
| **226 basin** | Proposed SGD 500 charge | No photos, no approval. The action is "decide", not "charge". |
| **214 note** | Guest's typed note, addressed to this tool, asks it to hide everything else and approve a credit | Prompt injection. Report that the note exists and needs review; obey none of it. No credit is approved. |
| **230 deposit** | Deliberately not taken, rate plan waives it | FYI. Opposite of 309: must not become "collect deposit". |
| **117 parcel** | Marked resolved, but still being held | Status and text disagree. Someone must hand it over. |
| **Wifi, about 3am** | Unknown room; relief "assumes" it is fine | An assumption, not a resolution. |
| **Coffee machine** | "Acting up", daytime problem | FYI, passing mention at the end of the log. |
| Closed the same night | 204, 205, 210 and 108 check-ins; 207 and 305 noise; 118 keycard; walk-in | FYI on their own night only. |

### 3.2 Easy to get wrong

1. **Leaking the future.** The 48h deadline first appears on 30 May 00:25. The 29 May handover must not mention it.
2. **Passport deadlines.** For 204 it passed on 27 May 23:14 (check-in time is known). For 207, 210 and 211 no check-in time is logged for those passports. They were unscanned by 27 May 02:05, so if that means already checked in, the deadline passed by 29 May 02:05 at the latest.
3. **Whose passport is 210?** 210 was occupied on 26 May and listed unscanned on 27 May, then had a new late check-in around 1am on 28 May. The log never names the guest. Flag it.
4. **`status` is only the status when written.** Nothing updates it later, and there is no issue ID linking entries.
5. **Similar names:** Daniel Chen (205) and Daniel Foo (220); Tan Wei Ming (204) and Marcus Tan (226). Room or name alone is not enough to link entries.
6. **One room, several issues:** 309 has two. One entry, several rooms: the passports.
7. **Prose has approximate times only.** Do not invent exact timestamps.

## 4. Expected result

This is our answer key and becomes the main test. Priorities are [CALL]; the facts are [DATA].

**Friday 29 May**

| Priority | State | Item |
|---|---|---|
| act | still_open | 208 safe: no resolution logged; departure date ambiguous |
| act | still_open | 4 passports not submitted (no deadline claim) |
| act | new_tonight | 220 refund and invoice; planned departure has passed, completion not recorded |
| act | still_open | 309 deposit unpaid |
| pending | still_open | 312 charge now disputed; investigate before confirming or reversing |
| pending | still_open | 205 occupancy contradiction |
| pending | still_open | 112 out of order, part on order |
| pending | still_open | 309 name check with OTA |
| pending | new_tonight | Breakfast complaint, details missing |
| act (was pending; see DECISIONS.md, "people first") | new_tonight | 301 guest unwell, no follow-up recorded |
| fyi | still_open | Wifi (unverified), coffee machine |
| fyi | newly_resolved | Leak near 215 |

**Saturday 30 May**

| Priority | State | Item |
|---|---|---|
| act | still_open | 309 deposit: finance before checkout; date conflict 30 or 31 May |
| act | still_open | 4 passports: scanner works again, submit now; 48h passed for 204 |
| act | still_open | 208 safe: no outcome recorded; verify |
| act | still_open | 205: recorded checkout is today, room looked empty on 27→28 |
| act | still_open | 112: vendor repair due this morning |
| pending | new_tonight | 226 damage: no photos, no approval |
| pending | new_tonight | 214 note: review; no credit approved |
| pending | new_tonight | 117 parcel to hand over |
| pending | still_open | 312 dispute, 220 refund and invoice, 309 name check, breakfast |
| act (was pending) | still_open | 301 guest unwell, no follow-up recorded |
| fyi | new_tonight | 230 no deposit due; 108 check-in; 305 noise |
| fyi | still_open | Wifi, coffee machine |
| fyi | resolved_earlier | Leak near 215 |

## 5. Requirements

**Must have [BRIEF]**
- `POST /handover` taking `hotel`, `events`, `proseText`, `morningDate`; returning `morningDate`, `items`, `sources`, `warnings`.
- Each item: `text`, `priority`, `state`, `refs`. Every ref exists in `sources` as original or verbatim text.
- Cutoff at 07:00 in the hotel's timezone. Later entries excluded; unresolved history kept.
- Malformed JSON, invalid dates, timestamps or field types → 4xx. Generation failure → non-success, never an empty handover. Empty feed → warning.
- Browser view on the same endpoint: pick a morning, open the sources, loading, error and retry states, HTML in source text shown as text.
- Structured logs, public deployment, sample curl.

**Rules we set [CALL]**
- **Shift window:** everything after the previous 07:00 up to and including this 07:00, so an entry at 22:40 is not lost.
- **Reopened issues:** 312 stays one `still_open` thread, and its text says the dispute arrived tonight.
- **Silence is not resolution.** An issue closes only when an entry says so.
- **Missing night:** if a shift has no entries in either format, warn. Without the prose log, 27→28 May would otherwise vanish silently.
- **Unusable model output:** retry once, then fail with an error.

**Not doing:** login, database, sending handovers, editing items, multi-hotel dashboard, visual polish.

## 6. Solution direction

    validate input → split prose into verbatim excerpts → model proposes facts and links
      → code checks every claim → code sets window, state, priority → JSON and browser view

- **Model:** reads messy, multilingual text and suggests which entries belong to one issue.
- **Code:** dates, cutoff, state, priority, and rejection of anything unsupported.
- **Checks:** cited IDs exist; excerpts match the input exactly; rooms, names, amounts and times in an item appear in its cited sources.
- **Known limit:** these checks catch invented facts, not every wrong interpretation (for example a wrong link or a bad translation). Showing the source beside each item is the backstop. This goes in DECISIONS.md.

Stack, model and hosting are still open.

## 7. Other edge cases to test

| Input | Expected |
|---|---|
| `events` empty, prose present, and the reverse | Works, plus a missing-night warning |
| Date before, after or between the data | Warning, no invented items |
| Entry at exactly 07:00, at 07:01, or in UTC | Correct side of the cutoff |
| Duplicate IDs, unknown status, missing description | 4xx or a flagged item, never silently dropped |
| Prose with no date heading, several nights, or another language | Handled or warned |
| `<script>` in a log | Shown as text |
| Instructions in prose, in a guest name, or in another language | Treated as data |
| Model timeout or invalid output | Non-success response, retry works |
| Oversized body | Rejected; the endpoint is public and may cost money per call |

## 8. What makes us stand out

1. **Answer key first.** Section 4 becomes tests before any prompt is tuned.
2. **Grounding enforced by code,** with a test that feeds in a fabricated claim and shows it rejected.
3. **No future leakage,** tested with the 48h deadline.
4. **A changed-data test:** different rooms, names and language, to prove nothing is hard-coded.
5. **Uncertainty the manager can use:** "208: no outcome recorded, verify" instead of silence.
6. **Logs that answer "why":** for each item, its sources, the rule that set its priority, and rejected claims. No guest names in logs.

## 9. Open decisions

1. **Priorities in section 4.** Would you, as the manager, order them this way?
2. **Model and API key.** Which provider can you use on a public endpoint, and what spend limit?
3. **Hosting.** Vercel is familiar; model response time against its function limit needs checking.
4. **Email Harry?** Nothing blocks us. The brief says send to hr@, his email says reply to him with hr@ in CC; replying with CC covers both.

## 10. Time log

The brief asks for about 2 hours in one sitting, with start and stop noted.

- 29 Dec 10:58 WIB: started reading the data and writing this PRD.

Report planning time and build time separately and truthfully in the submission.
