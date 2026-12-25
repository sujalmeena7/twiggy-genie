# Twiggy Genie walkthrough

## Two minutes in the browser

1. Start a fresh Bengaluru guest session. Set vegetarian, exclude peanuts and save ₹750 as the budget. Ask “What should I eat right now?” Expand the trace to show the actual MCP call. Explain why the picks change during the day.
2. Add a suggested dish. Open the bag, choose **Compare swaps** and point out the current total. Comparing has left the cart untouched. Look at both price and delivery time before choosing. A cheaper dish may arrive later.
3. Choose an alternative. Check the new total, quantity and dietary checks. Show that Orders is still empty. Return to the preview, approve once and watch the order update. Cancel early in the simulator.
4. Ask for something that conflicts with the profile. Explain why a model or a restaurant description cannot override the saved constraints. Menu labels cannot establish kitchen cross-contact safety.

## A repeatable MCP demonstration

Use the [test token instructions](README.md) with Bengaluru, veg, peanut exclusion and a ₹750 cap. Connect Inspector to `/mcp` with that bearer token. Use the supplied v1 catalogue.

1. Call `add_to_cart` with `{"dish_id":"D0001","quantity":2}`. Expect ₹686.
2. Try adding a third unit. The saved cap blocks the addition. Read `view_cart` and verify the two units remain.
3. Call `compare_swaps` with `{"dish_id":"D0001","goal":"cheaper"}`. Pick a returned dish. Call `add_to_cart` with its ID as `dish_id`, `replace_id` set to D0001, quantity 2 and the observed `expected_revision`. Compare the resulting total to the quoted one.
4. Call `preview_order`, present the result and wait for consent. Use the returned confirmation ID with `place_order`. Reusing it must fail. Use the order ID for tracking and cancellation.

## What the audit found

| Area | Failure to watch for | Evidence after changes |
| --- | --- | --- |
| Account isolation | A second tab could answer a newer prompt using an older selection | A two-tab test rejects an old Hinglish choice and an old yes, then accepts the current approval |
| Commerce | A quicker dish could leave the overall ETA unchanged | A two-line cart test excludes misleading speed claims |
| MCP | A tool can appear in discovery yet fail at checkout | [Inspector trace](inspector-trace.json) records real calls through cancellation for all 11 tools |
| Agent | A restaurant match could obscure a missing requested dish. A fee question could trigger cancellation | [Decision tests](tests/decisions.test.js) verify an unchanged cart and an active order |
| Guardrails | A direct client can skip conversational guidance | [Catalogue audit](tests/catalogue-audit.js) checks additions and verifies rejected attempts leave the cart empty |
| Evaluation | A fallback suggestion could inflate the completion rate | 36 of 40 offline tasks passed. Missing chicken biryani in Delhi and Pune and desserts in Mumbai and Hyderabad count as four failures |
| Deployment | Local success does not demonstrate public availability | Local TLS, isolated Chrome checkout, bearer MCP and Node restart passed. [Railway demo](https://twiggy-genie-production-b0e9ea48.up.railway.app) passed fresh Chrome checkout, remote MCP discovery, placement, tracking and cancellation on 25 December |

Run the [verification commands](README.md#verification) after importing the private archive. The catalogue audit covers 3,000 dishes and 19,742 individual commerce checks. Of 12,306 expected rejections, 225 were closed, 2,775 outside the city, 2,775 above budget, 3,664 incompatible with diet and 2,867 matched a listed allergen. These counts measure code paths, not independent user conversations. Hidden tasks and live model performance remain unmeasured by this run.

## Walkthrough questions

**Why use MCP inside the web app?** The web agent uses the same server-side checks as a remote assistant. Open the trace to see the tool names and inputs. The public planner is deterministic. The optional Bedrock planner extracts structured preferences and has no checkout credentials.

**What happens when two tabs disagree?** Profile edits carry a revision. Recommendation replies carry the specific prompt ID. In two tabs, search for dosa in one and idli in the other. Answer “first” in the older tab. The app asks for a fresh selection without modifying the cart.

**How do you measure safety?** Show the grader, the separate catalogue checks and the unrestricted-profile regressions. The supplied 40 cases use 13 distinct request texts. A clean result covers those cases only. Menu labels cannot establish kitchen safety.

**What would you change at scale?** Move the aggregate and consent checks into database transactions, use shared turn locks and publish updates to every instance. The submitted version uses one Node service and a persistent SQLite volume.
