import { CachePolicy } from './policy.js';

/* ================= LRU core: HashMap (Map) + Doubly Linked List =================
   Layout: head <-> [MRU] <-> ... <-> [LRU] <-> tail   (head/tail are sentinels)
   Map gives O(1) key -> node lookup; the list keeps recency order.            */
class Node {
  constructor(key, val) { this.key = key; this.val = val; this.prev = null; this.next = null; }
}
export class LRUCache extends CachePolicy {
  #map = new Map();
  #head = new Node();
  #tail = new Node();

  constructor(capacity) {
    super(capacity);
    this.#head.next = this.#tail; this.#tail.prev = this.#head;
  }
  get size() { return this.#map.size; }
  #unlink(n) { n.prev.next = n.next; n.next.prev = n.prev; }          // O(1) detach
  #addFront(n) {                                                      // O(1) insert after head (MRU)
    n.next = this.#head.next; n.prev = this.#head;
    this.#head.next.prev = n; this.#head.next = n;
  }
  get(key) {
    const n = this.#map.get(key);
    if (!n) { this.misses++; return { hit: false }; }
    this.hits++; this.#unlink(n); this.#addFront(n);                   // hit: becomes MRU
    return { hit: true, value: n.val };
  }
  put(key, val) {
    const n = this.#map.get(key);
    if (n) { n.val = val; this.#unlink(n); this.#addFront(n); return { type: 'update', evicted: null }; }
    let evicted = null;
    if (this.size >= this.capacity) {                                // full: evict LRU = node before tail
      const lru = this.#tail.prev;
      this.#unlink(lru); this.#map.delete(lru.key); this.evictions++;
      evicted = { key: lru.key, val: lru.val };
    }
    const nn = new Node(key, val); this.#map.set(key, nn); this.#addFront(nn);
    return { type: 'insert', evicted };
  }
  snapshot() {
    const out = [];
    for (let n = this.#head.next; n !== this.#tail; n = n.next) {
      out.push({ key: n.key, val: n.val });
    }
    return out;
  }

  // Diagnostic traversal kept off the GET/PUT path.
  assertInvariants() {
    let previous = this.#head;
    let count = 0;
    for (let n = previous.next; n !== this.#tail; n = n.next) {
      if (++count > this.capacity || n.prev !== previous || this.#map.get(n.key) !== n) {
        throw new Error('Invalid LRU links or map membership');
      }
      previous = n;
    }
    if (this.#tail.prev !== previous || count !== this.size || this.#head.prev || this.#tail.next) {
      throw new Error('Invalid LRU size or sentinel links');
    }
  }
}
