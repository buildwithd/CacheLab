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
```

Open `index.html` in a modern browser, or serve the directory with a local static server.

```text
index.html   Interface
style.css    Layout and styling
app.js       Cache implementation, simulation and visualization
```

Try the predefined demonstration with capacity 3. Its expected result is 3 hits, 2 misses, 2 evictions and a 60% hit rate (GET operations only).

## Validation roadmap

- Extract policy engines into independently testable modules.
- Assert eviction order, capacity bounds and linked-list consistency.
- Compare all policies against fixed reference traces.
- Publish reproducible experiments with per-phase hit rate, eviction count and estimated miss cost.

## Limitations

The current analyzer accepts up to 5,000 requests and caches string keys and values. The LFU model is deliberately simplified, with no frequency aging. Network latency, multi-level caches and distributed caching are not modeled. No automated test suite or measured performance benchmark is currently published.

## Development

Developed by **Sudrita Deb** as part of [BuildWithD](https://github.com/buildwithd). Originated as an algorithms course project and is being developed toward an independent engineering tool.

[LinkedIn](https://www.linkedin.com/in/sudrita-deb/)
