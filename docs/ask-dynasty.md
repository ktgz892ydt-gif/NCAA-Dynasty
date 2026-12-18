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
- Open [Worker status](https://ask-dynasty.p64zwdpy7n.workers.dev/status). Release `20261218-1` adds the security controls below. Expect `configured`, `sharedLimits` and `edgeLimits` to be true. `botCheck` reports whether both widget settings are present. Status is free and shows binding presence only. Confirm **Bindings → LIMITS** still points to the original database. Check **Settings → Domains & Routes** to verify Version URLs are disabled, since older versions can use production resources.
- Open [2026 Sacks](https://ask-dynasty.p64zwdpy7n.workers.dev/?season=2026&view=leaders&category=SACKS) and [2027 Quad Maps](https://ask-dynasty.p64zwdpy7n.workers.dev/?season=2027&view=maps). Check both season tabs, Compare and History.
- For an optional paid check, ask “How many teams had a tougher schedule and fewer wins than Western Michigan in 2027?” Expect 70 of 138 FBS teams. Expand Show data to check the filters.
- Share the new Cloudflare link after these checks pass. Keep Pages active for old bookmarks until you decide to redirect or retire it. Existing query strings such as `?season=2026&view=leaders` work at the new root.

Wrangler looks for the existing D1 binding by name. A missing binding can cause [automatic provisioning](https://developers.cloudflare.com/workers/wrangler/configuration/#automatic-provisioning) of a fresh database with empty counters. The Worker requires the existing counter table and declines paid requests against an uninitialized database. If the binding changed, restore the original database before using chat. To pin it, add the existing database's `database_id` alongside `binding` in the Wrangler configuration.

## Future updates

Commit and push to `main` in GitHub Desktop. Workers Builds runs the offline chat tests, then Wrangler runs the packaging script and deploys the Worker and site as one version. GitHub Actions runs independently. Dashboard-only code edits in Cloudflare will be overwritten by Git deployments.

Cloudflare serves static files first. The browser uses relative `/plan` and `/answer` endpoints on Cloudflare. GitHub Pages uses the existing Worker URL for those requests. The package contains HTML, browser assets, published season files, required national stats and comparisons between published years. Raw inputs, drafts, and the tests stay out of the static package. Files in the public GitHub repository remain public.

If a release fails, use the existing GitHub Pages link while investigating. For a bad active release, roll back to the last working version in **Deployments** and correct the source in GitHub. Rolling back to a chat-only version restores JSON at the Worker root.

## Operation and cost

Both planning and answer writing use GPT-6.2 Sol with medium reasoning. Each call has a 30-second timeout and a 4,096-token output limit shared by reasoning and visible text. [Reasoning tokens count toward output charges](https://developers.openai.com/api/docs/guides/reasoning/). The Worker does not retry automatically.

Most questions call OpenAI twice. For a straightforward Quad Map request, the browser writes the reply after the first call using the same season data and axis settings that draw the chart. The first request interprets the question. The dashboard checks the requested fields and years, then filters and sorts published data locally. The second request explains the results. One planning request can return up to four lookups covering different teams, filters, seasons or categories. The client can send up to six recent exchanges. It shortens history and sample lists as needed to fit the request size. The planning request includes a catalog of fields. The answer request includes the requested facts. No complete season file is uploaded. The Worker uses the Responses API with storage disabled. The dashboard keeps the conversation in page memory until you select New chat or reload. Stop cancels the browser request. A call already sent may still count against the allowance.

New topics default to all published seasons. Name a season to narrow a question, or start with a year on its own. Follow-ups can reuse the last successful lookups, including teams, filters and thresholds. For example, after asking about Eastern’s one-score games in 2027, “Do the same for Western” keeps the season and scoring margin. “The following season” and “the previous season” move through published seasons relative to the season under discussion. Say “all seasons” to widen the comparison. New chat and reload clear this memory. A failed or canceled request leaves the prior lookups intact.

The browser chooses the seasons for each lookup before calculating the facts that feed the answer, tables and links. The dashboard tab has no effect. Overall team comparisons include combined regular-season records and the underlying seasons. The chat sums counting stats and labels averages of season ratings and ranks with `avg_`. Ratings such as FOOT, SOS and SRS give each season equal weight. Conversion rates, completion percentages, yards per game and similar measures use combined numerators and denominators. NCAA and NFL passer ratings use the combined yards, completions, attempts, touchdowns and interceptions. Missing components leave that result unavailable. When season coverage differs, the overall comparison requires complete inputs for the selected seasons. Change compares the first and last selected seasons. Overall thresholds apply after aggregation when the question asks about combined totals. Per-season thresholds apply separately. National schedules count team perspectives, so use the distinct game count for unique matchups. Player performances stay labeled by year. Matching initials and surnames alone cannot establish career totals.

Every paid call uses the same allowance on Cloudflare and GitHub Pages. The shared D1 database admits up to **6 calls per UTC clock minute, 16 per hour, 32 per day and 180 per month**. A typical question uses two calls. Each request reserves 4,096 output tokens before it can reach OpenAI. The shared output allowance is **16,384 per UTC day and 98,304 per UTC month**, including reasoning. When OpenAI reports actual output usage, the unused reservation becomes available again. If usage is unknown, the full reservation stays charged. A request can be declined when fewer than 4,096 tokens remain. Input is billed separately and the Worker caps incoming JSON at 12,000 bytes for planning and 24,000 for answers, in addition to the Worker's own fixed instructions and schema. The new call limits include existing day and month counts. Output tracking begins at rollout.

Cloudflare also limits each connecting IP to about four attempts per minute per edge location. Visitors on the same Wi-Fi share that limit. The D1 limits apply across locations and both paid routes. D1 stores time periods, totals and a pause flag. It stores no IP addresses or conversations. Public chat can still use up its shared allowance over time. Use the provider spending controls below for a dollar limit. [Cloudflare rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)

### Protect the accounts and API key

- Use a dedicated OpenAI project and a restricted runtime key with the permission needed to create Responses. Limit model access to the model used by the Worker. Set an affordable monthly amount, switch on hard enforcement for the project where available, and set a per-key hard limit if offered. Spend alerts alone allow usage to continue and enforcement can lag. Review usage by project/key, check prepaid auto-recharge, and revoke any key exposed in chat, logs or Git. A replacement key needs its own limits. [OpenAI project settings](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform) · [Key safety](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety)
- Keep `OPENAI_API_KEY` only in the production Worker's **Settings → Variables and Secrets**, as an encrypted secret. Keep it out of build variables and GitHub Actions. Restrict who can change the Worker, its build commands, the connected repository and its production branch. Code deployed by any of those paths can use the runtime secret. Limit the Cloudflare GitHub App to this repository, review collaborators and existing API tokens, and keep non-production branch builds off. [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [GitHub App permissions](https://docs.github.com/en/apps/using-github-apps/reviewing-and-modifying-installed-github-apps)
- Secure GitHub, Cloudflare and the email used to recover them with a passkey or hardware security key where available. Store recovery codes offline. Check active sessions and remove unfamiliar access. In GitHub, enable repository secret scanning and push protection. Protect `main` against force pushes and deletion. [GitHub passkeys](https://docs.github.com/en/authentication/authenticating-with-a-passkey/managing-your-passkeys) · [Cloudflare two-factor authentication](https://developers.cloudflare.com/fundamentals/user-profiles/2fa/) · [GitHub secret protection](https://docs.github.com/en/code-security/getting-started/github-security-features)

### Enable the public visitor check

Create a **Managed** Cloudflare Turnstile widget and allow exactly `ask-dynasty.p64zwdpy7n.workers.dev` and `ktgz892ydt-gif.github.io`. After the updated site and Worker are deployed, save the widget’s public site key as `TURNSTILE_SITE_KEY` and private secret as `TURNSTILE_SECRET_KEY` in the production Worker's **Variables and Secrets**. Use runtime secret bindings for both so they persist across source deployments. Only the public site key is returned to browsers. With neither setting present, public chat uses the rate and token limits. With only one present, paid chat pauses. With both present, the Worker checks a fresh single-use proof, its hostname and its action before each model call. On GitHub Pages, hostname protection covers the entire owner’s domain, so secure write access to other Pages repositories under that account too. Verify `botCheck: true` after enabling. [Widget setup](https://developers.cloudflare.com/turnstile/get-started/) · [Server validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)

### Pause paid chat

After this release is active, open the original **LIMITS** D1 database console and run the following. This blocks new reservations on both sites. Calls already admitted can finish and the stats dashboard stays available.

```sql
INSERT INTO dynasty_calls(period,n) VALUES ('paused',1)
ON CONFLICT(period) DO UPDATE SET n=1;
```

To resume, run `UPDATE dynasty_calls SET n=0 WHERE period='paused';`. Keep the usage rows when resuming or redeploying. If the key itself may have leaked, revoke it in OpenAI as well. Direct use of a stolen key bypasses the Worker.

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
