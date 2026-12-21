---
name: backend-algorithms
description: "Backend time/memory efficiency: bound request-path complexity, queries and indexes, N+1, sorting/dedupe/joins, caching, streaming/backpressure and memory growth. Choose optimal algorithms and data structures, measure query/benchmark costs, and report time/space complexity with evidence."
version: 1.0.0
roles: [backend-dev, tester, reviewer, solution-architect]
tags: [backend, algorithms, complexity, big-o, memory, database, indexes, n+1, streaming, caching, performance, concurrency]
source: builtin
trust: curated
---

# Backend algorithms: bound time, queries and memory per request

Backend correctness includes behavior at realistic volume: rows, payloads, concurrency and failure. A handler that scans a table, calls a service per item, buffers a whole file or grows an unbounded cache is not done. Apply this skill together with algorithmic-complexity; project rules and the host prompt take precedence.

## Rules

1. **State scale and budgets.** Rows/records, payload bytes, requests/sec, p95 latency, memory per process/worker, concurrency and retention. If not provided, state assumptions and design conservatively; do not hide a full-table path behind "small data".
2. **Complexity per request path.** Account for every layer: routing/parsing, service loops, DB queries/joins, serialization, cache, network fan-out. Prefer O(1)/O(log n) lookups by id/index; avoid O(n^2) loops, repeated scans, sorting/filtering in memory when the database can index/order/limit; push filtering, pagination and aggregation to the data layer where appropriate.
3. **Queries and indexes.** Match every new access path to an index (composite order matters); inspect EXPLAIN/query plan for hot queries; avoid N+1 (batch load with IN/join/Map), SELECT * on wide/large tables, unbounded result sets, repeated count+page scans, OFFSET deep pagination (prefer keyset/cursor), and missing limits/timeouts. Batch writes/transactions where atomicity requires it; do not hold transactions across network calls.
4. **Stream, chunk and apply backpressure.** Never load whole tables/files/uploads into memory; use streams/cursors/chunked batches with bounded size; honor backpressure and client aborts/timeouts; cap request/response bodies; write artifacts through the queue; release buffers. Prefer typed arrays/buffers and single-pass transforms for large data.
5. **Bound caches, queues and buffers.** Caches need size/TTL/invalidation policy and memory accounting; queues need max length/retry/dead-letter policy; per-request buffers need limits; avoid unbounded memo maps, in-memory aggregation of all users/items, and unbounded concurrency (use a bounded pool). Caching is a trade-off: state invalidation and staleness risk explicitly.
6. **Choose algorithms/data structures deliberately.** Hash map/set for membership/dedupe/grouping (dedupe before fan-out; group then batch); heap for top-k/scheduling; sorted list + binary search; interval merge/sweep for ranges; token bucket/leaky bucket for rate limiting; sliding window for quotas; union-find for connectivity; BFS/DFS/topological sort for dependency graphs; DP for optimal substructure; consistent hashing for partitioning; idempotency keys with unique constraints for exactly-once effects. State the simpler alternative rejected.
7. **Concurrency and failure cost.** Bounded concurrency, locks/optimistic versions/unique constraints to prevent lost updates; idempotent retries; timeouts+AbortSignal on every external call; circuit-breaker/backoff for flaky dependencies; avoid holding memory/locks while waiting; check memory under concurrent requests.
8. **Measure and report.** For performance-sensitive paths run a bounded benchmark / EXPLAIN (ANALYZE, BUFFERS) / load check on representative data and record command + result; do not run unbounded stress loops. Handoff states: constraints, time O(...) per request, auxiliary space O(...), query/index plan, cache/queue bounds, rejected alternative, measured evidence or unverified marker.

## Selection guide

| Signal | Prefer | Avoid |
|---|---|---|
| Lookup/update by id | PK/indexed query, O(log n)/O(1) | full scan + array find |
| List endpoint | keyset pagination + index order + limit | OFFSET deep pagination, unbounded list |
| Related records for N items | join or batched IN/Map load | N+1 query per item |
| Dedupe/group before processing | Set/Map group, then batch | nested loops / O(n^2) uniqueness checks |
| Top-k / priority scheduling | bounded heap O(n log k) | sort all rows then slice when k is small |
| Rate limiting/quota | token bucket/sliding window, O(1) per request | scanning all request timestamps |
| Large file/export/import | stream/chunk with backpressure, bounded buffers | read whole file/response into memory |
| Expensive repeated read | cache with TTL/size/invalidation; measure hit rate | stale unbounded Map |
| Fan-out to many workers | bounded worker pool + queue limits | unbounded Promise.all or queues |
| Distributed side effects | transactional outbox/idempotency key/unique constraint | best-effort dual writes |
| Graph/dependency ordering | topological sort/BFS/Dijkstra | repeated recursive scans |

## Memory and DB checklist

Row/result limits on every list; indexes for new filters/order/joins; no N+1; no full-table loads; bounded caches/queues/buffers; streams closed on error/abort; payload size limits; timeout/AbortSignal on external I/O; transaction short and not spanning network; unique constraints/idempotency for retries; bounded concurrency; memory measured under load where relevant; serialization of large payloads streamed/chunked; no secrets/PII in logs.

## Evidence and anti-patterns

Report changed files, complexity per request, query plan/indexes, cache/queue bounds, benchmark/load command and output, and unverified claims marked unverified. Anti-patterns: N+1; missing index; full-table scan/load; OFFSET deep pagination; unbounded caches/queues/Promise.all; loading large files/payloads into memory; O(n^2) dedupe/merge in handler; transaction across network; missing timeout/cancellation; claiming "fast" without measurement; micro-optimizing JS loops while the real cost is queries/serialization/memory.

## References

- Big-O Cheat Sheet: https://www.bigocheatsheet.com/ ; PostgreSQL EXPLAIN/performance: https://www.postgresql.org/docs/current/using-explain.html ; indexes: https://www.postgresql.org/docs/current/indexes.html
- Node.js memory and streams/backpressure: https://nodejs.org/en/learn/diagnostics/memory ; https://nodejs.org/api/stream.html
- Martin Fowler — enterprise patterns (Repository, Unit of Work, CQRS, Saga, Outbox): https://martinfowler.com/eaaCatalog/ ; https://martinfowler.com/articles/patterns-of-distributed-systems/
- Project rules and the host prompt take precedence over this skill.
