import { LRUCache } from './lru.js';
import { LFUCache } from './lfu.js';
import { FIFOCache } from './fifo.js';
import { simulate, rateOf } from './simulation.js';
import { integer } from './workloads.js';

const policies = { LRU: LRUCache, LFU: LFUCache, FIFO: FIFOCache };
const reasons = {
  LRU: 'Least recently used',
  LFU: 'Lowest resident frequency, oldest access breaks ties',
  FIFO: 'Earliest insertion'
};

function counters() {
  return { hits: 0, misses: 0, evictions: 0, rate: 0, cost: 0 };
}

function count(stats, hit, victim, costs) {
  stats[hit ? 'hits' : 'misses']++;
  if (victim) stats.evictions++;
  stats.rate = rateOf(stats.hits, stats.misses);
  stats.cost = stats.hits * costs.hit + stats.misses * costs.miss + stats.evictions * costs.eviction;
}

function run(name, trace, keys, capacity, window, costs) {
  const events = [], phases = [];
  const total = counters();
  // Track only resident metadata and the latest outstanding eviction per key.
  const resident = new Map(), removed = new Map();
  let rollingHits = 0;
  simulate(policies[name], keys, capacity, { onRequest(key, hit, write) {
    const i = events.length, index = i + 1;
    const { phase, pattern } = trace[i];
    if (phases.at(-1)?.phase !== phase) {
      phases.push({ phase, pattern, start: index, ...counters(), transitionMisses: 0,
        target: phases.at(-1)?.rate ?? null, recovery: null });
      rollingHits = 0;
    }
    const current = phases.at(-1);
    const offset = index - current.start + 1;
    const victim = write?.evicted;
    const eviction = victim ? { ...resident.get(victim.key), key: victim.key, reason: reasons[name] } : null;
    if (victim) {
      resident.delete(victim.key);
      removed.set(victim.key, index);
    }
    const priorEviction = removed.get(key) ?? null;
    removed.delete(key);
    const prev = resident.get(key);
    const metadata = { insertedAt: prev?.insertedAt ?? index, lastUsed: index,
      frequency: (prev?.frequency ?? 0) + 1 };
    resident.set(key, metadata);

    count(total, hit, victim, costs);
    count(current, hit, victim, costs);
    rollingHits += Number(hit);
    if (offset > window) rollingHits -= Number(events[i - window].hit);
    const rollingRate = 100 * rollingHits / Math.min(window, offset);
    if (current.target !== null) {
      if (!hit && offset <= window) current.transitionMisses++;
      if (offset >= window && current.recovery === null && rollingRate >= current.target) {
        current.recovery = offset;
      }
    }
    events.push({ index, key, phase, hit, action: write?.type ?? 'hit', metadata,
      entry: write ? { key, val: key } : null,
      eviction, priorEviction, rollingRate, cumulative: { ...total } });
  } });
  return { name, total, phases, events };
}

export function replay(trace, { capacity = 2, selected = Object.keys(policies), window = 10,
  costs = { hit: 1, miss: 10, eviction: 0 } } = {}) {
  integer(capacity, 'Capacity');
  integer(window, 'Rolling window');
  if (!Array.isArray(trace)) throw new Error('Expected a trace');
  integer(trace.length, 'Trace length');
  if (!Array.isArray(selected) || !selected.length || new Set(selected).size !== selected.length ||
      selected.some(name => !Object.hasOwn(policies, name))) throw new Error('Select valid, distinct policies');
  for (const type of ['hit', 'miss', 'eviction']) {
    if (!Number.isFinite(costs[type]) || costs[type] < 0 || costs[type] > 1e12) {
      throw new Error('Costs must be between 0 and 10¹²');
    }
  }
  let previous = 0;
  const keys = trace.map(({ key, phase }) => {
    if (typeof key !== 'string' || !key.trim() || !Number.isInteger(phase) ||
        phase < 1 || phase < previous || phase > previous + 1) throw new Error('Invalid key or phase');
    previous = phase;
    return key;
  });
  const runs = selected.map(name => run(name, trace, keys, capacity, window, costs));
  const divergences = [], decisions = [];
  for (let i = 0; i < keys.length; i++) {
    const first = runs[0].events[i];
    if (runs.some(r => r.events[i].hit !== first.hit)) divergences.push(i + 1);
    if (runs.some(r => r.events[i].eviction?.key !== first.eviction?.key)) decisions.push(i + 1);
  }
  for (const r of runs) {
    r.deltaPoints = r.total.rate - runs[0].total.rate;
    r.deltaCost = r.total.cost - runs[0].total.cost;
  }
  return { runs, divergences, decisions };
}
