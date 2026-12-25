# Five days of delivery

Make one meaningful, tested commit on each date. Push after verifying the staged files and running the relevant checks.

| Date in December 2026 | Work | Acceptance check |
| --- | --- | --- |
| 21 Mon | Ship the first working web app, catalogue importer, authenticated MCP, checkout and baseline eval | Seed from private ZIP, run build, integration tests, browser test and all 40 intents |
| 22 Tue | Completed locally and verified with Bedrock. Improved the language planner with structured intent extraction, negation handling and multi-turn corrections. Keep explicit consent in code | 19 tests passed, including a budget change and an impossible substitution. Offline baseline maintained at 36/40. Live bilingual test passed |
| 23 Wed | Completed browser session migration, concurrent cart guards, expanded allergen checks, cart comparisons and mealtime picks | 36 tests passed including parallel users and stale approvals. [Inspector trace](inspector-trace.json) covers all eleven tools. [Review](JUDGE_REVIEW.md) includes a demo and catalogue audit |
| 24 Thu | Implemented live tracking, keyboard navigation, voice recovery and local deployment checks. Public host selection deferred | Passed isolated Chrome signup, local TLS, bearer MCP, offline recovery, five live stages and persistence across both Node restart and Docker replacement |
| 25 Fri | Fixed the audit cases and added language, profile and cross-tab regressions. Prepared Railway deployment | 56 tests passed. Offline 36/40. Live Bedrock smoke test passed. Verify the public origin separately |

Reserve 26–27 December for a final remote smoke test, walkthrough practice and submission. Be ready to explain how confirmation rotation prevents replay, why unavailable meals count as misses and how storage would change for multiple replicas.
