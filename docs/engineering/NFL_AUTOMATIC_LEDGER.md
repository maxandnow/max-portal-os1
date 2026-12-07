<!-- coderabbit-ai-generated:v1 -->

# Automatic NFL model ledger

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f43f549596e5827916383739bc4411bceb3089136bb1f93f5acffa4693fe54f8 -->

The Portal Worker checks the nflverse schedule source every ten minutes through its existing scheduled handler when `NFL_AUTO_LEDGER_ENABLED=true`. When a provider key is configured, new automatic picks also require an unambiguous provider quote no older than 15 minutes; their matched price and timestamp are stored separately in an append-only table. Existing records are not changed.

<!-- /coderabbit-ai-generated:v1 --> For each eligible pregame game it records the separately versioned experimental ATS model's first available pick, source file hash, source update and fetch times, and the source-reported kickoff. The database rejects inserts after kickoff or when the source file is older than 15 minutes. Identical scheduled retries cannot create duplicate predictions; predictions form an append-only SHA-256 chain. The prepared time is supplied by the Worker immediately before insertion; this is not an independent timestamp authority.

The automatic ledger is shared with authenticated staff and is separate from the Governor's owner-scoped manual ledger. It does not place a bet, record a personal wager or claim an actual sportsbook price. Confidence and closing line are explicitly unavailable. The model's 2024 and 2025 ATS results were approximately 48.0% and 48.9% excluding pushes on archived lines whose timing was not independently verified. These checks do not establish a betting edge.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:83d3859ec3754dd603a26626f517390b70332aae27ae05805a525b6026815c06 -->

The source provides scores but this integration does not have an independently verified final-status signal or a verified closing-line feed. It appends source-reported score observations, which can change, and displays their associated ATS result as **provisional**. Each update checks up to 1,000 predictions from the past 30 days for score changes. It does not automatically settle a bet, calculate verified CLV or report actual ROI. The original manual ledger's confidence, settlement and correction contracts remain in force.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:d5980b1b99b73267e1676ca16a27a96911ec92ee0235d8a5ace42578eb4a5e1e -->

The MAX-SPORTS page and BEEMAX slate load automatically and refresh while visible. The automatic ledger refreshes every minute while visible; the upstream model run uses the existing Worker schedule every ten minutes. A failed or stale source is shown in the ledger status and never authorizes a stale prediction. The display covers the latest 100 records and shows provisional counts grouped by model version, including scores from games still in progress. Win rate excludes pushes and is unavailable without wins or losses. Corrections update the displayed counts; they do not erase prior score observations. These counts are not verified performance or betting ROI. No external hash anchor is configured; a chain alone cannot detect a complete rewrite or truncation.

<!-- /coderabbit-ai-generated:v1 -->

The scheduled fetch uses GitHub API requests and Cloudflare Worker and D1 resources even when no page is open. The setting is enabled in the repository configuration as requested; it is not deployed by this change. Check account usage and limits against the $0 goal before release. To disable future automatic source requests, set `NFL_AUTO_LEDGER_ENABLED=false` and deploy that configuration. Past records are preserved. Rollback refuses to remove a ledger with recorded data.
