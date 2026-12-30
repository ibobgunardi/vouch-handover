# Night-shift handover

Turns a hotel's structured events and free-text night logs into an action-first handover for the 07:00 manager. Every item links to its original log entries.

- Browser view: https://vouch-handover-sand.vercel.app
- In the browser view, "Take the tour" walks through the difficult cases in about two minutes.
- API: `POST https://vouch-handover-sand.vercel.app/handover`

```sh
curl -s https://vouch-handover-sand.vercel.app/data/sample-request.json | curl -s -X POST https://vouch-handover-sand.vercel.app/handover -H 'Content-Type: application/json' -d @-
```

The first request for a given input takes 30 to 70 seconds on a free model; repeats come from a cache.

## Run it

Node 24. Copy `.env.example` to `.env` and add an OpenRouter key; Gemini and NVIDIA keys enable the backups.

```sh
npm install
npm run dev          # http://localhost:3130
npm test             # offline, scripted model
npm run test:live    # real model against test/answer-key.ts
node --env-file=.env scripts/run-file.ts test/fixtures/unseen.json   # a hotel the code was not written for
node --env-file=.env scripts/run-file.ts test/fixtures/safety.json   # emergencies must come first
```

## How it works

1. `src/input.ts` validates the request and splits prose into verbatim excerpts dated by their heading.
2. `src/handover.ts` removes everything after 07:00 on the requested morning, before the model sees anything.
3. `src/model.ts` asks a model to group entries into issues and word them.
4. `src/handover.ts` checks that answer against the sources, then sets state, dates and priority in code.
5. `src/review.ts` has a second AI pass compare the result with the log. It can only add warnings.

Extra response fields: `action` and `summary` (the two halves of `text`), `flags` (gaps, contradictions, unclear dates), `why` (the rule behind the priority), `notShown` (entries that did not become items) and `secondCheck` (`done` or `not_done`) and `writtenBy` (the model that read the log).

## Debugging a bad handover

Logs are one JSON object per line. Filter by `requestId` (also in the `X-Request-Id` header) or by `hotel` and `morning`:

- `input.read`: how many entries were visible and how many fell after the cutoff
- `model.read` / `model.failed`: model, duration and which checks failed
- `item`: source IDs, state, priority and `why`
- `review.done` / `review.failed`: what the second check found, or why it did not run
- `handover.failed`: the reason for an error response

See [DECISIONS.md](DECISIONS.md) for trade-offs and [docs/PRD.md](docs/PRD.md) for the analysis done before coding.
