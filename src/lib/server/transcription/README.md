# `#lib/server/transcription`

The `site-service` path of voice input: a recording of at most one minute goes through
`POST /api/transcription` to Cloudflare Workers AI and comes back as text for the composer. It is off
until its three settings are present, and built so that it cannot create a bill.

## What Cloudflare says

Read on 2026-12-29 from Cloudflare's own pages; read them again before raising a bound.

| Fact | Source |
|---|---|
| 10,000 neurons a day are free on Workers Free and Workers Paid; the day starts at 00:00 UTC | developers.cloudflare.com/workers-ai/platform/pricing |
| Past them Workers Free answers an error (429, code 3036); Workers Paid bills $0.011 per 1,000 neurons | same page, and …/workers-ai/platform/errors |
| `@cf/openai/whisper-large-v3-turbo`: 46.63 neurons ($0.000513) per audio minute, offered on Workers Free | same page, and …/workers-ai/models/whisper-large-v3-turbo |
| Speech recognition: 720 requests a minute per account | …/workers-ai/platform/limits |
| Zero data retention for this model; content is not used for training; operational metadata may be kept | the model page, and …/workers-ai/platform/data-usage |

The call goes to Workers AI itself, never through AI Gateway, whose log can keep the content.

## Why it cannot bill

1. The account is on Workers Free, so Cloudflare refuses instead of billing. Only the owner can see
   the plan; `TRANSCRIPTION_CLOUDFLARE_PLAN` is their declaration of it. Changing the account to
   Workers Paid means removing the variable first: from then on only the site's own count protects.
2. `TRANSCRIPTION_BOUNDS` holds the site to 100 recordings a day. Each counts as a full minute: at most
   4,663 neurons, under half of the allowance. `transcription-bounds.gate.test.ts` holds that ratio.
3. The count is shared in Redis and charged before the call, never given back. When it cannot be
   read or written within two seconds, the recording is refused.
4. One call per recording, no retry. When Cloudflare reports the allowance as used, the site's day is
   closed and it is not asked again until the next one.

Uploads are uncompressed samples, so their size proves their length. The audio is held in memory for
the one call (the model takes it as base64 inside JSON) and is neither stored nor logged.

## The seven questions

- **Elimination, reuse:** no result can be known ahead or shared; recognition in the browser comes first.
- **Placement:** one function run per recording, at most 100 a day that reach Cloudflare. A Cloudflare
  Worker called directly by the browser would still need a ticket from this site for the session and
  the count, so the run stays, and it adds a second deployment, secret and counter.
- **Reduction:** 16 kHz mono; a silent recording is not sent; the offer travels in the account shell,
  not in a request of its own.
- **Bound:** length, size, 4 a minute and 20 a day per person, 100 a day for the site, 20 s for the answer.
- **Failure:** every refusal is final for that recording and leaves typing as it was.
- **Verification:** the gate above, the service and route tests, `tests/browser/site-transcription.spec.ts`.

## Switching it on

Done by the owner alone; the values never go into an issue or a chat.

1. Cloudflare dashboard, Workers & Pages → Plans: the account shows **Workers Free**. If it shows
   Workers Paid, stop: use another account or leave this off.
2. Workers AI → **Use REST API**: copy the account ID.
3. My Profile → API Tokens → Create Custom Token: permission **Account · Workers AI · Read** only, account
   resources limited to that account, an expiry date. Cloudflare's pages disagree on whether running
   a model needs **Workers AI · Edit** too; add it only if a test recording is refused.
4. Vercel → Settings → Environment Variables, Production: `TRANSCRIPTION_CLOUDFLARE_ACCOUNT_ID`,
   `TRANSCRIPTION_CLOUDFLARE_TOKEN` (sensitive) and `TRANSCRIPTION_CLOUDFLARE_PLAN=workers-free`. Then deploy.

Removing any of the three switches it off with the next deployment.
