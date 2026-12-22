export const rateOf = (h, m) => (h + m ? 100 * h / (h + m) : 0);

// A fresh policy per run prevents earlier experiments from warming the cache.
export function simulate(Policy, keys, capacity, { fillOnMiss = true } = {}) {
  const cache = new Policy(capacity);
  for (const key of keys) {
    if (!cache.get(key).hit && fillOnMiss) cache.put(key, key);
  }
  const { hits, misses, evictions } = cache;
  return { hits, misses, evictions, rate: rateOf(hits, misses) };
}
