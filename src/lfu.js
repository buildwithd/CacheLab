import { CachePolicy } from './policy.js';

export class LFUCache extends CachePolicy {
  // Map iteration is oldest first. Reinserting a touched key preserves LRU ties.
  #entries = new Map();

  get size() { return this.#entries.size; }

  #touch(key, entry) {
    entry.frequency++;
    this.#entries.delete(key);
    this.#entries.set(key, entry);
  }

  get(key) {
    const entry = this.#entries.get(key);
    if (!entry) {
      this.misses++;
      return { hit: false };
    }
    this.hits++;
    this.#touch(key, entry);
    return { hit: true, value: entry.val };
  }

  put(key, val) {
    const entry = this.#entries.get(key);
    if (entry) {
      entry.val = val;
      this.#touch(key, entry);
      return { type: 'update', evicted: null };
    }
    let evicted = null;
    if (this.size === this.capacity) {
      let victim;
      for (const candidate of this.#entries.values()) {
        if (!victim || candidate.frequency < victim.frequency) victim = candidate;
      }
      this.#entries.delete(victim.key);
      this.evictions++;
      evicted = { key: victim.key, val: victim.val };
    }
    this.#entries.set(key, { key, val, frequency: 1 });
    return { type: 'insert', evicted };
  }

  snapshot() {
    return Array.from(this.#entries.values(), entry => ({ ...entry })).reverse();
  }
}
