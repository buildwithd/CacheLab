import { CachePolicy } from './policy.js';

export class FIFOCache extends CachePolicy {
  // Map preserves insertion order even when an existing value changes.
  #entries = new Map();
  get size() { return this.#entries.size; }

  get(key) {
    if (!this.#entries.has(key)) {
      this.misses++;
      return { hit: false };
    }
    this.hits++;
    return { hit: true, value: this.#entries.get(key) };
  }

  put(key, val) {
    const update = this.#entries.has(key);
    let evicted = null;
    if (!update && this.size === this.capacity) {
      const oldest = this.#entries.keys().next().value;
      evicted = { key: oldest, val: this.#entries.get(oldest) };
      this.#entries.delete(oldest);
      this.evictions++;
    }
    this.#entries.set(key, val);
    return { type: update ? 'update' : 'insert', evicted };
  }

  snapshot() {
    return Array.from(this.#entries, ([key, val]) => ({ key, val }));
  }
}
