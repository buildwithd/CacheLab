# CacheLab

A browser lab for inspecting individual LRU operations and comparing LRU, LFU and FIFO on identical workloads. No backend, build step or application dependencies.

## Run locally

```sh
git clone https://github.com/buildwithd/CacheLab.git
cd CacheLab
python3 -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000/ in a modern browser. Serve over HTTP for native JavaScript modules. Stop the server with Ctrl+C. For the Phase 2 review, switch to `feature/workload-replay` before launching.

- **Interactive LRU** accepts string GET/PUT operations at capacities 1–12. GET misses leave the cache unchanged. Run Demo at capacity 3 gives 3 hits, 2 misses, 2 evictions and 60% (GETs only). Step pauses playback and advances once. Reset cancels playback.
- **Performance analyzer** compares LRU and LFU across capacities using a fixed sample or pasted keys.
- **Workload experiments** compares selected policies at one capacity across phases. Both analyzers start empty and insert on misses. The experiment keeps cache state between phases. Editing settings hides previous results.

## Try two experiments

1. Jump to workload experiments and choose **Load A A B C A example**. This resets settings to defaults and runs a manual trace with capacity 2. Request 4 misses everywhere. LRU and FIFO evict A, while LFU retains A (two uses) and evicts B (one use). At request 5 only LFU hits. Click the eviction link on a miss to inspect request 4. LRU and FIFO have 20% hits and 41 cost units each. LFU has 40% and 32 units.
2. Reload for the default composition. Seed 2024, universe 12, capacity 2, window 5, all policies. Use 30 recurring hot requests over two keys followed by 60 sudden-shift requests with two keys per set. This yields three measured phases. LRU and FIFO each record 86 hits out of 90, LFU records 67. In the final phase LFU records 9 hits out of 30. Inspect request 63 and its link to request 62. This example describes one trace, with no general policy ranking implied.

[Five-request replay](docs/replay.png) · [Phase comparison](docs/phases.png)

## Workload rules

Add rows in execution order. Choose a request count per generated row. The total must be 1–5,000. Capacity, rolling window and generated universe each accept 1–5,000. Generated keys are K0 through K(U−1) for universe U. A local Mulberry32 stream starts from the unsigned 32-bit seed once per composition. The same ordered settings reproduce the same trace. Scan and cycle use no randomness.

| Pattern | Parameter and behavior |
| --- | --- |
| Sequential scan | Start at key index 0 through U−1, advance and wrap at U. |
| Recurring hot set | Draw uniformly from the first p keys, 1 ≤ p ≤ U. |
| Cyclic working set | Repeat K0 through K(p−1), 1 ≤ p ≤ U. |
| Skewed popularity | Use floor(U × random^p), integer exponent 1–16. Larger values favor lower indices. |
| Burst traffic | Draw one random key per block of p requests, 1–5,000. Adjacent blocks may repeat. |
| Sudden popularity shift | At least two requests. First floor(count/2) draws use the first p keys, remainder use the last p. The two sets must be disjoint. Each half is a measured phase. |
| Hot set + scans | Repeat 2p draws from the first p keys followed by a scan from Kp through K(U−1), 1 ≤ p < U. |
| Manual trace | Space or comma separated string keys. Literal keys can overlap generated names. Count follows input length. |

## Reading the diagnostics

- The first checked policy in display order is the baseline. Hit-rate differences use percentage points. Cost differences are selected policy minus baseline. Differences use unrounded values.
- Simulated cost = hits × hit cost + misses × miss cost + evictions × eviction cost. Defaults are 1, 10 and 0. Each weight must be finite and between 0 and 10¹². Miss cost includes fetching and filling. These are user assumptions. CacheLab does not measure latency or benchmark throughput.
- Each request has a one-based index, phase, key, outcome, inserted entry when applicable, metadata, possible victim and reason, previous eviction link, rolling hit rate and cumulative metrics. Hits update access metadata. Read traces issue PUT only on misses.
- A hit/miss difference means at least two policies disagree. Eviction differences include a victim versus no victim. Next buttons wrap. A miss links only to that policy’s most recent eviction of the same key since its last residency. This documents a sequence of events without claiming that changing just that decision would guarantee a later hit.
- Rolling rate covers the last W requests in the current phase, using the available prefix until W. Early misses count the first min(W, phase length) requests after a transition. Recovery is the first one-based offset where a **full** in-phase window meets or exceeds that policy’s previous whole-phase hit rate. The first phase has no target. Unreached includes phases shorter than W. Reaching the target once does not imply sustained recovery.

## Architecture

```mermaid
flowchart TD
  UI[index.html + style.css] --> A[app.js interactive and analyzer]
  A --> D[src/demo.js]
  A --> L[src/lru.js]
  UI --> B[src/lab.js experiment controls and charts]
  B --> W[src/workloads.js]
  W -->|one ordered trace| R[src/replay.js]
  R -->|one run per policy| S[src/simulation.js]
  A --> S
  S --> L
  S --> F[src/lfu.js]
  S --> Q[src/fifo.js]
  L --> P[src/policy.js]
  F --> P
  Q --> P
  S -->|optional request callback| R
  R -->|events and metrics| B
```

Policies share positive safe integer capacity validation, counters, size, get, put and detached snapshot records for string entries. Only GET counts toward hit rate. LRU uses a Map and doubly linked list. LFU starts at one, counts hits and updates, breaks ties by oldest access and forgets evicted counts. FIFO uses Map insertion order. Reads and updates do not change its order. FIFO snapshots are oldest first. LRU and LFU snapshots are most recently used first.

The shared runner creates a fresh cache per run. Its optional callback keeps timeline work out of the original analyzer. For example, `simulate(LRUCache, ['A', 'A'], 2, { fillOnMiss: false })` returns two misses. Experiment replay tracks insertion time, last use and resident frequency separately for explanations. Each policy retains O(N + C) data for N requests and capacity C, without copying C entries on every step. LRU operations average O(1). LFU scans up to C entries per eviction. FIFO takes the first Map key without sorting. Long traces and many phases still run synchronously in the browser.

## Tests

From the repository root, use Node.js 24 for engine tests. The separate browser suite requires Python, Playwright and Chrome or Chromium on PATH. Use a virtual environment for the browser test dependency.

```sh
node --test
python3 -m venv /tmp/cachelab-tests
/tmp/cachelab-tests/bin/python -m pip install playwright==1.51.0
/tmp/cachelab-tests/bin/python tests/browser.py
```

Append `--capture` to refresh the two Chromium screenshots. GitHub Actions runs both jobs on pushes and pull requests. Tests include the original 19,680 reference comparisons and 24,000 structural checks, FIFO queue comparisons, seeded phases, policy isolation, replay links, metric reconciliation, input limits and browser controls.

## Future work

A wider UI redesign, experiment export, automatic phase inference and automated failure classification remain future work. LFU has no aging. Network, distributed caches and multi-level caches are outside the model.

Developed by **Sudrita Deb** as part of [BuildWithD](https://github.com/buildwithd). Originated as an algorithms course project. [LinkedIn](https://www.linkedin.com/in/sudrita-deb/)
