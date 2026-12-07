<!-- coderabbit-ai-generated:v1 -->

# NFL scores and odds provider

The existing Portal Worker can fetch The Odds API's NFL US spread markets and scores, including its completed flag, when the `ODDS_API_KEY` Worker secret is set and `NFL_AUTO_LEDGER_ENABLED=true`. Set the secret through Cloudflare's Worker secret controls, not a committed file or chat message. Without the secret the feed stays unconfigured; nflverse and the existing ledger continue unchanged.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ddf6cb6e5d41ea743fd97324ea63bbefad256ecc5fe03e87457d911232d35391 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:20b0835d6ef48021db7c2e3f9e8b7df1255b80dd94660697cee95cc34e5b8102 -->

The Worker polls at 05:30, 11:30, 17:30 and 23:30 UTC, at most once in each six-hour UTC slot. When a poll shares a tick with the automatic ledger, the ledger waits for the provider attempt to finish before reading the stored quotes. The same source and quote freshness requirements still apply after a failed poll.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 --> It reserves three credits before making a request: one for US spreads and two for scores including up to three days of completed games. It records failed reservations, permits no duplicate call in the same slot, and caps this Worker's reservations at 450 per UTC month. Continuous six-hour polling reserves at most 372 credits in any 31 days. This budget cannot control other clients using the same provider key, changes to provider pricing, or Cloudflare/GitHub usage. Six-hour polling may miss a pregame quote or delay a completed result; it is not a live odds service.

The displayed prices are snapshots from the alphabetically first bookmaker with a valid two-sided market and a market-level update timestamp. They are not necessarily the best price, the closing line, a tradable offer, or independently verified. <!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:9a6aab2bc57669ce7e767460a2b41bca81d067eda3b7a4665afabc10a3e41c72 -->

Scores with the completed flag are reported as completed by the provider and can be corrected. An unambiguous match by exact team names and kickoff time is displayed next to an existing automatic prediction, with a corresponding ATS result. Ambiguous or unknown team names are not matched. These observations are not used for ledger settlement or treated as independently verified.

<!-- /coderabbit-ai-generated:v1 --> <!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:3fb7be9df706c13209d7c0cb8324d0ff37b875f4a6112cda199bb47ee9d6fa09 -->

New automatic predictions use a fresh uniquely matched provider spread when the provider key is configured; their selected quote and price are stored append-only with the prediction. A missing or stale quote blocks a new prediction instead of falling back. Existing predictions remain unchanged. The nflverse model and source remain in use for historical inputs and provisional scores.

<!-- /coderabbit-ai-generated:v1 --> No bets are placed.

The worker stores sanitized append-only observations and request reservations in D1; the API key is not stored in those records or returned to clients. The rollback refuses to remove observations or quota reservations. The [provider's terms](https://the-odds-api.com/terms-and-conditions.html) permit dashboard use subject to restrictions on redistribution as a standalone data product. Verify the data and provider terms before commercial use.
