---
name: frontend-algorithms
description: "Frontend time/memory efficiency: bound JavaScript data-structure costs, render/reconciliation work, DOM/layout/reflow, event and network work, caching and memory leaks. Choose optimal data structures and update patterns, measure with the Profiler, and report complexity for UI data paths."
version: 1.0.0
roles: [frontend-dev, tester, reviewer, solution-architect]
tags: [frontend, algorithms, complexity, big-o, memory, react, rendering, dom, performance, virtualization, leaks, optimization]
source: builtin
trust: curated
---

# Frontend algorithms: keep render, data and memory bounded

A UI that is correct on 20 rows can freeze on 20,000. Frontend performance is algorithmic: data-structure choice, work per render, DOM/layout cost, event frequency, network fan-out and retained memory. Apply this skill together with algorithmic-complexity; project rules and the host prompt take precedence.

## Rules

1. **State the data scale and interaction budget.** Rows/messages, update frequency (typing, scroll, live events), target interaction latency (aim under ~100 ms for user-visible updates, long tasks under ~50 ms) and client memory. If unknown, assume realistic worst-case and flag it.
2. **Pick structures for repeated work.** Index lists by id with Map for O(1) lookup; use Set for membership/dedupe; group with Map before rendering; sort once (useMemo/compute outside render); avoid Array.find/filter/includes nested in a loop or per row; avoid O(n^2) comparisons in render, filtering, merging or message threads.
3. **Make each render O(visible work), not O(total data).** Derive and memoize transformed data (selectors/useMemo) from stable inputs; do not recreate big arrays/objects/Sets in render; use stable keys (never array index for reorderable lists); split state so an input keystroke does not re-render the whole tree; keep context providers small and value-stable; avoid inline derived state duplication.
4. **Virtualize and paginate.** Long lists/tables/logs use windowing/virtualization (render visible window + overscan), cursor pagination or incremental loading; never render unbounded history. Load heavy views/code lazily (dynamic import, IntersectionObserver).
5. **Respect DOM/layout cost.** Batch DOM reads then writes; avoid layout thrash from alternating getBoundingClientRect/offsetHeight with style writes; animate transform/opacity only; avoid forced synchronous layout in scroll/resize handlers; use content-visibility where appropriate; debounce/throttle high-frequency input/scroll/resize (with cleanup) and do not run heavy computation on every keystroke.
6. **Bound events, timers, requests and workers.** Clean up listeners, timers/intervals, observers (ResizeObserver/IntersectionObserver/MutationObserver), AbortControllers and workers on unmount/route change; cancel stale requests; avoid per-row timers/subscriptions; coalesce live updates (batching, requestAnimationFrame); offload genuinely heavy CPU work to a Web Worker only when the data volume justifies it.
7. **Account for memory.** Release object URLs, subscriptions, caches and large closures; bound client caches/Maps (LRU/size/TTL); use WeakMap/WeakSet for DOM/object metadata when lifetime follows objects; avoid detached DOM trees, unbounded logs/history/undo stacks, duplicated server data and large base64 blobs in state; clear aborted request buffers; avoid retaining whole datasets in closures. Profile with DevTools Memory/Performance and React Profiler.
8. **Report complexity with evidence.** For non-trivial UI data paths state: time O(...) per update/render, auxiliary space O(...), dominant cost (sort, filter, diff, layout, network), chosen data structure, and measurement (React Profiler/Performance panel/benchmark) when performance or memory is in scope. Missing analysis for a non-trivial path is a review finding.

## Frontend selection guide

| Need | Prefer | Avoid |
|---|---|---|
| Lookup/replace/update item by id | Map index (id → item), O(1) | array.find/indexOf per row or per event |
| Dedupe/tag/selection state | Set / Map | array.includes in nested loop |
| Filtered/sorted/grouped view | Derive once (selector/useMemo) from stable inputs | recomputing in render for each row; sort in JSX |
| Long list/table/log | virtualization/windowing + pagination | rendering all rows; unbounded "load more" append |
| Rapid input/scroll/resize | debounce/throttle + rAF; keep handler cheap | synchronous heavy filter/layout per event |
| Search/autocomplete | prebuilt index/prefix map; debounce + abort stale | filtering huge arrays per keystroke, racing requests |
| Tree/comments/graph UI | iterative traversal, flatten once, memoized nodes | recursive render causing deep stacks/re-renders |
| Large computation (parse/diff/search) | Web Worker with transferable/bounded payload | blocking main thread with long loops |
| Caching fetched data | bounded LRU/TTL cache; cancel stale | unbounded Map; caching every response forever |
| Animation | transform/opacity; CSS transitions; reduced motion | layout-triggering top/left/width/height animation |

## Memory-leak checklist

Event listeners and subscriptions removed on unmount; intervals/timeouts cleared; observers disconnected; AbortController aborted; workers terminated; object URLs revoked; pending promises guarded against setState after unmount; caches bounded; no module-level growth per route/component; no detached DOM retained in closures; large state cleared when a view closes; no duplicate copies of server data in multiple stores.

## Evidence and anti-patterns

Report changed files, data-scale assumptions, complexity/space, measurements (Profiler/DevTools/benchmark command and representative input size), and any unverified claim marked unverified. Anti-patterns: rendering unbounded lists; nested array lookups; sorting/filtering large arrays per render; unstable keys; context/state causing full-tree re-renders; unbounded caches/logs; leaked listeners/timers/object URLs; heavy work in input/scroll handlers; micro-optimizing memoization while the real cost is O(n^2) data work or an unvirtualized DOM; claiming "fast" without measurement.

## References

- React docs: rendering lists/keys, useMemo/useCallback, Profiler: https://react.dev/learn ; https://react.dev/reference/react/Profiler
- MDN performance & memory: https://developer.mozilla.org/en-US/docs/Web/Performance ; https://developer.mozilla.org/en-US/docs/Web/API/Performance_API
- web.dev: rendering performance, long tasks, INP/Web Vitals: https://web.dev/articles/rendering-performance ; https://web.dev/articles/optimize-long-tasks ; https://web.dev/vitals/
- patterns.dev performance/composition: https://www.patterns.dev/ ; Big-O Cheat Sheet: https://www.bigocheatsheet.com/
- Project rules and the host prompt take precedence over this skill.
