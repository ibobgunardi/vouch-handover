# Decisions

## Built and skipped

Built: the API, reconciliation across nights, source checks, the browser view, structured logs, offline tests and a live check against an answer key written before any code.

The browser view is one column: short titles to scan, and each item opens in place to show its evidence. The first version had a side panel with a second scrollbar and unlimited titles; it was hard to use, so it was replaced. Its tour finds its examples by what a handover contains, not by room number.

Skipped on purpose: login, a database, editing or sending handovers, a multi-hotel dashboard and visual polish. None of them makes one handover more trustworthy.

## Reconciliation across nights

The log has no issue IDs, and `status` is only true at the moment of writing. So the model proposes which entries belong together and what each one does (opened, update, resolved, assumed resolved, reopened, info). Code then replays them in time order:

- An issue closes only when an entry says it was done. Silence and "I assume it's fine" keep it open.
- A record still marked unresolved or pending cannot close an issue, whatever the model says.
- Room 312 was "settled" on one night and disputed on the next, so it is open again.
- A shift is everything after the previous 07:00 up to and including this one, so an entry at 22:40 is not lost.

## Grounding

| Risk | What stops it |
|---|---|
| Invented number, room, amount or name | Must appear in the cited entries. The model gets one correction; after that the original text is shown instead. |
| Urgency without evidence | An urgency signal counts only with an exact quote from a cited entry. |
| Missing entry, or a model that obeys a planted "all clear" | Every visible entry must be accounted for. Leftovers appear verbatim; an open record cannot be dismissed. |
| Facts from the future | Later entries are removed before the model call. The 48-hour passport deadline, first logged on 30 May, cannot appear on 29 May. |
| "Tomorrow" sliding to the wrong day | Resolved from the original entry. Written after midnight, it is flagged with both possible dates. |
| One item hiding several unrelated notes | An item citing 3 or more excerpts from one night's written log is taken apart and each is shown on its own. A backup model did this on the live site. |
| Provider failure | 502 with an explicit "not an all-clear", never an empty list. |

**What this does not catch:** a wrong interpretation made only of real words, such as linking two unrelated entries or a mistranslation, and numbers spelled out as words. The original text beside every item is the backstop, helped by the second check below.

## Second check: a tested bet

The first idea was one AI that picks the model and another that does the work. We dropped it: every request is the same job, so routing adds a call and a point of failure without a real choice to make.

Instead, a second AI pass compares the finished handover with the original log. It can only add a pointer ("Second check disagrees, compare with…") and must quote the log exactly. It cannot change, hide or reorder anything, and if it fails the handover still goes out marked `secondCheck: "not_done"`.

The pass mark was set before the first run: catch at least 4 of 5 planted mistakes, with at most 1 false alarm on a correct handover (`scripts/check-review.ts`).

| Reader | Planted mistakes caught | False alarms on a correct handover |
|---|---|---|
| Nemotron 3.5 Super (another vendor) | no valid answer in 2 runs | 16 in the 1 run that finished |
| Gemini 3.5 Flash-Lite (another vendor) | 1/5 in each of 3 runs | 0 in each of 3 runs |
| `particle-1` | 4/5 in each of 3 runs | 0 in each of 3 runs |

So `particle-1` does it, although it is usually also the writer. That makes the check less independent than I wanted: it may share the writer's blind spots. The mistake it missed, an item left out entirely, is already prevented by code. Several other calls were refused because the free pool was busy.

## Where AI helped, and one thing I checked

AI helped most with reading mixed-language prose and linking entries that share no ID. The code was written with Claude Code; see the commit trailers.

**Claim checked:** the model was supposed to mark overdue legal reports as urgent. **Checked against:** `test/answer-key.ts`, with `npm run test:live`. **Result:** in one of two 29 May runs it left the signal out, and four unsubmitted passports dropped from `act` to `pending`. **Fix:** an open record of type `compliance` is now urgent by rule, with a unit test (commit `54a1550`). The next live run scored 13/13.

## Changed after review: people first

The reviewers tested a guest with chest pain, and it was not listed as urgent. They were right. The urgency rules covered building hazards, blocked guests, legal reports and money, but not a person's health. The answer key had the same blind spot: it expected room 301 (unwell, declined an ambulance) under `pending`, so a full score proved nothing about this.

