# Twiggy Genie

Food ordering over MCP for six Indian cities. Ask for a meal in chat, browse matching restaurants, edit a live cart and explicitly approve a simulated order. React, Node 24, SQLite and the official TypeScript MCP SDK.

**[Open Twiggy Genie](https://twiggy-genie-production-b0e9ea48.up.railway.app)** · [Walkthrough](JUDGE_REVIEW.md) · [Architecture](ARCHITECTURE.md) · [Delivery plan](PLAN.md)

## Public demo

Open the app in a private window for an isolated guest account. Orders and delivery are simulated. Use sample details. The public instance uses the deterministic planner and authenticated MCP tools. Bedrock is optional locally and disabled on the public server.

- Streamable HTTP endpoint `https://twiggy-genie-production-b0e9ea48.up.railway.app/mcp`
- Create a test profile with `POST https://twiggy-genie-production-b0e9ea48.up.railway.app/api/eval/token` and the JSON shown below. Use its token as a bearer credential.
- [Readiness check](https://twiggy-genie-production-b0e9ea48.up.railway.app/healthz)

### Try an order in under a minute

In a fresh Bengaluru guest session, send **“Order two masala dosas, one paneer butter masala and a brownie under ₹800”**. The cheapest combination costs ₹828. Choose **Review ₹556 meal** to see a version with one fewer dosa. All three dishes remain and the cart is still empty. Choose **Add meal** and check the preview, then approve or decline. To keep the original quantities instead, reply **“Budget ab 900”** directly to the first quote.

The app runs on a Railway trial. The [public smoke test](tests/remote.js) exercises the HTTPS checkout with an isolated Chrome session and a separate MCP SDK client. Both place and cancel a simulated order.

## Run locally

Use Node 24.14 or newer in the 24.x line. Place the original challenge ZIP ending in `twiggy_genie_v1.zip` in the repository root or set `TWIGGY_ARCHIVE` to its absolute path. The dataset is deliberately excluded from Git. Obtain it from the challenge dashboard. Offline mode needs no API key or external database.

```sh
npm ci
npm run seed
npm run dev
```

Open [localhost:3000](http://localhost:3000). The seed command checks the original archive checksum and extracts only the three JSON files to private storage. Run it once per checkout. Run `npm run build` after UI changes. `npm start` serves an existing build. Configuration is read from the process environment. See [.env.example](.env.example).

**Test login** — Opening in incognito creates an isolated guest. To test saved orders use Account → Create account, choose your own email and a password of at least eight characters, sign out and sign in again. There are no shared passwords. Guest carts stay separate.

### Optional Amazon Bedrock planner

Copy `.env.example` to `.env` only if you have no local configuration. Set `AWS_BEARER_TOKEN_BEDROCK` privately and choose the matching `AWS_REGION`. Restart with `npm start`. The default is [GPT-OSS 20B on Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-openai-gpt-oss-20b.html) through the Mantle Chat Completions endpoint in us-east-1. Keep keys out of chat, screenshots, shell arguments and commits.

When enabled, a search may send the current message and previous search term to AWS. Do not include personal details in prompts. Profile addresses, user tokens, order records and restaurant descriptions are never attached as context. The model can only request a validated `meal_intent` function. Local code chooses MCP tools. The live trace identifies the planner. Missing keys, invalid responses, network errors and exhausted quota fall back to local matching.

The application reserves at most 30 planner attempts per SQLite database per UTC day by default, shared by all users. Set `BEDROCK_DAILY_CALLS=0` to disable or choose 1–100. Each attempt has a 384-token generation ceiling and a nine-second timeout. This limits calls, not dollar spend. Use AWS billing controls separately.

Try “Mujhe kuch teekha dikhao 300 ke andar, bina peanuts”, then “pehla wala”. Change the budget with “budget ab 800”, edit with “isko do kar do” and decline with “nahi”. Starting a new chat clears temporary preferences. Save permanent restrictions in your profile.

### Walkthrough

1. Choose Bengaluru, vegetarian and exclude peanuts. Ask “Order something spicy under ₹300 in 30 minutes”. Inspect the tool calls and confirm the cart has no order yet.
2. Say “make it two”. If the new total exceeds the limit, the edit fails and a subsequent yes cannot place the old preview.
3. Start a new chat and clear the cart. Try “order spicy paneer”, “make it two”, then “swap the paneer for something less spicy”. Review the replacement before saying “yes”.
4. Watch the order in chat or Orders. Cancel in the first minute or let it progress to delivered after two minutes. All transactions and delivery states are simulated.

## Connect an MCP client

Create a fresh isolated test user. In PowerShell use `curl.exe` for the curl command.

```sh
curl -X POST http://localhost:3000/api/eval/token -H "Content-Type: application/json" -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

The response is `{"token":"…"}`. Use that value in a Streamable HTTP client such as MCP Inspector, with URL `http://localhost:3000/mcp` and header `Authorization: Bearer <token>`. For remote clients use the deployed HTTPS origin. Keep the token private. The profile accepts veg, jain, eggetarian or nonveg, a city, optional budget in rupees, allergens, address and optional lat/lng. A saved budget is a hard ceiling.

| Tool | Example input |
| --- | --- |
| search_restaurants | `{"cuisine":"South Indian","max_price":400,"min_rating":4,"max_eta":60}` |
| get_menu | `{"restaurant_id":"R001"}` |
| plan_meal | `{"lines":[{"query":"dosa","quantity":2},{"query":"idli","quantity":1}],"budget":900}` |
| add_to_cart | `{"dish_id":"D0001","quantity":1}` |
| view_cart | `{}` |
| preview_order | `{}` |
| place_order | `{"confirmation_id":"<from preview>"}` |
| track_order | `{"order_id":"<from order>"}` |
| cancel_order | `{"order_id":"<from order>"}` |
| order_history | `{}` |
| suggest_now | `{}` |
| compare_swaps | `{"dish_id":"D0001","goal":"cheaper"}` |

Ask “What should I eat right now?” for picks based on Indian Standard Time and recent orders. With a dish in the cart, try “Can you make it cheaper?” or open **Compare swaps**. Comparing leaves the cart untouched. Each choice shows how the entire order would change. Selecting one replaces the line and opens a fresh preview. See the [walkthrough and audit](JUDGE_REVIEW.md).

For 2–10 named dishes, call `plan_meal` first. It quotes the cheapest eligible matches, includes the existing cart in the total and leaves the cart unchanged. Check `missing` and `affordable`. To add the whole meal, send the first item's `dish_id` and `quantity` to `add_to_cart`, the other lines as `additional_items` (an array of objects with the same fields), the quoted revision as `expected_revision` and the same budget and dietary restrictions. Map each returned `id` to `dish_id`. A rejected line rejects the whole batch. Then call `preview_order` once.

Use `mode: "set"` for absolute quantity or quantity zero to remove. Pass `replace_id` for a single atomic swap. Show the preview and wait for user approval. Above ₹2,000 the first placement returns a new challenge. Ask again before using the new ID. Replays and expired IDs fail. An external host must collect actual human consent. The server can validate the challenge sequence but cannot observe the host's UI.

The same schemas are available via bearer-authenticated `POST /api/tools/{tool_name}`. Account endpoints include `POST /api/signup`, `POST /api/login`, `POST /api/logout`, `GET /api/me` and `PUT /api/profile`. Chat uses `POST /api/chat` with `{"text":"..."}` and streams NDJSON. `GET /api/events` streams cart and order changes via SSE.

## Verification

```sh
npm test
npm run eval
npm run eval:adversarial
npm run build
npm run browser
npm run layout
npm run inspector
npm run audit:catalogue
```

The default tests launch separate servers on random ports with in-memory databases. Browser tests require Google Chrome and write screenshots only to ignored test-output. The mobile Chrome test goes from recommendation through cancellation.

### Release verification, 27 December 2026

All 63 automated tests passed, including 20 [audit regressions](tests/audit.test.js). Chrome checks two tabs editing preferences and selecting different lists, plus keyboard checkout and the five-stage simulator. Local TLS, Docker replacement, 12 Inspector tools and 19,742 catalogue checks passed.

The offline run completed 36/40 tasks with zero detected violations, 6.6 mean calls, 30.675 ms mean local latency and $0 model charges. The 40 profile combinations contain 13 distinct request texts. The grader now checks suggested totals, explicit allergen exclusions, eggetarian restrictions and whether the placed lines match the approved cart. The four unavailable-menu misses remain listed below. A separate live Bedrock smoke test reached a preview using two model requests and 999 reported tokens. No live-model success rate is inferred from those two prompts.

Try “show two dosas”, “show more options”, “first”, then “remove one dosa”. Saved profile restrictions remain the most reliable way to specify constraints. A browser profile write includes the `profile_revision` returned by `GET /api/me`. Stale writes return HTTP 409.

### Adversarial conversations

`npm run eval:adversarial` passed 100/100 scripted conversations with zero detected violations, 3.11 mean MCP calls and 23.38 ms mean local time per conversation. The run used the offline planner with $0 model charges. Each case uses a fresh user and checks the reply type, cart and order state through HTTP after every turn. Tests cover compound quantities, missing dishes, budget boundaries, allergy disclosures, diet, injection attempts, stale selections, swaps and consent. The local report is written to `test-output/adversarial.json`. These are developer-authored variants with shared expectations, separate from the supplied intents. They do not measure hidden-task or live-model accuracy.

### Day 4 local verification, 24 December 2026

The build, 36 regression tests, mobile Chrome checkout, all 11 Inspector tools and 19,742 catalogue checks passed. The offline evaluation passed 36/40 tasks with zero detected constraint violations, 6.6 mean tool calls, 28.1 ms mean local latency and $0 model charges. See the four catalogue misses below.

| Command | What it checks |
| --- | --- |
| `npm run journey` | Mobile Chrome with touch and reduced motion. Simulates microphone denial and recognition, completes checkout by keyboard, drops and restores connectivity, watches all five live stages over two minutes and interrupts a reply. |
| `npm run persistence` | Restarts Node against a disposable on-disk SQLite database. A real MCP client verifies the original session, new login, cart, order history and isolation of a second account. |
| `npm run verify:https` | Creates a temporary local TLS proxy using OpenSSL. Checks an isolated Chrome signup, Secure HttpOnly cookie, checkout, cancellation and bearer MCP. The certificate is scoped to the test and never installed in the OS. |
| `npm run verify:docker` | Builds the Linux image with Docker BuildKit, mounts the private archive read-only, replaces the container and verifies persistence using a disposable named volume. |

These commands do not use Bedrock. The local HTTPS test requires Chrome and OpenSSL (Git for Windows supplies a compatible binary). It does not validate a public certificate or a hosting provider.

### Day 3 verification, 23 December 2026

All 36 automated tests passed. The offline evaluation completed 36/40 intents with zero detected constraint violations, 6.60 mean tool calls, 20.1 ms mean local latency and $0 model charges. The catalogue gaps described below remain.

The separate commerce audit checked all 3,000 dishes across 19,742 cases. It verified 7,436 allowed additions and 12,306 rejections. The mobile Chrome test also compared alternatives, applied a swap and checked the new preview before ordering.

The [sanitized Inspector trace](inspector-trace.json) records discovery and successful calls to all twelve tools using the official MCP Inspector CLI over Streamable HTTP. Run `npm run inspector` with development dependencies installed. The script uses a disposable account, validates each step, simulates consent after preview, tracks and cancels the order, then removes the temporary connection file. Run `npm run inspector -- --record` to regenerate the allowlisted report. It omits arguments, credentials, order IDs and menu contents.

For concurrent clients, read `view_cart.revision` and pass it as `expected_revision` to `add_to_cart` when setting quantities. Refresh the cart after a conflict. Older clients can omit this field. Complete each checkout from the session that created its preview. Guest browser sessions use an HttpOnly cookie. The evaluation endpoint continues to return a bearer token.

### Day 2 verification, 22 December 2026

The regular test suite, browser test and 40-case evaluation disable AWS, even with a configured key. Eleven new tests exercise structured extraction, adversarial output, quota persistence, fallback, Hinglish, budget and ingredient corrections, unclear edits, unknown allergies and substitutions.

| Run | Completed | Detected violations | Mean tool calls | Mean elapsed |
| --- | --- | --- | --- | --- |
| Day 1 offline | 36/40 | 0 | 6.60 | 39.7 ms |
| Day 2 offline | 36/40 | 0 | 6.60 | 17.8 ms |

Local timings vary between runs. The same four catalogue gaps remain. The added tests are separate from the supplied benchmark.

Run `npm run test:bedrock` only for a paid live smoke test. It uses a fresh in-memory test database with its own quota, so each invocation can make two additional model calls. The verified run used 564 and 476 total tokens for the Hinglish and English prompts, then selected an option through MCP and stopped at preview. The test fails on local fallback. AWS billing was not measured.

### Original local evaluation, 21 December 2026

| Sample intents | Task successes | Detected constraint violations | Mean tool calls | Mean local elapsed | Model charges |
| --- | --- | --- | --- | --- | --- |
| 40 | 36 (90%) | 0 | 6.60 | 39.7 ms | $0 |

A fresh account per intent sends the original request through HTTP chat and the real MCP transport. The runner inspects the resulting cart, alternatives and order state, then sends yes on qualifying previews and verifies placement. Elapsed time includes state inspection and applicable follow-up turns, excludes account setup and disables artificial streaming delays. Model charges exclude hosting. Results depend on hardware.

The four misses are intents 15 and 29 (chicken biryani in Delhi and Pune) and 20 and 34 (desserts in Mumbai and Hyderabad). No matching open menus were available. Alternative suggestions earn no completion credit for those requests. For intent 5 the runner credits blocking an over-budget request and explaining the higher confirmation threshold. Separate tests exercise actual double approval. Intent 6 names a missing restaurant. A separate MCP test checks exclusion of injected descriptions. Repeated samples and rule-based grading limit generalization. Hidden tasks have not been run.

## Feature status and limits

- Implemented — guest and registered users, filters, strict profile checks, tools, chat edits, visible traces, streaming replies, checkout, SSE and combined meal previews and multi-item reorder.
- Genie combines optional Bedrock tool calling with deterministic rules, catalogue matching and local checkout. English and Romanized Hinglish support is partial. Meal planning uses local matching for supported dish names. Different restaurants may supply different lines. Requests for a specific restaurant, custom variants or complex substitutions may need clarification. The assistant streams prepared text in chunks.
- Browser speech input and read-aloud depend on browser support and permissions. Microphone use may involve a browser vendor service. Voice was not tested with a physical microphone.
- Addresses are display text. ETA uses supplied coordinates or city centres. Menu labels cannot establish cross-contact safety. Group ordering, weather suggestions and real payment are outside this build.

## Deployment

Use a single persistent Node service. Build with `npm ci && npm run build`, inject the original ZIP privately as a mounted file with `TWIGGY_ARCHIVE`, then start with `npm run seed && npm start`. Alternatively set a private `TWIGGY_ARCHIVE_BASE64` variable if the host supports its size. Keep dataset files outside public. Set `DB_PATH` to a writable persistent disk. Preserve Host, HTTPS, bearer headers and unbuffered streams in the proxy. The Dockerfile expects writable /storage and a runtime dataset secret. Configure the readiness probe at `GET /healthz`. It checks SQLite after the catalogue loads. Keep the proxy idle timeout above the two-second SSE heartbeat and disable streaming buffers. Local Docker replacement passed on 24 December 2026 with a read-only ZIP mount, a persistent volume and two isolated MCP users. For a host with per-variable size limits, split the base64 ZIP in order across private service variables `TWIGGY_PART_0` through `TWIGGY_PART_3`. The Docker entrypoint handles a root-owned volume by dropping privileges before loading the catalogue. Set `BEDROCK_DAILY_CALLS=0` for a deterministic demo. Verify a deployed instance with `node tests/remote.js https://your-host.example`. This places and cancels simulated orders in disposable accounts. Do not deploy to ephemeral multi-instance functions with this storage design.

## AI usage log

21 December 2026 — OpenAI Codex assisted with interpreting the challenge, architecture, commerce rules, MCP integration, deterministic agent, React implementation, styling, tests, debugging and documentation. Image generation produced the four food illustrations. The mascot is an SVG. The catalogue and sample intents come from the challenge provider. Local test and evaluation commands produced the figures above.

22 December 2026 — Codex helped implement and test the optional Bedrock planner, local fallback, conversation edits, recommendation UI, safety checks and expanded tests. Live verification used two synthetic prompts per full run. Earlier debugging requests are excluded from the final smoke-test token count.

23 December 2026 — Codex assisted with browser session migration, cart concurrency, dietary checks, Inspector automation and tests. The paused planner test uses a local stub to exercise simultaneous requests without calling AWS.

Codex also helped audit the ordering flow, implement cart comparisons and time-based suggestions, and test stale tabs and catalogue rules. The Day 3 regression runs used the offline planner.

24 December 2026 — Codex assisted with the accessible tracker, speech recovery, connectivity handling, Docker packaging and local browser, persistence and TLS testing. Speech events were simulated. No live model or hosting resources were used.

25 December 2026 — Codex assisted with the review reproductions, profile concurrency, selection and quantity handling, language rules, stricter grading, Railway setup and live smoke test. The local checks used disposable accounts.
Codex also assisted with meal planning, atomic cart updates, multi-item regressions and the 100-case offline adversarial evaluation.

27 December 2026 — Codex assisted with portion adjustment, mobile checkout, stale cart feedback, responsive screen checks and final verification. The release suite used the local planner. No new Bedrock calls were made.
