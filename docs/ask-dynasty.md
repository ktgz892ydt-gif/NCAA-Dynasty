# Dynasty HQ and Ask Dynasty on Cloudflare

The existing [ask-dynasty Worker](https://ask-dynasty.p64zwdpy7n.workers.dev/) serves Dynasty HQ and the chat together after the first site deployment. The [GitHub Pages dashboard](https://ktgz892ydt-gif.github.io/NCAA-Dynasty/) stays available during the transition. Both use the same chat endpoints, OpenAI secret and usage counters.

## One-time setup

1. In **Workers & Pages → ask-dynasty**, confirm that **Bindings → LIMITS** points to your original D1 database. Note its name. Check **Settings → Variables and Secrets** for the encrypted production secret `OPENAI_API_KEY`. Leave the key there. Never paste it into the code, GitHub, or build variables.
2. If the Worker is already connected to GitHub, review the settings below before pushing. In particular, replace the old Worker-only watch paths with `*` so season and dashboard updates deploy too.
3. In GitHub Desktop, commit and push the full change set to `main`, including [wrangler.jsonc](../wrangler.jsonc) and [the packaging script](../cloudflare/build-site.mjs). Keep Pages enabled while verifying the transition.
4. If the Worker is unconnected, open **Settings → Builds → Connect** on the existing Worker. Select GitHub and grant access to just `ktgz892ydt-gif/NCAA-Dynasty`. Use Cloudflare's automatically generated build token. [Cloudflare connection guide](https://developers.cloudflare.com/workers/ci-cd/builds/#connect-an-existing-worker)

| Build setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | Repository root (default) |
| Build command | `node tests/ask-dynasty.mjs` |
| Deploy command | `npx --yes wrangler@4.175.0 deploy` |
| Non-production branch builds | Off |
| Include paths | `*` |
| Exclude paths | Empty |
| Node version | 24 (set `NODE_VERSION` to `24` if needed) |

[Build settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) and [watch paths](https://developers.cloudflare.com/workers/ci-cd/builds/build-watch-paths/) live in Cloudflare. If the first build does not start when connecting, push a small edit to the README once the settings are saved.

## Verify the first site deployment

- Under **Deployments**, check that the active deployment matches the latest commit on `main`. Open [Dynasty HQ](https://ask-dynasty.p64zwdpy7n.workers.dev/). If you still see a JSON status message there, the combined release is not active yet.
- Open [Worker status](https://ask-dynasty.p64zwdpy7n.workers.dev/status). The first combined release is `20261217-4`. Expect `configured` and `sharedLimits` both true, `queryVersion` 2, `access` public, `model` gpt-6.2-sol and `reasoningEffort` medium. This check makes no OpenAI calls. The two flags indicate that bindings are present. Confirm **Bindings → LIMITS** still shows the original database before using chat.
- Open [2026 Sacks](https://ask-dynasty.p64zwdpy7n.workers.dev/?season=2026&view=leaders&category=SACKS) and [2027 Quad Maps](https://ask-dynasty.p64zwdpy7n.workers.dev/?season=2027&view=maps). Check both season tabs, Compare and History.
- For an optional paid check, ask “How many teams had a tougher schedule and fewer wins than Western Michigan in 2027?” Expect 70 of 138 FBS teams. Expand Show data to check the filters.
- Share the new Cloudflare link after these checks pass. Keep Pages active for old bookmarks until you decide to redirect or retire it. Existing query strings such as `?season=2026&view=leaders` work at the new root.

Wrangler looks for the existing D1 binding by name. A missing binding can cause [automatic provisioning](https://developers.cloudflare.com/workers/wrangler/configuration/#automatic-provisioning) of a fresh database with empty counters. If the database changed, restore the original binding before using chat. To pin it, add the existing database's `database_id` alongside `binding` in the Wrangler configuration.

## Future updates

Commit and push to `main` in GitHub Desktop. Workers Builds runs the offline chat tests, then Wrangler runs the packaging script and deploys the Worker and site as one version. GitHub Actions runs independently. Dashboard-only code edits in Cloudflare will be overwritten by Git deployments.

Cloudflare serves static files first. The browser uses relative `/plan` and `/answer` endpoints on Cloudflare. GitHub Pages uses the existing Worker URL for those requests. The package contains HTML, browser assets, published season files, required national stats and comparisons between published years. Raw inputs, drafts, and the tests stay out of the static package. Files in the public GitHub repository remain public.

If a release fails, use the existing GitHub Pages link while investigating. For a bad active release, roll back to the last working version in **Deployments** and correct the source in GitHub. Rolling back to a chat-only version restores JSON at the Worker root.

## Operation and cost

Both planning and answer writing use GPT-6.2 Sol with medium reasoning. Each call has a 30-second timeout and a 4,096-token output limit shared by reasoning and visible text. [Reasoning tokens count toward output charges](https://developers.openai.com/api/docs/guides/reasoning/). The Worker does not retry automatically.

Most questions call OpenAI twice. For a straightforward Quad Map request, the browser writes the reply after the first call using the same season data and axis settings that draw the chart. The first request interprets the question. The dashboard checks the requested fields and years, then filters and sorts published data locally. The second request explains the results. One planning request can return up to four lookups covering different teams, filters, seasons or categories. The client can send up to six recent exchanges. It shortens history and sample lists as needed to fit the request size. The planning request includes a catalog of fields. The answer request includes the requested facts. No complete season file is uploaded. The Worker uses the Responses API with storage disabled. The dashboard keeps the conversation in page memory until you select New chat or reload. Stop cancels the browser request. A call already sent may still count against the allowance.

New topics default to all published seasons. Name a season to narrow a question, or start with a year on its own. Follow-ups can reuse the last successful lookups, including teams, filters and thresholds. For example, after asking about Eastern’s one-score games in 2027, “Do the same for Western” keeps the season and scoring margin. “The following season” and “the previous season” move through published seasons relative to the season under discussion. Say “all seasons” to widen the comparison. New chat and reload clear this memory. A failed or canceled request leaves the prior lookups intact.

The browser chooses the seasons for each lookup before calculating the facts that feed the answer, tables and links. The dashboard tab has no effect. Overall team comparisons include combined regular-season records and the underlying seasons. The chat sums counting stats and labels averages of season ratings and ranks with `avg_`. Ratings such as FOOT, SOS and SRS give each season equal weight. Conversion rates, completion percentages, yards per game and similar measures use combined numerators and denominators. NCAA and NFL passer ratings use the combined yards, completions, attempts, touchdowns and interceptions. Missing components leave that result unavailable. When season coverage differs, the overall comparison requires complete inputs for the selected seasons. Change compares the first and last selected seasons. Overall thresholds apply after aggregation when the question asks about combined totals. Per-season thresholds apply separately. National schedules count team perspectives, so use the distinct game count for unique matchups. Player performances stay labeled by year. Matching initials and surnames alone cannot establish career totals.

The shared D1 limits are 90 model requests per UTC day and 1,800 per UTC month, typically about 45 and 900 questions respectively. Failed attempts can consume slots. The counters store period names and counts only. An additional burst guard allows 24 requests per minute per running Worker instance. These are request limits. Dollar costs depend on the tokens used. Monitor [OpenAI usage](https://platform.openai.com/usage) and leave automatic recharge disabled if using prepaid credit.

The chat reads the same published season manifest as the site. New seasons become available after publication and a refresh. It supports comparisons, filtered counts, player lists, single-team schedules, matchups and selected metric explanations. The writer receives up to 15 sample rows per lookup and period. The interactive tables can explore all matching rows from that lookup, including matches beyond the sample. Published top-ten lists remain limited to their recorded entries. Some complex questions may require several steps or clarification. Verify interpretations with Show data. National yardage coverage varies, player lists may be incomplete, and abbreviations alone cannot identify returning players. The chat can also retrieve recorded program summaries, postseason context, team leaderboards, additional dashboard metrics and methodology notes. Show data lists the rows and summary statistics used. It has no access to raw videos, private files, the full repository, or unrecorded stats.

The current browser client can still use a previous Worker for single lookups. New multi-part planning requires both the updated site and the Worker reporting query version 2. To test both after deployment, ask “How did Western do on the road, and how did its passing yards compare with Central’s across 2026 and 2027?” Western went 10–3 away and led Central 5,767 to 3,855 in regular-season passing yards. Check that Show data includes both lookups.

## Exploring answers

The scope line above each answer shows the period, group, sort order and conditions from the executed lookup. An up arrow means ascending order. For a quality judgment, the browser checks the direction against the season’s metric definitions. Explicit requests for the largest or smallest value keep their literal direction. A neutral measure may need clarification.

Tap a table header to sort the whole result, then tap again to reverse. Use the Table menu to switch to bars for a numeric column. Overall and season buttons switch between available result sets. The three managed teams use their dashboard colors. These controls use the data already in the browser. They make no further model requests.

Dashboard links open the relevant season, retaining the chat in memory. Schedules support team, quadrant, site, result and specific weeks. Q1 includes Q1A. National and player leader links can preserve matching rows. A Quad Map link selects supported axes for that season and can highlight the first named team. A map compares every team with valid values on both axes, even when the chat table previews only a few rows. Map links preserve the alignment setting in effect when the question was answered. When the axes are unavailable, use the table or a bar chart instead.

For an assessment, the planner can request evidence such as schedule strength, adjusted efficiency and scoring margin. The writer can weigh evidence and describe uncertainty. Verify the interpretation against the scope line and Show data. The writer can still misinterpret a request or a result.

### Checks after deployment

- “Who had the best fourth-down defense among our teams?” Across 2026 and 2027, Eastern allowed 12 of 31 (38.71%), Western 14 of 36 (38.89%) and Central 19 of 45 (42.22%).
- “Show Western’s Q1 games in 2027.” Open the schedule link and check for two games and a 1–1 record.
- “Chart Western passing yards by year.” Check for 2,922 in 2026 and 2,845 in 2027.
- “Plot adjusted defense on X and adjusted offense on Y in 2027.” Check for 138 teams, lower adjusted defense to the right and higher adjusted offense at the top. Turn off alignment and repeat the question. Higher adjusted defense should now appear to the right.

## Local checks

Run `node tests/ask-dynasty.mjs` on Node 24 or later. Run `node tests/browser/ask-dynasty.mjs` with Playwright installed. The tests use published season files, mock API traffic and a local SQLite counter. They require no real credentials. Use a local preview without production secrets. The chat on a static local preview has no backend.

The validation workflow runs Node and headless browser checks on pushes and pull requests. Run the map suite separately with `node tests/browser/quad-maps.mjs`. Tests simulate the model and do not verify production deployment.

For a combined local preview, run `npx --yes wrangler@4.175.0 dev --local`. In a second terminal run `node tests/browser/cloudflare.mjs` and `CLOUDFLARE_PREVIEW_URL=http://127.0.0.1:8787/ node tests/browser/ask-dynasty.mjs`. These check the packaged dashboard, status route, origin handling and chat UI without paid model calls.
