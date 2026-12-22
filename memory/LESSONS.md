# Operational Lessons & False-Positive Memory (`LESSONS.md`)

> **Why this file exists** (inspired by *"聊聊我们在探索的 AI For Security"*):
> Instead of heavy vector RAG, verified false positives, benign operational patterns, and recurring engineering root causes are recorded here in compact Markdown.
> Every proactive patrol (`npm run patrol`) **reads this file FIRST** to suppress known noise while still forcing fresh re-verification of live signals.
> Run `npm run memory:compact` periodically to deduplicate and prune stale entries.

<!-- LESSONS_TABLE_START -->
| ID | Status | Rule | Scope | Pattern / Evidence | Verdict | Date |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| L-001 | active | `UNLINKED_CVE_NEWS` | `rss-bis` | BIS / FSI Supervision publishes macro FX/inflation papers without cyber CVEs; Reg/CERT tab filters BIS items to cyber/resilience/payment keywords. | suppress_noise | 2026-12-21 |
| L-002 | active | `FEED_STALE_48H` | `feodo-tracker` | abuse.ch Feodo Tracker recommended blocklist legitimately holds 1 active IP with older `last_online` date when botnet infrastructure is quiet (HTTP 304 verified). | known_benign | 2026-12-21 |
| L-003 | active | `FEED_FORMAT_CHECK` | `wiz-agentic-iocs` | Wiz Research CSV header starts with `Type,Value,Description` (column 0 is type label, e.g. `IP Address`, not IOC value). Parser verified live (`74 IP Address`). | resolved_rule | 2026-12-21 |
| L-004 | active | `FEED_FORMAT_CHECK` | `artex-and-friends` | stats.json` stores object-keyed `frameworks.artex.live_ips` (not array); Hong Kong (`HK`) exposure tracked via `ARTEX_HK_EXPOSURE` rule. | resolved_rule | 2026-12-21 |
| L-005 | active | `DATA_HYGIENE` | `rss-bis` | BIS RSS uses Dublin Core `<dc:date>` instead of `<pubDate>`. `fetcher.mjs` parses `dc:date` and returns `null` rather than fabricating `now()`. | resolved_rule | 2026-12-21 |
| L-006 | active | `SECLAB_RULE` | `security-playground` | Express handlers using `db.query(...)` and destructured `const { policyId } = req.body` previously tripped `isGraphql`; regression-tested to grade `F (5/100)`. | resolved_rule | 2026-12-20 |
<!-- LESSONS_TABLE_END -->
