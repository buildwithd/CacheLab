// Both policies provide size, get(key), put(key, val), and snapshot().
// GET returns {hit, value?}. PUT returns {type, evicted: {key, val} | null}.
export class CachePolicy {
  #capacity;

  constructor(capacity) {
    if (!Number.isSafeInteger(capacity) || capacity < 1) {
      throw new RangeError('Capacity must be a positive safe integer.');
    }
    this.#capacity = capacity;
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
  }

  get capacity() { return this.#capacity; }
}
