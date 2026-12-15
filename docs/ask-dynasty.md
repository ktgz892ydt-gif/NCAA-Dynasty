# Ask Dynasty setup

The public dashboard remains on GitHub Pages. The chat uses the Worker at https://ask-dynasty.p64zwdpy7n.workers.dev and accepts requests from https://ktgz892ydt-gif.github.io. Keep the production host in assets/ask.js and the exact allowed origin in cloudflare/worker.js in sync if either changes.

## Deploy the Worker first

1. Keep the active personal OpenAI project key in the encrypted Cloudflare secret `OPENAI_API_KEY`. Visitors can use the chat without signing in. Anyone who can reach the chat can consume the shared allowance.
2. Keep the existing D1 binding `LIMITS`. On a new Worker, create a D1 database such as `ask-dynasty-usage`, then use Add a binding → D1 database and name the binding `LIMITS`. The Worker creates its counters automatically. If the binding is unavailable, the Worker pauses paid requests.
3. In the Worker dashboard, click **Edit code**, select the existing script and replace it with [cloudflare/worker.js](../cloudflare/worker.js). Click **Deploy**. Never paste the API key into the script. Changes to this file in GitHub require a separate Cloudflare deployment.
4. Open the [Worker status](https://ask-dynasty.p64zwdpy7n.workers.dev/). Check that `access` says `public` and both `configured` and `sharedLimits` are true. This check makes no OpenAI calls. The former group secret is unused and can be removed after deployment.
5. In GitHub Desktop, commit the dashboard changes and push. Once Pages updates, refresh Dynasty HQ and ask “How many teams had a tougher schedule and fewer wins than Western Michigan in 2027?” The expected answer is 70 of 138 FBS teams. Expand Show data to inspect the conditions and matching examples. This step makes live model calls.

## Operation and cost

Each normal question calls OpenAI twice. The first request interprets the question. The dashboard checks the requested fields and years, then filters and sorts published data locally. The second request explains the results. Each request includes up to two recent exchanges. The Worker uses the Responses API with storage disabled. The dashboard keeps the conversation in page memory until you reset it or reload.

Ask Dynasty uses all published seasons for questions without a year, including follow-ups. Name a season to narrow a question, or start the chat with a year on its own to scope the next question. The dashboard tab has no effect. Overall team comparisons include combined regular-season records and the underlying seasons. The chat sums counting stats and labels averages of season ratings and ranks with `avg_`. Each season gets equal weight in an average. Only questions about change or improvement use a difference between years. Player performances stay labeled by year. Matching initials and surnames alone cannot establish career totals.

The shared D1 limits are 90 model requests per UTC day and 1,800 per UTC month, typically about 45 and 900 questions respectively. Failed attempts can consume slots. The counters store period names and counts only. An additional burst guard allows 24 requests per minute per running Worker instance. These are request limits. Dollar costs depend on the tokens used. Monitor [OpenAI usage](https://platform.openai.com/usage) and leave automatic recharge disabled if using prepaid credit.

The chat reads the same published season manifest as the site. New seasons become available after publication and a refresh. It supports comparisons, filtered counts, player lists, single-team schedules, matchups and selected metric explanations. It returns up to 15 sample rows per season. Some complex questions may require several steps or clarification. Verify interpretations with Show data. National yardage coverage varies, player lists may be incomplete, and abbreviations alone cannot identify returning players. The chat does not access videos, local files, work chats or the full repo.

## Local checks

Run `node tests/ask-dynasty.mjs` on Node 24 or later. Run `node tests/browser/ask-dynasty.mjs` with Playwright installed. The tests use published season files, mock API traffic and a local SQLite counter. They require no real credentials. Live calls from local previews are intentionally disabled by the origin check.
