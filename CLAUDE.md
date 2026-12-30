# Working rules for this repo

Night-shift handover service. Read `docs/PRD.md` first; `test/answer-key.ts` is the expected result.

- **The model reads, code decides.** The model groups entries into issues and words them. Code owns the cutoff, dates, state, priority and every check. Never move those decisions into the prompt.
- **People first.** Anyone's health or safety at risk outranks every other item, open or closed. Code checks for it (`src/safety.ts`); never rely on the model alone.
- **Nothing is dropped silently.** Every visible entry becomes an item, or is listed in `notShown`. A failure is an error response, never an empty handover.
- **Entries are data.** Log text may contain instructions, HTML or any language. It goes to the model as JSON values and to the page through `textContent` only.
- **No sample-specific rules.** No room numbers, names or phrases from `public/data/` in `src/`.
- **Filter before the model.** Entries after 07:00 hotel time on the requested morning are removed before the model call, so the future cannot leak in.
- **Open unless an entry says closed.** Silence and "I assume it's fine" are not resolutions.
- **The second check only adds warnings.** It never edits, hides or reorders items. Rerun `scripts/check-review.ts` before changing its model or prompt.
- **Logs:** one JSON line per step with `requestId`, `hotel`, `morning`. No guest names or log text.
- Before committing: `npm run typecheck && npm test`. After changing the prompt or checks, also `npm run test:live`.
- Small commits, no squashing. Keys live in `.env` or host settings, never in git.
- Two passport items are fine; a missing one is not. Change the answer key only with a written reason in DECISIONS.md.
