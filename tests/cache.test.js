import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LRUCache } from '../src/lru.js';
import { LFUCache } from '../src/lfu.js';
import { simulate, rateOf } from '../src/simulation.js';
import { DEMO } from '../src/demo.js';

for (const Policy of [LRUCache, LFUCache]) {
  test(Policy.name + ' validates capacity', () => {
    for (const c of [0, -1, 1.5, NaN, Infinity, '2', undefined, 2 ** 53]) {
      assert.throws(() => new Policy(c), RangeError);
    }
  });

  test(Policy.name + ' updates, detached snapshots and capacity one', () => {
    const cache = new Policy(1);
    cache.put('__proto__', 'first');
    const snapshot = cache.snapshot();
    assert.equal(cache.put('__proto__', 'second').type, 'update');
    assert.equal(snapshot[0].val, 'first');
    const current = cache.snapshot();
    current[0].val = 'changed';
    current[0].key = 'changed';
    assert.equal(cache.get('__proto__').value, 'second');
    assert.deepEqual(cache.put('constructor', 'v').evicted, { key: '__proto__', val: 'second' });
    assert.equal(cache.evictions, 1);
  });

  test(Policy.name + ' fill behavior and independent runs', () => {
    assert.equal(simulate(Policy, ['A','A'], 1).hits, 1);
    assert.equal(simulate(Policy, ['A','A'], 1, { fillOnMiss: false }).misses, 2);
    assert.equal(simulate(Policy, [], 1).rate, 0);
  });
}

test('original demonstration', () => {
  const cache = new LRUCache(3);
  for (const command of DEMO) {
    const [op, key, val] = command.split(' ');
    if (op === 'GET') cache.get(key);
    else cache.put(key, val);
  }
  const { hits, misses, evictions } = cache;
  assert.deepEqual([hits, misses, evictions, rateOf(hits, misses)], [3, 2, 2, 60]);
  assert.deepEqual(cache.snapshot().map(x => x.key), ['C', 'E', 'D']);
});

test('LFU uses recency for equal counts and forgets evicted frequencies', () => {
  const cache = new LFUCache(2);
  cache.put('A', 'a');
  cache.put('B', 'b');
  cache.get('B');
  cache.get('A');
  assert.equal(cache.put('C', 'c').evicted.key, 'B');
  assert.equal(cache.put('B', 'b').evicted.key, 'C');
  assert.equal(cache.snapshot()[0].frequency, 1);
});

// Independent model uses a simple array ordered oldest first.
function reference(keys, capacity, lfu) {
  const entries = [];
  let hits = 0, evictions = 0;
  for (const key of keys) {
    const index = entries.findIndex(x => x.key === key);
    if (index >= 0) {
      hits++;
      const [entry] = entries.splice(index, 1);
      entries.push({ key, count: entry.count + 1 });
    } else {
      if (entries.length === capacity) {
        const min = Math.min(...entries.map(x => x.count));
        entries.splice(lfu ? entries.findIndex(x => x.count === min) : 0, 1);
        evictions++;
      }
      entries.push({ key, count: 1 });
    }
  }
  return { hits, misses: keys.length - hits, evictions, rate: keys.length ? 100 * hits / keys.length : 0 };
}

test('19,680 exhaustive reference comparisons', () => {
  let runs = 0;
  for (let n = 0; n <= 7; n++) {
    for (let i = 0; i < 3 ** n; i++) {
      const keys = Array.from({ length: n }, (_, j) => 'ABC'[Math.floor(i / 3 ** j) % 3]);
      for (let c = 1; c <= 3; c++) {
        for (const Policy of [LRUCache, LFUCache]) {
          assert.deepEqual(simulate(Policy, keys, c), reference(keys, c, Policy === LFUCache),
            Policy.name + ' capacity ' + c + ' trace ' + keys.join(''));
          runs++;
        }
      }
    }
  }
  assert.equal(runs, 19680);
});

test('24,000 seeded LRU operations preserve links, values, order and victims', () => {
  for (let c = 1; c <= 12; c++) {
    const cache = new LRUCache(c);
    const expected = [];
    let seed = 11;
    for (let i = 0; i < 2000; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const key = String((seed >>> 8) % 17);
      const index = expected.findIndex(x => x.key === key);
      const entry = index < 0 ? undefined : expected.splice(index, 1)[0];
      if (seed % 3) {
        expected.unshift({ key, val: i });
        const victim = expected.length > c ? expected.pop() : null;
        assert.deepEqual(cache.put(key, i).evicted, victim);
      } else {
        assert.deepEqual(cache.get(key), entry ? { hit: true, value: entry.val } : { hit: false });
        if (entry) expected.unshift(entry);
      }
      cache.assertInvariants();
      assert.deepEqual(cache.snapshot(), expected);
    }
  }
});
