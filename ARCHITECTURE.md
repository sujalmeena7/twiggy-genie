# Architecture

```mermaid
flowchart LR
  UI[React web app] -->|NDJSON| G[Genie planner]
  G -->|Message and previous search term| B[Optional Bedrock tool call]
  B -->|Zod-validated meal preferences| G
  G -->|SDK client with user bearer| M[Streamable HTTP /mcp]
  X[External MCP client] --> M
  UI -->|Browse and cart controls| A[Commerce HTTP API]
  M --> C[Validated commerce operations]
  A --> C
  C --> D[(SQLite)]
  C --> R[Private read-only catalogue]
  D --> S[Order simulator and SSE]
  S --> UI
```

## Data and trust boundaries

- The import script verifies the original v1 ZIP. Restaurant and dish IDs are immutable. Dish.restaurant_id joins each dish to one restaurant. The server drops restaurant descriptions before exposing records. No text from menus can request a tool call.
- Users are keyed by random ID with an optional unique email, scrypt digest salted by user ID and a JSON aggregate. The aggregate contains profile, dish-to-quantity map, order snapshots, chat memory and one pending approval. Guest accounts have no password. Sessions store a hash of an opaque bearer, user ID and seven-day expiry. The server resolves ownership from the token only.
- Express and the stateless MCP transport share one synchronous operation boundary. Zod parses input and validates output before SQLite saves a changed aggregate. A synchronous read, validation and write cannot interleave inside the single Node event loop. Chat turns may span multiple requests. A per-user lock serializes chats, and each tool reloads current state.
- Search intersects profile and request filters. Nonveg permits all categories, eggetarian excludes meat, veg excludes egg and meat, and Jain also requires the Jain flag. Unknown saved allergens fail closed. Never rely on the parser for permanent restrictions. Save them in Preferences.
- Travel minutes equal the ceiling of Haversine kilometres times 60 divided by 25. ETA adds prep time. Multiple restaurants are allowed with parallel dispatch and the longest ETA shown. Totals sum menu prices times quantities in whole rupees. There are no hidden taxes or fees. The dataset open flag is authoritative.
- Profile or cart changes invalidate previews. A preview ID lasts five minutes. Placement validates the stored ID, expiry, current diet, budget and open status. A high total consumes the first token and rotates it. Final placement writes an immutable item snapshot, clears the cart and consumes approval in the same user update.
- Order state is derived from elapsed time in 30-second steps through PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED. Cancellation before PREPARING sets a terminal flag. SSE checks for changes every two seconds and reconnects periodically.

## Combined meals

The chat parser separates dish names and quantities before the optional model step. A read-only `plan_meal` request filters open menus by city, profile, active restrictions and line preferences. The simulator has additive prices, no per-restaurant fees and no same-restaurant requirement. Choosing the cheapest eligible match for each line therefore minimizes the combined price. ETA is the slowest line, assuming parallel preparation and delivery. A missing match returns no partial selection. Over-budget quotes can be reconsidered in the next turn without adding anything.

If a quote exceeds the cap, the assistant removes the highest-priced extra portions first, down to one per requested line. Each step maximizes the savings for that number of removed portions. This minimizes portions lost under the additive price model. The existing cart is never reduced. If even one of each cannot fit, no adjustment is offered. Choosing the suggestion runs a fresh quote before the separate Add meal action.

The quote carries the current cart revision. One `add_to_cart` call applies all additions to a copy, merges identical IDs, checks the combined quantities, revalidates the full cart and commits one revision. Reordering uses the same operation. A quote grants no checkout authority. Even after adding a meal the user must approve a fresh preview.

## Planner boundary

The app handles approvals, order operations and common edits locally. For a new search the Bedrock adapter sends one short request with one function schema. Zod rejects extra fields, unexpected function names, multiple calls and invalid values. A model-generated query must match the catalogue. Explicit local terms take priority. Diet and allergen constraints are combined conservatively, and the profile budget always applies. The commerce layer rechecks active chat limits during mutations, previews and placement, including manual cart controls.

The planner_usage table reserves an attempt with one conditional SQLite upsert before any network call. There are no automatic retries. HTTP failures and timeouts trigger a cooldown. Regular tests disable the provider. The configured region is validated and redirects are refused. The model has no direct MCP access or checkout action.

## Session and concurrency boundaries

The web client exchanges its previous local-storage credential once for a rotated HttpOnly, SameSite=Strict cookie scoped to /api. The Secure flag is enabled outside loopback. Browser requests carry a custom header and an account identifier after initial load so stale tabs can detect an account change. MCP requires bearer authentication. The live stream checks session validity before each update. A preview belongs to its issuing session, including the second approval for high totals.

During a chat turn the server allows only that turn's MCP client to mutate the user's cart or orders. Other users can continue ordering. The lock is released before streaming the completed answer. For direct edits, the browser sends the revision it observed. A stale edit is rejected before mutation. Relative additions remain available to clients that omit the revision. These guarantees assume one Node process per database.

## How Genie compares meals

The browser and external assistants share two read-only MCP tools. `suggest_now` ranks eligible items using the current Asia/Kolkata meal period, recent non-cancelled orders, rating and ETA. Time is a ranking signal. It cannot override the remaining budget or dietary filters.

`compare_swaps` evaluates replacements at the original quantity, holding the rest of the cart constant. It compares total rupees and the maximum ETA across lines. If a second item still takes 30 minutes, changing a 25-minute item to a 15-minute item saves no delivery time. A faster-only request excludes that swap.

The agent remembers the offered choices and cart revision. Browser replies carry the prompt identifier, which changes even when a new comparison has an identical cart. English and Hinglish answers share one normalizer. A stale answer returns before mutating the newer prompt. Selecting a current option uses `add_to_cart` with `replace_id` and `expected_revision`, followed by a fresh preview and a separate approval.

## Delivery updates and recovery

The simulator derives the order stage from its persisted creation time. Every 30 seconds it advances by one step, completing in two minutes. Catalogue delivery estimates are separate from this accelerated demo clock. Cancellation is available through acceptance. The browser reads an authenticated SSE snapshot on connection and changes thereafter, with a two-second heartbeat. After a network drop or 12 seconds of silence the client reconnects and fetches the current snapshot. An interrupted chat response never automatically replays an order.

The container receives the ZIP at runtime, verifies its checksum and extracts the catalogue outside the static web root. SQLite lives on the persistent volume. The HTTP readiness check only reports whether the service can read its database. The [local test commands](README.md#verification) cover process restarts and a TLS proxy with a temporary certificate. A public deployment still needs separate checks against its actual origin.

## Trade-offs

The embedded database and fixed catalogue make local evaluation reproducible. Large order histories increase write cost. Multi-replica deployment would require normalized tables, transactional locks, shared rate limits and distributed event delivery. Guest provisioning is public for the test contract. A production rollout needs data retention controls and stronger abuse prevention. Bedrock helps interpret language while profile enforcement and approval state remain local.

## Concurrent profiles and choices

Profiles carry their own revision. Browser updates compare the version seen by the editor with the stored version before replacing any fields. The event stream carries profile changes alongside the cart. A new profile clears obsolete chat choices. Every current list, swap and checkout prompt gets a new identifier. The browser sends it back with an ordinal or approval, preventing a reply from one tab from acting on a different tab’s list.

Ranking by price or time uses each venue’s minimum as a lower bound. The agent can stop fetching menus once three distinct dishes beat the next venue’s lower bound. A follow-up page excludes previously displayed IDs and preserves the serving count.
