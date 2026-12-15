# Ask Dynasty setup

The public dashboard remains on GitHub Pages. The chat uses the Worker at https://ask-dynasty.p64zwdpy7n.workers.dev and accepts requests from https://ktgz892ydt-gif.github.io. Keep the production host in assets/ask.js and the exact allowed origin in cloudflare/worker.js in sync if either changes.

## Deploy the Worker first

1. In Cloudflare, open Workers & Pages → ask-dynasty → Settings → Variables and Secrets. Set both entries below as **Secret**. If any API key was ever pasted into chat or a public file, revoke that key in the OpenAI dashboard.
   - `OPENAI_API_KEY` holds your active personal OpenAI project key. Verify that this project has API credit and access to GPT-6 Luna.
   - `ASK_DYNASTY_CODE` holds a separate random group passphrase of 16–128 characters. Use a password manager to generate it. Avoid an API key or an existing account password. Only the three players need this code. Anyone with it can use the chatbot at your expense.
2. For persistent group limits, create a D1 database such as `ask-dynasty-usage` in Storage & databases → D1. In the Worker, select Add a binding → D1 database. Enter `LIMITS` for the variable name and select the new database. The Worker creates its counter table automatically. See [Cloudflare's binding instructions](https://developers.cloudflare.com/d1/best-practices/remote-development/).
3. In the Worker dashboard, click **Edit code**, select all the starter code, and replace it with the contents of [cloudflare/worker.js](../cloudflare/worker.js). Deploy. Never put either secret in the code. Changes to this file in GitHub require a separate Cloudflare deployment.
4. Visit the Worker address. Expect `configured: true` if both secrets are present and the group code is valid in form. This check makes no OpenAI call. `sharedLimits: true` means D1 is bound. If the page still says Hello World, check the production deployment.
5. In GitHub Desktop commit the dashboard changes and push. Once Pages updates, refresh Dynasty HQ. Open Ask Dynasty, enter the **group code**, then ask “How many teams had a tougher schedule and fewer wins than Western Michigan in 2027?” The expected answer is 70 of 138 FBS teams. Expand Show data to inspect the conditions and matching examples. Only this last step makes live model calls.
6. Share the group code privately. Rotate it in Cloudflare if it leaks. If the OpenAI key expires, replace only the corresponding secret.

## Operation and cost

Each normal question calls OpenAI twice. The first request interprets the question. The dashboard checks the requested fields and years, then filters and sorts published data locally. The second request explains the results. Each request includes up to two recent exchanges. The Worker uses the Responses API with storage disabled and never includes the access code in the model prompt. The dashboard keeps the conversation and code in page memory. Reset clears both. Sign-in to OpenAI is unnecessary for visitors.

With the optional D1 binding the default group ceilings are 90 model requests per UTC day and 1,800 per UTC month, typically about 45 and 900 questions respectively. Failed attempts can consume slots. The counters store period names and counts only. Without D1 only a best-effort 24 requests per minute per running Worker instance applies. These are request limits. Dollar costs depend on the tokens used. Monitor [OpenAI usage](https://platform.openai.com/usage) and leave automatic recharge disabled if using prepaid credit.

The chat reads the same published season manifest as the site. New seasons become available after publication and a refresh. It supports comparisons, filtered counts, player lists, single-team schedules, matchups and selected metric explanations. It returns up to 15 sample rows per season. Some complex questions may require several steps or clarification. Verify interpretations with Show data. National yardage coverage varies, player lists may be incomplete, and abbreviations alone cannot identify returning players. The chat does not access videos, local files, work chats or the full repo.

## Local checks

Run `node tests/ask-dynasty.mjs` on Node 24 or later. Run `node tests/browser/ask-dynasty.mjs` with Playwright installed. The tests use published season files, mock API traffic and a local SQLite counter. They require no real credentials. Live calls from local previews are intentionally disabled by the origin check.
