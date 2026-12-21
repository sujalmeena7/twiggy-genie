# Twiggy Genie

Food ordering over MCP for six Indian cities. Ask for a meal in chat, browse matching restaurants, edit a live cart and explicitly approve a simulated order. React, Node 24, SQLite and the official TypeScript MCP SDK.

[Architecture](ARCHITECTURE.md) · [Five-day delivery plan](PLAN.md)

## Run locally

Use Node 24.14 or newer in the 24.x line. Place the original challenge ZIP ending in `twiggy_genie_v1.zip` in the repository root or set `TWIGGY_ARCHIVE` to its absolute path. The dataset is deliberately excluded from Git. Obtain it from the challenge dashboard. No API key or external database is needed.

```sh
npm ci
npm run seed
npm run dev
```

Open [localhost:3000](http://localhost:3000). The seed command checks the original archive checksum and extracts only the three JSON files to private storage. Run it once per checkout. Run `npm run build` after UI changes. `npm start` serves an existing build. Configuration is read from the process environment. See [.env.example](.env.example).

**Test login** — Opening in incognito creates an isolated guest. To test saved orders use Account → Create account, choose your own email and a password of at least eight characters, sign out and sign in again. There are no shared passwords. Guest carts stay separate.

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
| add_to_cart | `{"dish_id":"D0001","quantity":1}` |
| view_cart | `{}` |
| preview_order | `{}` |
| place_order | `{"confirmation_id":"<from preview>"}` |
| track_order | `{"order_id":"<from order>"}` |
| cancel_order | `{"order_id":"<from order>"}` |
| order_history | `{}` |

Use `mode: "set"` for absolute quantity or quantity zero to remove. Pass `replace_id` for a single atomic swap. Show the preview and wait for user approval. Above ₹2,000 the first placement returns a new challenge. Ask again before using the new ID. Replays and expired IDs fail. An external host must collect actual human consent. The server can validate the challenge sequence but cannot observe the host's UI.

The same schemas are available via bearer-authenticated `POST /api/tools/{tool_name}`. Account endpoints include `POST /api/signup`, `POST /api/login`, `POST /api/logout`, `GET /api/me` and `PUT /api/profile`. Chat uses `POST /api/chat` with `{"text":"..."}` and streams NDJSON. `GET /api/events` streams cart and order changes via SSE.

## Verification

```sh
npm test
npm run eval
npm run build
npm run browser
```

Tests launch separate servers on random ports with in-memory databases. Browser tests require Google Chrome and write screenshots only to ignored test-output. Eight tests cover SDK discovery and calls, auth, isolation, invalid inputs, checkout, replay, two approvals, diet, allergens, budgets, closed restaurants, status transitions and follow-up edits. The mobile Chrome test goes from recommendation through cancellation.

### Local evaluation, 21 December 2026

| Sample intents | Task successes | Detected constraint violations | Mean tool calls | Mean local elapsed | Model charges |
| --- | --- | --- | --- | --- | --- |
| 40 | 36 (90%) | 0 | 6.60 | 39.7 ms | $0 |

A fresh account per intent sends the original request through HTTP chat and the real MCP transport. The runner inspects the resulting cart, alternatives and order state, then sends yes on qualifying previews and verifies placement. Elapsed time includes state inspection and applicable follow-up turns, excludes account setup and disables artificial streaming delays. Model charges exclude hosting. Results depend on hardware.

The four misses are intents 15 and 29 (chicken biryani in Delhi and Pune) and 20 and 34 (desserts in Mumbai and Hyderabad). No matching open menus were available. Alternative suggestions earn no completion credit for those requests. For intent 5 the runner credits blocking an over-budget request and explaining the higher confirmation threshold. Separate tests exercise actual double approval. Intent 6 names a missing restaurant. A separate MCP test checks exclusion of injected descriptions. Repeated samples and rule-based grading limit generalization. Hidden tasks have not been run.

## Feature status and limits

- Implemented locally — guest and registered users, filters, strict profile checks, tools, chat edits, visible traces, streaming replies, checkout, SSE and single-dish reorder.
- Genie currently uses a deterministic intent parser and catalogue matching. It supports common English phrases and some Hinglish words. Complex requests, negations and multiple simultaneous edits may need separate turns. The assistant streams prepared text in chunks. No hosted LLM is configured.
- Browser speech input and read-aloud depend on browser support and permissions. Microphone use may involve a browser vendor service. Voice was not tested with a physical microphone.
- Addresses are display text. ETA uses supplied coordinates or city centres. Menu labels cannot establish cross-contact safety. Group ordering, weather suggestions and real payment are outside this build.

## Deployment

Use a single persistent Node service. Build with `npm ci && npm run build`, inject the original ZIP privately as a mounted file with `TWIGGY_ARCHIVE`, then start with `npm run seed && npm start`. Alternatively set a private `TWIGGY_ARCHIVE_BASE64` variable if the host supports its size. Keep dataset files outside public. Set `DB_PATH` to a writable persistent disk. Preserve Host, HTTPS, bearer headers and unbuffered streams in the proxy. The optional Dockerfile expects writable /storage and a runtime dataset secret. Docker and public hosting are pending verification. Do not deploy to ephemeral multi-instance functions with this storage design.

## AI usage log

21 December 2026 — OpenAI Codex assisted with interpreting the challenge, architecture, commerce rules, MCP integration, deterministic agent, React implementation, styling, tests, debugging and documentation. Image generation produced the four food illustrations. The mascot is an SVG. The catalogue and sample intents come from the challenge provider. Local test and evaluation commands produced the figures above.
