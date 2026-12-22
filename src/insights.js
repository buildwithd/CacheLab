export const pct = n => n.toFixed(1) + '%';
export const units = n => Number(n.toPrecision(10)).toLocaleString('en-US', { maximumSignificantDigits: 10 });

export function insights({ runs, decisions, divergences }, metric) {
  const values = runs.map(r => r.total[metric]);
  const best = metric === 'rate' ? Math.max(...values) : Math.min(...values);
  const winners = runs.filter(r => r.total[metric] === best).map(r => r.name);
  const first = Math.min(decisions[0] ?? Infinity, divergences[0] ?? Infinity);
  const evidence = [];
  if (Number.isFinite(first)) {
    const events = runs.map(r => r.events[first - 1]);
    const text = runs.map(({ name }, i) => {
      const e = events[i];
      return name + (e.hit ? ' hit' : e.eviction ? ' evicted ' + e.eviction.key : ' inserted ' + e.key);
    });
    evidence.push({ title: 'First divergence', index: first, text: 'On ' + events[0].key + ', ' + text.join(', ') + '.' });
  }
  // Only connect a miss to that same cache's outstanding eviction.
  for (const index of divergences) {
    const run = runs.find(r => r.events[index - 1].priorEviction);
    if (!run) continue;
    const { key, priorEviction } = run.events[index - 1];
    const hits = runs.filter(r => r.events[index - 1].hit).map(r => r.name);
    evidence.push({ title: 'Eviction impact', index, text:
      `${run.name} missed ${key} after evicting it at #${priorEviction}. ${hits.join(' and ')} retained it.` });
    break;
  }
  return { winners, best, evidence };
}

export function recoveryText(p) {
  if (p.target === null) return 'Initial phase';
  if (p.recovery === null) return 'Unreached';
  return p.recovery + (p.recovery === 1 ? ' request' : ' requests');
}

// Invert only recorded links. A victim may never be requested again.
export function consequences(run) {
  const next = new Map();
  for (const e of run.events) {
    if (e.priorEviction !== null) next.set(e.priorEviction, e.index);
  }
  return next;
}
