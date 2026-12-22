import test from 'node:test';
import assert from 'node:assert/strict';
import { csv, execute, importJSON, presets } from '../src/experiment.js';
import { consequences, insights, recoveryText } from '../src/insights.js';

const tiny = presets['A A B C A'];

test('each curated experiment survives a configuration round trip', () => {
  for (const config of Object.values(presets)) {
    assert.deepEqual(importJSON(JSON.stringify({ version: 1, config })), execute(config));
  }
});

test('results import recomputes everything and strips unknown fields', () => {
  const saved = execute(tiny);
  saved.result.runs[0].total.hits = 999;
  saved.trace = [];
  saved.config.untrusted = true;
  assert.deepEqual(importJSON(JSON.stringify(saved)), execute(tiny));
});

test('invalid files, settings and manual traces fail before replacing the active run', () => {
  for (const value of ['bad JSON', '{}', 'null', '{"version":2}', '[]']) {
    assert.throws(() => importJSON(value));
  }
  for (const field of [{ selected: ['bad'] }, { capacity: -1 }, { window: null },
    { phases: [{pattern:'manual', text:', '}] }, { phases: [{pattern:'constructor'}] },
    { costs: { hit: -1, miss: 1, eviction: 0 } }, { seed: '42' }]) {
    assert.throws(() => importJSON(JSON.stringify({ ...tiny, ...field })));
  }
});

test('metric changes, ties and single policies are evaluated from raw totals', () => {
  const { result } = execute({ ...tiny, costs: { hit: 10, miss: 1, eviction: 0 } });
  assert.deepEqual(insights(result, 'rate').winners, ['LFU']);
  assert.deepEqual(insights(result, 'cost').winners, ['LRU','FIFO']);
  for (const metric of ['misses','evictions']) assert.deepEqual(insights(result, metric).winners, ['LFU']);
  const solo = execute({ ...tiny, selected: ['FIFO'] });
  assert.deepEqual(insights(solo.result, 'rate'), { winners: ['FIFO'], best: 20, evidence: [] });
});

test('each insight links to the recorded decision or miss', () => {
  const { result } = execute(tiny);
  const { evidence } = insights(result, 'rate');
  assert.deepEqual(evidence.map(e => e.index), [4, 5]);
  assert.match(evidence[1].text, /LRU missed A after evicting it at #4/);
  const run = result.runs[0];
  const miss = run.events[evidence[1].index-1];
  assert.equal(run.events[miss.priorEviction-1].eviction.key, miss.key);
  const noDiff = execute({ ...tiny, capacity: 3 });
  assert.deepEqual(insights(noDiff.result, 'rate').evidence, []);
});

test('phase transitions distinguish initial, recovered and unreached', () => {
  const { runs } = execute(presets['Popularity shift']).result;
  assert.equal(recoveryText(runs[0].phases[0]), 'Initial phase');
  assert.equal(recoveryText(runs[0].phases[2]), '7 requests');
  assert.equal(recoveryText(runs[1].phases[2]), 'Unreached');
});

test('CSV exports one row per policy with raw simulated units and signed differences', () => {
  const rows = csv(execute(tiny)).trim().split('\r\n');
  assert.equal(rows.length, 4);
  assert.match(rows[0], /estimated_cost_units/);
  assert.equal(rows[2], 'LFU,2,3,1,40,32,20,-9');
});

test('eviction links point forward only to the next recorded miss of that victim', () => {
  const { runs } = execute(tiny).result;
  assert.deepEqual([...consequences(runs[0])], [[4, 5]]);
  assert.equal(consequences(runs[1]).size, 0);
  const repeated = execute({ ...tiny, capacity: 1, phases: [{ pattern: 'manual', text: 'A B A B A' }] });
  assert.deepEqual([...consequences(repeated.result.runs[0])], [[2,3], [3,4], [4,5]]);
});
