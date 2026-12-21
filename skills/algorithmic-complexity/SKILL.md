---
name: algorithmic-complexity
description: "Analyze time and memory complexity before choosing an algorithm or data structure: state constraints, derive Big-O time/space, pick the simplest optimal approach, bound caches and recursion, and report complexity with evidence. Use for every non-trivial algorithm, data-path, performance or memory-sensitive change."
version: 1.0.0
roles: [frontend-dev, backend-dev, solution-architect, system-analyst, tester, reviewer, teamlead]
tags: [algorithms, complexity, big-o, time-complexity, space-complexity, memory, data-structures, performance, optimization, constraints]
source: builtin
trust: curated
---

# Algorithmic complexity: time, memory and the simplest optimal choice

Complexity is a correctness property for any non-trivial computation. A solution that is correct on small examples but O(n^2), unbounded in memory or repeated per render/request is not done. State the constraints first, choose the algorithm and data structures from them, and report time and space complexity with evidence. Project rules and the host prompt take precedence over this skill.

## Rules (binding for non-trivial work)

1. **Constraints first.** Before coding, write the input size bounds (n, m, rows, messages, tokens, payload bytes), call/request rate, latency budget and memory budget. If the task does not state them, state the assumptions you will design for (and flag them as assumptions). An algorithm is only optimal relative to constraints.
2. **Complexity is reported, not implied.** In the handoff/artifact state: expected and worst-case **time** O(...), **auxiliary space** O(...), the dominant operation (why), the rejected simpler/alternative approach and why it is worse under the constraints, and the benchmark/measurement when performance is a requirement.
3. **Choose data structures before loops.** Map/Set lookups (O(1) expected) instead of Array.find/includes in a loop; heap for top-k; sorted array + binary search; prefix sums; monotonic stack/deque; union-find; trie; BFS/DFS on graphs; DP table/rolling array. A better data structure usually beats micro-optimizing a loop.
4. **Memory is part of the budget.** Count auxiliary space, recursion stack depth, copies/slices/spreads, caches, queues and buffered responses. Prefer streaming/chunking/bounded buffers over loading everything; bound caches (size/TTL); free listeners, timers, workers and object URLs; avoid unbounded memoization and retained closures.
5. **No hidden quadratic/N+1.** Audit every nested loop, every lookup inside a loop, repeated sort, repeated serialization and repeated scan. Prefer an index map, single pass, two pointers, sliding window, merge or batch load.
6. **Simplicity before cleverness.** Start from a correct brute-force baseline, identify the structure that removes redundant work, then choose the simplest optimal algorithm. Do not add a complex algorithm or pattern without a measured/constraint-based reason (KISS/YAGNI). Micro-optimizations only after complexity and profiling evidence.
7. **Verify empirically within bounds.** When performance or memory is a stated requirement, run a small deterministic benchmark/measurement with representative sizes and record command + result; do not run unbounded stress tests or long loops. Verify edge cases (empty, single, duplicates, max size, adversarial order) and state what was not measured.
8. **Review the claim.** A reviewer/QA must compare the stated complexity with the actual code and constraints: missing complexity analysis, a hidden O(n^2)/N+1, an unbounded cache or a memory claim without evidence is a finding (major when it violates the stated budget or realistic scale).

## Construction guide (problem signal → approach → typical time/space)

| Signal / problem | Approach | Typical time / auxiliary space |
|---|---|---|
| Membership, counting, dedupe, two-sum, last-seen | Hash map / Set | O(n) / O(n) |
| Sorted input, pair/range/merge, remove duplicates | Two pointers / merge | O(n) / O(1) |
| Contiguous subarray/substring constraint | Sliding window | O(n) / O(k) |
| Monotonic answer space / sorted predicate | Binary search | O(log n) / O(1) |
| Top-k / k-way merge / scheduler / Dijkstra | Binary heap | O(n log k) or O((V+E) log V) |
| Tree/graph reachability, shortest unweighted path, layers | BFS/DFS | O(V+E) / O(V) |
| Connectivity, cycle in undirected graph, Kruskal | Union-find | ~O(α(n)) per op / O(n) |
| Prefix/range sums, difference arrays | Prefix sums / diff | O(n) build, O(1) query / O(n) |
| Next greater/smaller, histogram, brackets | Monotonic stack | O(n) / O(n) |
| Overlapping subproblems with optimal substructure | DP (memo/tabulation, rolling rows) | O(states × transitions) / O(states) or O(width) |
| Prefix dictionary / autocomplete / IP routing | Trie | O(total chars) / O(total chars) |
| Scheduling, intervals, rate limits | Sort + sweep / heap / token bucket | O(n log n) or O(1) per request |
| Recursive tree/JSON/UI traversal | Iterative stack or bounded recursion | O(nodes) / O(depth) |

## Time vs memory trade-offs

- **Memoization trades space for time**; hash/index maps trade O(n) space for O(1) lookups; sorting trades O(n log n) time for O(1)-ish scanning; streaming trades latency/throughput for lower memory; caches trade freshness/space for latency.
- Prefer the option that meets the tightest stated constraint with the simplest code. State the trade-off explicitly (e.g., "O(n) memo Map instead of O(n^2) DFS; memory O(n) is acceptable for n ≤ 1e5").
- When memory is the binding constraint, use rolling arrays, in-place two pointers, streaming/chunking, bounded LRU, typed arrays, or release references early.

## Evidence and handoff

Include in the task handoff/result:
- Constraints assumed (n/m/bytes, rate, latency/memory budget).
- **Time complexity O(...)**, **space complexity O(...)**, dominant operation; worst-case and why.
- Data structures/algorithms chosen and the simpler/alternative rejected with reason.
- Edge cases checked; benchmark/measurement command and result when performance/memory is in scope; anything unverified marked as such.

## Anti-patterns

- "It works on the sample" with no complexity analysis for a non-trivial loop, sort, search or aggregation.
- Array.find/includes/indexOf inside a loop over the same array; repeated sort/serialize; nested loops over tasks/items/rows; recomputing derived data on every render/request.
- Unbounded memoization/caches/queues/buffers, loading whole tables/files into memory, copying large arrays per step, deep recursion without a depth bound.
- Letting a large/huge benchmark or stress test run unbounded; claiming speed/memory without measurement or constraints.
- Premature micro-optimization or pattern ceremony instead of the right data structure and the simplest optimal algorithm.

## References

- Big-O Cheat Sheet: https://www.bigocheatsheet.com/ ; 30-seconds Big-O reference: https://github.com/mikeyhodl/30-seconds-of-code
- CLRS / algorithm design fundamentals; LeetCode constraints-first habit (input bounds determine the target complexity).
- MDN performance: https://developer.mozilla.org/en-US/docs/Web/Performance ; web.dev performance: https://web.dev/performance/ ; Node.js memory: https://nodejs.org/en/learn/diagnostics/memory
- Project rules and the host prompt take precedence where this skill differs.
