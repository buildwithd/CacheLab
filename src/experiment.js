import { compose, patterns } from './workloads.js';
import { replay } from './replay.js';

const defaults = {
  seed: 2024, universe: 32, capacity: 6, window: 16,
  selected: ['LRU', 'LFU', 'FIFO'], costs: { hit: 1, miss: 10, eviction: 0 }
};
const phase = (pattern, count, parameter) => ({ pattern, count, parameter });
export const presets = {
  'Mixed workload': { ...defaults, phases: [
    phase('hot', 80, 8), phase('skew', 80, 3), phase('burst', 80, 4), phase('interrupted', 80, 5)
  ] },
  'Popularity shift': { ...defaults, universe: 12, capacity: 2, window: 5,
    phases: [phase('hot', 30, 2), phase('shift', 60, 2)] },
  'Scan pollution': { ...defaults, phases: [phase('hot', 60, 5), phase('scan', 32, 0), phase('hot', 60, 5)] },
  'Capacity pressure': { ...defaults, phases: [phase('cycle', 60, 6), phase('cycle', 60, 7)] },
  'A A B C A': { ...defaults, capacity: 2, window: 5, phases: [{ pattern: 'manual', text: 'A A B C A' }] }
};

// Only accept configuration fields. Never trust stored decisions or metrics.
export function execute(input) {
  const { seed, universe, capacity, window, selected, costs, phases } = input ?? {};
  if (![seed, universe, capacity, window].every(Number.isInteger) || !Array.isArray(selected)
    || selected.some(name => typeof name !== 'string') || !costs || !Array.isArray(phases)) {
    throw new Error('Provide integer seed, universe, capacity and window, plus policies, costs and phases.');
  }
  const config = { seed, universe, capacity, window, selected: [...selected],
    costs: { hit: costs.hit, miss: costs.miss, eviction: costs.eviction },
    phases: phases.map(row => {
      if (typeof row?.pattern !== 'string' || !Object.hasOwn(patterns, row.pattern)) {
        throw new Error('Choose a supported workload pattern.');
      }
      const { pattern, text, count, parameter } = row;
      if (pattern === 'manual') return { pattern, text };
      return { pattern, count, parameter: parameter ?? patterns[pattern][2] };
    }) };
  const trace = compose(config);
  return { version: 1, config, trace, result: replay(trace, config) };
}

export function importJSON(text) {
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error('Invalid JSON. Choose a CacheLab configuration or results file.'); }
  if (data?.version !== undefined && data.version !== 1) throw new Error('Unsupported experiment version.');
  return execute(data?.config ?? data);
}

export function csv({ result }) {
  const lines = ['policy,hits,misses,evictions,hit_rate_percent,estimated_cost_units,delta_points,delta_cost'];
  for (const { name, total: m, deltaPoints, deltaCost } of result.runs) {
    lines.push([name, m.hits, m.misses, m.evictions, m.rate, m.cost, deltaPoints, deltaCost].join(','));
  }
  return lines.join('\r\n') + '\r\n';
}
