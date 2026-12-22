export const LIMIT = 5000;
export const patterns = {
  scan: ['Sequential scan', 'Start key (0-based)', 0],
  hot: ['Recurring hot set', 'Hot keys', 2],
  cycle: ['Cyclic working set', 'Cycle size', 4],
  skew: ['Skewed popularity', 'Skew exponent', 2],
  burst: ['Burst traffic', 'Burst length', 5],
  shift: ['Sudden popularity shift', 'Keys per set', 2],
  interrupted: ['Hot set + scans', 'Hot keys', 2],
  manual: ['Manual trace']
};

export function integer(value, name, min = 1, max = LIMIT) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(name + ' must be an integer from ' + min + ' to ' + max);
  }
}

// Mulberry32, with state local to one composition.
function randomSource(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function compose({ seed = 2024, universe = 12, phases }) {
  integer(seed, 'Seed', 0, 0xffffffff);
  integer(universe, 'Universe');
  if (!Array.isArray(phases) || !phases.length) throw new Error('Add a phase');
  const random = randomSource(seed);
  const trace = [];
  function append(key, pattern) {
    if (trace.length >= LIMIT) throw new Error('Maximum 5,000 requests across all phases');
    trace.push({ key, phase: segment, pattern });
  }
  let segment = 0;
  for (const { pattern, count, parameter, text } of phases) {
    segment++;
    if (!Object.hasOwn(patterns, pattern)) throw new Error('Unknown pattern');
    if (pattern === 'manual') {
      if (typeof text !== 'string' || !text.trim()) throw new Error('Enter request keys');
      for (const key of text.split(/[\s,]+/, LIMIT + 3).filter(Boolean)) append(key, pattern);
      if (trace.at(-1)?.phase !== segment) throw new Error('Enter request keys');
      continue;
    }
    integer(count, 'Requests', pattern === 'shift' ? 2 : 1);
    const [, label, fallback] = patterns[pattern];
    if (universe < 2 && (pattern === "shift" || pattern === "interrupted")) {
      throw new Error("Use at least two keys for this pattern");
    }
    const p = parameter ?? fallback;
    const maxima = { scan: universe - 1, shift: Math.floor(universe / 2),
      interrupted: universe - 1, skew: 16, burst: LIMIT };
    integer(p, label, pattern === 'scan' ? 0 : 1, maxima[pattern] ?? universe);
    let burstKey;
    for (let i = 0; i < count; i++) {
      let k;
      switch (pattern) {
        case 'scan': k = (p + i) % universe; break;
        case 'cycle': k = i % p; break;
        case 'hot': k = Math.floor(random() * p); break;
        case 'skew': k = Math.floor(random() ** p * universe); break;
        case 'burst':
          if (i % p === 0) burstKey = Math.floor(random() * universe);
          k = burstKey;
          break;
        case 'shift':
          if (i === Math.floor(count / 2)) segment++;
          k = Math.floor(random() * p) + (i >= Math.floor(count / 2) ? universe - p : 0);
          break;
        case 'interrupted': {
          const offset = i % (universe + p);
          k = offset < 2 * p ? Math.floor(random() * p) : offset - p;
          break;
        }
      }
      append('K' + k, pattern);
    }
  }
  return trace;
}
