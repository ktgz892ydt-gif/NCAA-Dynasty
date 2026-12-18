# Ask Dynasty setup

The public dashboard remains on GitHub Pages. The chat uses the Worker at https://ask-dynasty.p64zwdpy7n.workers.dev and accepts requests from https://ktgz892ydt-gif.github.io. Keep the production host in assets/ask.js and the exact allowed origin in cloudflare/worker.js in sync if either changes.

## Connect GitHub to the existing Worker once

1. In GitHub Desktop, commit and push the changes to `main`, including [wrangler.jsonc](../wrangler.jsonc). Keep GitHub Pages enabled for the dashboard.
2. In Cloudflare, open **Workers & Pages → ask-dynasty**. Confirm the existing production **Bindings** show `LIMITS` pointing to the current D1 database. Note the database name so you can compare it after deployment. Confirm **Settings → Variables and Secrets** lists `OPENAI_API_KEY` as a secret. Keep the key there. Never put it in GitHub or build variables.
3. Open **Settings → Builds → Connect** on this same Worker. Choose GitHub, authorize access to just `ktgz892ydt-gif/NCAA-Dynasty` and select that repository. Use Cloudflare's automatically generated build token. See [Connect an existing Worker](https://developers.cloudflare.com/workers/ci-cd/builds/#connect-an-existing-worker).
4. Use these [build settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/).

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Root directory | Repository root (default) |
| Build command | `node tests/ask-dynasty.mjs` |
| Deploy command | `npx --yes wrangler@4.175.0 deploy` |
| Non-production branch builds | Off |
| Node version | 24 (set `NODE_VERSION` to `24` if needed) |

5. Save the connection. Under **Settings → Build → Build watch paths**, replace the default `*` include with two separate entries, `cloudflare/*` and `wrangler.jsonc`. Leave exclusions empty. [Watch paths](https://developers.cloudflare.com/workers/ci-cd/builds/build-watch-paths/) are relative to the repository root. Changes to dashboard files and season data alone normally skip the Worker build.
6. Check **Deployments** for a successful build of the latest commit on `main`. If connecting did not start a build, add a comment to `cloudflare/worker.js` and push it to trigger the first build. Verify the status below.

## Verify a deployment

Open [Worker status](https://ask-dynasty.p64zwdpy7n.workers.dev/). For the first automated release, expect `release` to be `20261217-3`, `configured` and `sharedLimits` both true, `queryVersion` 2, `access` public, `model` gpt-6.2-sol and `reasoningEffort` medium. This check makes no OpenAI calls. Confirm **Bindings → LIMITS** still shows the original database. The status flags confirm presence only.

Wrangler looks for the existing D1 binding by name. A missing binding can cause [automatic provisioning](https://developers.cloudflare.com/workers/wrangler/configuration/#automatic-provisioning) of a fresh database with empty counters. If the database has changed, restore the original binding before using chat. To permanently pin it, add the existing database's `database_id` alongside `binding` in the Wrangler configuration.

For an optional paid check, refresh Dynasty HQ and ask “How many teams had a tougher schedule and fewer wins than Western Michigan in 2027?” Expect 70 of 138 FBS teams. Expand Show data to check the filters.

## Future updates

Edit the Worker in GitHub and push to `main`. Cloudflare runs the offline chat tests before deploying. The separate GitHub Actions checks and GitHub Pages publication run independently. Keep changes to the browser and Worker compatible during rollout. Direct dashboard edits can be overwritten on the next build. If a release breaks chat, roll back under **Deployments** and revert the affected change in GitHub before the next push.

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

### Checks after both deployments

- “Who had the best fourth-down defense among our teams?” Across 2026 and 2027, Eastern allowed 12 of 31 (38.71%), Western 14 of 36 (38.89%) and Central 19 of 45 (42.22%).
- “Show Western’s Q1 games in 2027.” Open the schedule link and check for two games and a 1–1 record.
- “Chart Western passing yards by year.” Check for 2,922 in 2026 and 2,845 in 2027.
- “Plot adjusted defense on X and adjusted offense on Y in 2027.” Check for 138 teams, lower adjusted defense to the right and higher adjusted offense at the top. Turn off alignment and repeat the question. Higher adjusted defense should now appear to the right.

## Local checks

Run `node tests/ask-dynasty.mjs` on Node 24 or later. Run `node tests/browser/ask-dynasty.mjs` with Playwright installed. The tests use published season files, mock API traffic and a local SQLite counter. They require no real credentials. Live calls from local previews are intentionally disabled by the origin check.

The validation workflow runs Node and headless browser checks on pushes and pull requests. Run the map suite separately with `node tests/browser/quad-maps.mjs`. Tests simulate the model and do not verify production deployment.
