import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIFOCache } from '../src/fifo.js';
import { replay } from '../src/replay.js';
import { compose, patterns } from '../src/workloads.js';

const manual = (...parts) => compose({ phases: parts.map(text => ({ pattern: 'manual', text })) });
const example = manual('A A B C A');

test('FIFO reads and updates preserve insertion order', () => {
  assert.throws(() => new FIFOCache(0), RangeError);
  const cache = new FIFOCache(2);
  cache.put('A', 1);
  cache.put('B', 2);
  cache.get('A');
  cache.put('A', 3);
  cache.snapshot()[0].val = 9;
  assert.deepEqual(cache.put('C', 4).evicted, { key: 'A', val: 3 });
  assert.equal(cache.evictions, 1);
  assert.equal(cache.get('A').hit, false);
});

test('FIFO matches an array queue on every ternary trace of length seven', () => {
  for (let i = 0; i < 3 ** 7; i++) {
    for (let c = 1; c <= 3; c++) {
      const queue = [], cache = new FIFOCache(c);
      for (const key of i.toString(3).padStart(7, '0')) {
        assert.equal(cache.get(key).hit, queue.includes(key));
        if (!queue.includes(key)) {
          const victim = queue.length === c ? queue.shift() : undefined;
          assert.equal(cache.put(key, key).evicted?.key, victim);
          queue.push(key);
        }
        assert.deepEqual(cache.snapshot().map(e => e.key), queue);
      }
    }
  }
});

test('all generated patterns are deterministic and bounded', () => {
  const phases = Object.keys(patterns).filter(p => p !== 'manual').map(pattern => ({ pattern, count: 20 }));
  const config = { seed: 2024, universe: 12, phases };
  const trace = compose(config);
  assert.deepEqual(trace, compose(config));
  assert.notDeepEqual(trace, compose({ ...config, seed: 13 }));
  assert.equal(trace.length, 140);
  assert.ok(trace.every(t => /^K([0-9]|1[01])$/.test(t.key)));
  assert.deepEqual(trace.slice(20, 28).map(t => t.key), ['K1','K1','K1','K1','K1','K1','K0','K0']);
  assert.equal(trace[12].key, 'K0');
  assert.equal(trace[44].key, 'K0');
  assert.equal(new Set(trace.slice(80, 85).map(t => t.key)).size, 1);
  assert.deepEqual(trace.slice(124, 134).map(t => t.key), Array.from({ length: 10 }, (_, i) => 'K' + (i + 2)));
});

test('odd-length shift splits into disjoint hot sets and labels the next phase', () => {
  const trace = compose({ universe: 4, phases: [
    { pattern: 'shift', count: 5, parameter: 1 }, { pattern: 'scan', count: 1, parameter: 2 }
  ] });
  assert.deepEqual(trace.map(t => t.key), ['K0','K0','K3','K3','K3','K2']);
  assert.deepEqual(trace.map(t => t.phase), [1,1,2,2,2,3]);
});

test('A A B C A separates decision at #4 from outcome at #5', () => {
  const { runs, divergences, decisions } = replay(example);
  assert.deepEqual(divergences, [5]);
  assert.deepEqual(decisions, [4, 5]);
  assert.deepEqual(runs.map(r => r.total.rate), [20, 40, 20]);
  assert.deepEqual(runs.map(r => r.events[3].eviction.key), ['A','B','A']);
  assert.deepEqual(runs.map(r => r.events[4].priorEviction), [4,null,4]);
  assert.deepEqual(runs.map(r => r.deltaPoints), [0,20,0]);
  assert.equal(runs[1].events[3].eviction.frequency, 1);
  assert.equal(runs[0].events[3].eviction.lastUsed, 2);
  assert.equal(runs[2].events[3].eviction.insertedAt, 1);
  assert.equal(runs[0].events[4].action, 'insert');
  assert.deepEqual(runs[0].events[4].entry, { key: "A", val: "A" });
  assert.equal(runs[0].events[0].cumulative.misses, 1);
});

test('policy outputs are independent of order and other runs', () => {
  const { runs } = replay(example);
  const reversed = replay(example, { selected: ['FIFO', 'LFU', 'LRU'] }).runs;
  for (const r of runs) {
    assert.deepEqual(r.events, reversed.find(other => other.name === r.name).events);
    assert.deepEqual(r.events, replay(example, { selected: [r.name] }).runs[0].events);
  }
  runs[0].events[0].metadata.frequency = 100;
  assert.equal(runs[1].events[0].metadata.frequency, 1);
});

test('transition keeps cache, resets rolling window and measures recovery', () => {
  const result = replay(manual('A A A A', 'A B B B', 'A'), { window: 2, capacity: 1,
    costs: { hit: 2, miss: 5, eviction: 3 } });
  for (const { phases, total, events } of result.runs) {
    assert.equal(events[4].hit, true);
    assert.deepEqual(events.slice(4, 8).map(e => e.rollingRate), [100,50,50,100]);
    assert.equal(phases[1].transitionMisses, 1);
    assert.equal(phases[1].recovery, 4);
    assert.equal(phases[2].recovery, null);
    assert.equal(events[8].priorEviction, 6);
    assert.equal(total.cost, 33);
    for (const field of ['hits', 'misses', 'evictions', 'cost']) {
      assert.equal(phases.reduce((sum, p) => sum + p[field], 0), total[field]);
    }
    assert.deepEqual(events.at(-1).cumulative, total);
    for (const p of phases) assert.equal(p.rate, 100 * p.hits / (p.hits + p.misses));
  }
});

test('reject malformed configurations, phases and costs', () => {
  for (const phase of [{ pattern: 'bad' }, { pattern: 'manual', text: ', ,' },
    { pattern: 'hot', count: 1, parameter: 13 }, { pattern: 'burst', count: 0 },
    { pattern: 'shift', count: 1 }, { pattern: 'scan', count: 1, parameter: -1 }]) {
    assert.throws(() => compose({ phases: [phase] }));
  }
  for (const extra of [{ seed: -1 }, { universe: 0 }, { seed: 2 ** 32 }, { phases: [] }]) {
    assert.throws(() => compose({ phases: [{ pattern: 'scan', count: 1 }], ...extra }));
  }
  for (const options of [{ capacity: 0 }, { selected: [] }, { selected: ['LRU','LRU'] },
    { selected: ['bad'] }, { window: 1.5 }, { costs: { hit: -1, miss: 2, eviction: 1 } }]) {
    assert.throws(() => replay(example, options));
  }
  assert.throws(() => replay([{ key: 'A', phase: 2 }]));
  assert.throws(() => replay([]));
});

test('5,000 requests are accepted, overflow is rejected across phases', () => {
  const trace = compose({ universe: 5000, phases: [{ pattern: 'scan', count: 5000 }] });
  for (const run of replay(trace).runs) {
    assert.equal(run.events.length, 5000);
    assert.equal(run.total.evictions, 4998);
  }
  assert.equal(manual(' A '.repeat(5000)).length, 5000);
  assert.throws(() => manual('A '.repeat(5000), 'B'));
  assert.throws(() => replay([...trace, trace[0]]));
});
