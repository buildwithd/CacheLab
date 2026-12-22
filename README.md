# CacheLab

**An interactive laboratory for understanding cache behavior, eviction decisions and workload-dependent performance.**

> A cache policy is only as good as the workload it serves.

CacheLab makes the internal behavior of replacement policies visible. Instead of presenting a single hit-rate number, it aims to help developers understand why cache policies succeed or fail under different access patterns.

**Status:** Working browser-based prototype; trace-driven diagnostics are in development planning. No hosted release yet.

## What is implemented

- Interactive LRU cache with GET and PUT operations, adjustable capacity (1–12), and MRU-to-LRU visualization.
- A hash map and doubly linked list implement the LRU policy.
- Step-by-step operation explanations, history, hits, misses and evictions.
- A reproducible demonstration and workload generator.
- A cache-aside simulator comparing LRU and a simplified LFU policy across capacities, using charts and tables.
- Input validation and a browser-based interface without a backend or build step.

## Engineering direction: explainable cache experiments

Conventional comparison charts establish which policy has a higher hit rate. CacheLab's proposed focus is explaining the conditions that produce that result.

**Planned — not yet implemented:**

| Capability | Engineering purpose |
| --- | --- |
| Workload composer | Generate sequential scans, recurring hot sets, bursts and abrupt popularity changes with deterministic seeds. |
| Policy timeline | Annotate individual misses, evictions and changes in workload phase. |
| Counterfactual replay | Compare baseline and alternate policies against an identical trace; highlight requests where their outcomes diverge. |
| Failure-case explorer | Identify scan pollution, frequency staleness and capacity pressure using controlled examples. |
| Cost-aware experiments | Estimate miss penalties and memory trade-offs under explicitly configured assumptions. |
| Experiment export | Produce a reproducible report containing trace, seed, settings and per-policy metrics. |

The intended contribution is an accessible, explainable workflow for studying policy behavior, not a claim to have invented caching or a new eviction algorithm.

## Architecture today

```mermaid
flowchart LR
    A[Interactive operations] --> B[LRU engine]
    C[Request sequence] --> D[Trace simulator]
    D --> E[LRU]
    D --> F[Simplified LFU]
    B --> G[State and history]
    E --> H[Comparison metrics]
    F --> H
    G --> I[Browser visualization]
    H --> I
```

The interactive mode leaves a GET miss unfilled; the workload analyzer uses cache-aside behavior and inserts an entry on a miss. LRU uses a Map for lookup and a doubly linked list for recency. The LFU comparator evicts the least frequent entry, breaking ties by recency.

| Operation | Average time | Space |
| --- | --- | --- |
| LRU GET / PUT | O(1) | O(C) total cache |
| Simplified LFU eviction | O(C) | O(C) total cache |

C is the cache capacity. These are algorithmic complexity statements, not measured throughput.

## Run locally

```bash
git clone https://github.com/buildwithd/CacheLab.git
cd CacheLab
python3 -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000/ in a modern browser. Native JavaScript modules need HTTP in most browsers. Any static server works. No build or package installation is required. Stop the server with Ctrl+C.

| File | Responsibility |
| --- | --- |
| `index.html`, `style.css` | Interface and layout |
| `app.js` | Browser controls, rendering, workload generation and validation |
| `src/policy.js` | Shared contract, capacity validation and counters |
| `src/lru.js`, `src/lfu.js` | Independent replacement policies |
| `src/simulation.js` | Shared request loop and hit-rate calculation |
| `src/demo.js` | Fixed commands shared by the UI and tests |

Try the predefined demonstration with capacity 3. Its expected result is 3 hits, 2 misses, 2 evictions and a 60% hit rate (GET operations only).

During automatic playback, Step stops the timer and advances once. Reset cancels playback. Manual cache changes are disabled while the timer runs. Editing analyzer inputs clears old results. More than 5,000 requests produces an error.

## Engine and tests

Run from the repository root with Node.js 24 (the CI version).

```sh
node --test
```

GitHub Actions runs the same command on pushes and pull requests. The suite checks the demo, detached snapshots, validation, LFU ties, 19,680 comparisons against an array model and 24,000 seeded LRU operations with structural checks. Browser controls are checked separately.

Both policies accept a positive safe integer capacity. They expose `size`, `get(key)`, `put(key, val)`, and `snapshot()`. Snapshots copy entries in most-recent-first order for the app's string keys and values. Only GET increments hit or miss counts. LFU starts at frequency one and counts hits and updates as touches. Reinsertion starts a new count.

```js
import { LRUCache } from './src/lru.js';
import { simulate } from './src/simulation.js';

simulate(LRUCache, ['A', 'A'], 2); // one miss, one hit
simulate(LRUCache, ['A', 'A'], 2, { fillOnMiss: false }); // two misses
```

Each simulation starts empty. Disabling fill leaves all misses unfilled. Interactive users can also insert items explicitly with PUT.

## Limitations

The current analyzer accepts up to 5,000 requests and caches string keys and values. The LFU model is deliberately simplified, with no frequency aging. Network latency, multi-level caches and distributed caching are not modeled. No measured performance benchmark is currently published.

## Development

Developed by **Sudrita Deb** as part of [BuildWithD](https://github.com/buildwithd). Originated as an algorithms course project and is being developed toward an independent engineering tool.

[LinkedIn](https://www.linkedin.com/in/sudrita-deb/)
