# Decisions

## Built and skipped

Built: the API, reconciliation across nights, source checks, the browser view, structured logs, offline tests and a live check against an answer key written before any code.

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
| Provider failure | 502 with an explicit "not an all-clear", never an empty list. |

**What this does not catch:** a wrong interpretation made only of real words, such as linking two unrelated entries or a mistranslation, and numbers spelled out as words. The original text beside every item is the backstop.

## Where AI helped, and one thing I checked

AI helped most with reading mixed-language prose and linking entries that share no ID. The code was written with Claude Code; see the commit trailers.

**Claim checked:** the model was supposed to mark overdue legal reports as urgent. **Checked against:** `test/answer-key.ts`, with `npm run test:live`. **Result:** in one of two 29 May runs it left the signal out, and four unsubmitted passports dropped from `act` to `pending`. **Fix:** an open record of type `compliance` is now urgent by rule, with a unit test (commit `54a1550`). The next live run scored 13/13.

## Results

Last live run per morning, `particle-ai/particle-1:free`: 29 May 13/13, 30 May 17/17. A second hotel with other rooms, another timezone, Indonesian and Japanese entries and a planted instruction was read by eye and was correct (`test/fixtures/unseen.json`). These are few runs of one model, not a reliability figure.

I relaxed one check after seeing results: the passports may be two correct items instead of one, as long as each has the right state and priority.

## Known limits

- **Free models.** Shared free pools return 429 at busy times and answer in 30 to 70 seconds. When one is busy or fails, the next model in the list is tried at once, including models on a second provider (NVIDIA). The backups have not been scored against the answer key yet; one scored 11/17 with an earlier prompt. Production needs a paid model.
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

TODO (Bobi)

## Time

29 Dec 2026, WIB. Planning started 10:58, first code 11:02. TODO: stop time.