- **New top rule, `person_at_risk`.** Illness, injury, falls, violence, and fire or gas come before everything else.
- **Code checks it too** (`src/safety.ts`): a word list in English, Indonesian, Chinese and Japanese works even when the model gives no signal. It leans towards false alarms on purpose.
- **"Resolved" does not hide it.** A closed medical or safety event is still listed first on its own morning, with "check how they are".
- **Answer key changed:** 301 is now `act` on both mornings, for the reason above.

They also saw a wifi complaint and room 205's check-in go missing in some runs. The model could set a written note aside, or close it although the writer only assumed it was fine. Code now refuses both for longer notes, and attaches a finished check-in to the open item about the same room and guest.

Checked with `test/unit/safety.test.ts` and `test/fixtures/safety.json`, a hotel written for this with emergencies among ordinary urgent work. `particle-1` and Gemini Flash-Lite each put all four emergencies first, in one run each.

## Results

Last live run per morning, after the safety change, `particle-ai/particle-1:free`: 29 May 13/13, 30 May 17/17. A second hotel with other rooms, another timezone, Indonesian and Japanese entries and a planted instruction was read by eye and was correct (`test/fixtures/unseen.json`). These are few runs of one model, not a reliability figure.

I relaxed one check after seeing results: the passports may be two correct items instead of one, as long as each has the right state and priority.

## Known limits

- **The safety word list is not complete.** Unusual wording or another language depends on the model alone.
- **Short remarks can still be set aside.** The check on dismissed notes covers those with a number or at least 25 words. In the latest runs Gemini Flash-Lite left out the coffee machine note on both mornings; it is then listed in `notShown`.
- **Free models.** Shared free pools return 429 at busy times and answer in 30 to 70 seconds. A busy model is asked up to 3 more times over 24 seconds, then a backup on another provider takes over; when the daily free limit is reached, it switches at once. `writtenBy` in the response names the model, and backup answers are cached for 10 minutes instead of 14 days.

  | Model (free tier) | 29 May | 30 May | Time |
  |---|---|---|---|
  | `particle-1` (OpenRouter), first choice | 13/13 | 17/17 | 35 to 91 s |
  | Gemini 3.5 Flash-Lite, first backup | 10/13 | 16/17 | 8 to 19 s |
  | Nemotron 3.5 Super (NVIDIA), second backup | 12/13 | 14/17 | 65 to 90 s |

  These are latest single runs; Nemotron was not rerun after the safety change. Gemini 3.8 Flash scored 13/13 once but was too slow or overloaded in every other try. On its free tier, Google may use the input to improve its products. Production needs a paid model.
- **Consistency.** State and priority rules are fixed, but the model still chooses groupings and signals. Identical requests are served from a cache; a changed input is read afresh.
- **Prose dates** are read from headings in English, ISO or Chinese style. Other formats are kept, flagged as undated and warned about.
- **Time limits** such as "48 hours" are recognised in English only.
- **Public endpoint:** 1 MB body limit, but no login or per-caller rate limit.
- **Guest data** goes to a third-party model and stays in the cache for up to 14 days. A real hotel needs an agreement covering that.

## Hours 3 to 6

1. A paid model with a no-training agreement, scored on many more labelled nights and repeated runs.
2. Rate limiting and per-hotel keys.
3. A "this is wrong" button for the manager, feeding corrections into the answer key.
4. An alert when a hotel's night is missing or its handover fails.

## What surprised me

The checker we expected to be best was the worst. We assumed a second model from another vendor would be the more independent reviewer. Nemotron raised 16 false alarms on a correct handover, and Gemini Flash-Lite caught 1 of 5 planted mistakes. Without a pass mark set in advance, we would have shipped one of them because it sounded right.

The second surprise came from the live site: a weaker backup answer overwrote a perfect one in the cache. Every offline test was green, and we only saw it by opening the page again.

## Time

29 December 2026, 10:58 to 13:13 WIB: about 2 hours 15 minutes including planning, so slightly over the 2 hours. The core service took about the first hour; the rest went into the live deployment, backup models and the browser view.
