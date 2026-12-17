# USD-to-IQD Tracker v2 (reliability preview)

A city-aware USD/IQD market rate API, not a trading feed. Public Telegram previews,
market news and exchange-company boards are unofficial sources. No user account,
payment, or production deployment change is required to run the tests.

## Run
Use Node.js 22 or 24 (CI uses 24).

```sh
npm install
npm test
npm start
# Optional: network-dependent diagnostic (no secrets required):
npm run audit:sources
```

Vercel can continue serving the existing files under `api/`. Express and Vercel
now use the same handlers from `lib/api.js`.

## Endpoints and Tabooga compatibility

- `GET /api/rates`: retains `marketRates`, `officialRate`, `cityAverages`,
  `unavailableCities`, `cities`, `averageMarketRate`, `fetchedAt`, `success`.
  City identifiers remain unchanged. Individual observations retain `id`,
  `channelId`, `label`, `city`, `ratePerUsd`, `ratePer100Usd`, `success`,
  `stale`, and `fetchedAt` where available.
- `GET /api/latest-iqd-rate?city=erbil`: returns the consensus for that city.
  Baghdad remains the default. HTTP 400 for unknown city; 502 when no fresh
  consensus. Retains numeric `ratePerUsd` and `ratePer100Usd`.
- New fields: `cityDetails`, `sourceHealth`, `regionalRates`, `status`.
  `cityDetails[city]` includes rate, confidence, source count, buy/sell if
  available, oldest accepted observation timestamp, and contributing source IDs.
- The combined endpoint returns HTTP 200 with `success:false` and
  `status:"unavailable"` when no validated city has a quote. Filter individual
  `marketRates` by `success === true`; prefer `cityAverages` for conversions.
  Stale, rejected and regional quotes must not be used as verified city rates.
- The optional `fx-sync.js` example keeps market/official values separate;
  `syncLocalMarketRate` still returns a number or null, and the new
  `syncLocalMarketRateDetails` returns metadata. Replace the placeholder URL.
  Persist last-known values per city. Tabooga's own client was not edited.
- **Intentional behavior changes:** stale market rates no longer count as
  successful; regional quotes are separate; the old average field is now a
  robust median; a city can be unavailable rather than silently guessed.

## Detection and quality policy

- Arabic and Sorani spelling/number normalization, decimal preservation, explicit
  source denominations where known, full numeric token matching, date and
  non-USD context rejection, city boundaries including excluded cities.
- Telegram post-level timestamp and link extracted from scoped message markup.
  Facebook support uses its API timestamp, if configured.
- A recent successful HTTP response does not make the price current.
  Four-hour freshness default; last-known window 48 hours; reject future dates
  beyond five minutes. Configure `RATE_FRESH_HOURS` (1–24).
- Regional values are explicitly marked rather than copied into Erbil, Duhok,
  and Sulaymaniyah. Unknown publication times are diagnostics-only.
- Median with 1.5% deviation threshold and strict majority; conflict if there
  is no agreeing majority. One vote per configured source group. Confidence
  low/medium/high by accepted source count (1/2/3+), not a calibrated probability.
  Sources can repost the same information; this heuristic does not prove independence.
- Buy/sell pair validation rejects reversed sides and spreads over 5%.
  Different quote kinds (mid, one-sided, unknown) are exposed separately;
  aggregated buy/sell requires complete pairs.
- Network requests: 4.5s timeout per attempt, at most one retry for transient
  failures, 5-minute per-instance cache and failure cooldown, in-flight deduplication.
  No cross-instance rate limit is guaranteed.
- Source observation snapshots are available via optional durable storage.
  Cache is not an audit history or proof of consensus; expired and failed-cache
  entries are not live. HTML parsing is scoped/token-based, not a complete DOM.

## Source audit — 17 December 2026

Live adapter checks at approximately 12:42 Iraq time:
- **Shafaq News** (new): Economy listing and recent article discovery worked;
  publication at 07:58:52 UTC, Baghdad midpoint 1680 and Erbil 1680.5 IQD/USD.
  Uses published market-survey buy/sell figures, not opening-session comparison.
  Publication time is not necessarily exact observation time. News is periodic.
  https://www.shafaq.com/en/Economy
- **DinarLive Erbil** (new): documented item 5 ($100), HTTP 200, returned
  168200 with timestamp 2026-12-17 09:30:08 without timezone. Conservative
  assumption: Iraq local (+03:00); configurable with
  `DINARLIVE_TIMESTAMP_OFFSET`. It yielded 1682 IQD/USD.
  Baghdad, Duhok, Kirkuk and Sulaymaniyah were also tested earlier today but
  returned July 30, 2026 timestamps, so they are not enabled.
  https://dinarlive.com/en/documentation
- **Khaki Shaqlawa**: HTML board accessible and IQD row parsed (midpoint
  1680.75 on audit); no confirmed price publication timestamp, so display
  as unknown freshness, excluded from consensus.
- **Telegram**: all nine existing feeds returned HTTP 403 from the execution
  environment. Public search previews did show multi-city board layouts for
  dollariraqi and dollar_price. Parser regressions cover these formats but
  direct production-region accessibility and actual timestamps still require
  preview deployment validation. Sources retained, not presumed live.
- **Tekan**: returned HTML rather than usable JSON; remains disabled.
- **IQWealth** (iraqsm.com): API returned 401 (key required); documented
  free delayed/limited access. Not enabled; confirm entitlement first.
  https://iraqsm.com/en/developers
- More Telegram candidates: @iraqborsa (different handle from @iqborsa)
  and @Mosul_Mosul1. Direct verification inadequate; the latter is general
  news, not a dedicated feed. Neither enabled.
- CBI official sell-to-banks rate: 1510 IQD per USD effective 7 October 2026,
  based on https://cbi.iq/news/view/3355 and the CBI homepage. The configured
  value replaces 1310, is separate from market quotes, and can be overridden
  with `OFFICIAL_RATE_IQD`. This is not an automatic live CBI fetch.

Live values are point-in-time checks, not a promise of future availability.
Respect upstream terms, attribution and rate limits. DinarLive documents a
10 requests/min/IP cap. Prefer a centrally scheduled refresh and shared cache
for heavier traffic; Vercel warm-instance caching alone is not durable.

## Optional persistence

For a local Express server, set `RATE_CACHE_DIR` to a trusted private persistent
directory. For a Supabase-backed tracker, apply `sql/snapshots.sql` to a dedicated
project, set `RATE_SUPABASE_URL` and `RATE_SUPABASE_SERVICE_KEY` **server-side**.
Never expose the service key in Tabooga or browser code. No database is provisioned
automatically; no existing Supabase project is changed. Without configuration,
the cache is memory-only. Snapshots store latest source observations, not
historical series. To scale further, add scheduled collection and observation
history with retention and shared coordination.

## Before merging

Run tests and inspect GitHub Actions. Verify the branch in a non-production
environment, especially Telegram access, DinarLive timezone, Shafaq format
and actual Tabooga client behavior with unavailable/stale sources. Do not
deploy or merge solely on fixture success.
