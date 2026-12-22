import { compose, patterns } from './workloads.js';
import { replay } from './replay.js';

const $ = id => document.getElementById(id);
const number = id => $(id).valueAsNumber;
const pct = value => value.toFixed(1) + '%';
const units = value => Number(value.toPrecision(10));
function element(tag, text) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  return e;
}
function invalidate() {
  $('results').hidden = true;
  $('labStatus').textContent = '';
}

function addPhase(pattern = 'scan', count = 20) {
  invalidate();
  const row = element('div');
  row.className = 'field-row';
  row.innerHTML = `<label>Pattern <select></select></label>
    <label>Requests <input type="number" required></label>
    <label><span></span> <input type="number" required></label>
    <label>Keys separated by spaces or commas<textarea rows="2"></textarea></label>
    <button type="button" class="btn ghost">Remove</button>`;
  const select = row.querySelector('select');
  for (const [key, [name]] of Object.entries(patterns)) select.add(new Option(name, key));
  select.value = pattern;
  const [length, param] = row.querySelectorAll('input');
  const text = row.querySelector('textarea');
  length.value = count;
  select.onchange = () => {
    const manual = select.value === 'manual';
    for (const input of [length, param]) input.disabled = input.parentElement.hidden = manual;
    text.disabled = text.parentElement.hidden = !manual;
    const [, label, fallback] = patterns[select.value];
    row.querySelector('span').textContent = label ?? '';
    param.value = fallback ?? '';
    invalidate();
  };
  select.onchange();
  row.querySelector('button').onclick = () => { row.remove(); invalidate(); };
  row.config = () => ({ pattern: select.value, count: length.valueAsNumber,
    parameter: param.valueAsNumber, text: text.value });
  $('phases').append(row);
  return text;
}

function tableRow(id, values) {
  const tr = element('tr');
  for (const v of values) tr.append(element('td', v));
  $(id).append(tr);
  return tr;
}

function timeline({ runs, divergences, decisions }) {
  const slider = $('position');
  slider.max = runs[0].events.length;
  function show(index) {
    slider.value = index;
    const first = runs[0].events[index - 1];
    $('request').textContent = `#${index} of ${slider.max} · Phase ${first.phase} · Key ${first.key}`;
    $('events').replaceChildren();
    for (const run of runs) {
      const e = run.events[index - 1], v = e.eviction;
      const card = element('article');
      if (!e.hit) card.className = 'miss';
      card.append(element('strong', run.name + (e.hit ? ' · Hit' : ' · Miss → insert')));
      if (v) {
        const evidence = run.name === 'FIFO' ? 'inserted #' + v.insertedAt :
          (run.name === 'LFU' ? 'count ' + v.frequency + ', ' : '') + 'last used #' + v.lastUsed;
        card.append(element('p', `Evicted ${v.key}. ${v.reason} (${evidence}).`));
      }
      if (e.priorEviction) {
        const link = element('button', `${e.key} was evicted at #${e.priorEviction}`);
        link.className = 'btn ghost';
        link.onclick = () => show(e.priorEviction);
        card.append(link);
      }
      const m = e.cumulative;
      card.append(element('p', `Rolling ${pct(e.rollingRate)} · Overall ${pct(m.rate)}`),
        element('small', [quantity(m.hits, 'hit'), m.misses + (m.misses === 1 ? ' miss' : ' misses'),
          quantity(m.evictions, 'eviction')].join(' · ')));
      $('events').append(card);
    }
  }
  slider.oninput = () => show(number('position'));
  for (const [id, indices] of [['nextDecision', decisions], ['nextDiff', divergences]]) {
    $(id).disabled = !indices.length;
    $(id).onclick = () => show(indices.find(i => i > number('position')) ?? indices[0]);
  }
  show(divergences[0] ?? decisions[0] ?? 1);
}

function quantity(n, noun) {
  return n + ' ' + noun + (n === 1 ? '' : 's');
}

function experiment() {
  invalidate();
  try {
    const trace = compose({ seed: number('seed'), universe: number('universe'),
      phases: Array.from($('phases').children, row => row.config()) });
    const window = number('windowSize');
    const result = replay(trace, { capacity: number('capacity'), window,
      selected: new FormData($('settings')).getAll('policy'),
      costs: { hit: number('hit'), miss: number('miss'), eviction: number('eviction') } });
    const { runs, divergences, decisions } = result;
    $('trace').textContent = trace.map(t => t.key).join(' ');
    $('labStatus').className = '';
    $('labStatus').textContent = [
      quantity(trace.length, 'request'), quantity(runs[0].phases.length, 'phase'),
      quantity(divergences.length, 'hit/miss difference'), quantity(decisions.length, 'eviction difference')
    ].join(' · ');
    $('baseline').textContent = `Changes relative to ${runs[0].name}. Costs use simulated units. No execution times are measured.`;
    $('definition').textContent = `Early misses cover the first ${window} requests after each transition. Recovery counts requests until a full ${window}-request window matches or exceeds the previous phase’s hit rate. Rolling rates restart each phase.`;
    $('overall').replaceChildren();
    $('phaseStats').replaceChildren();
    for (const r of runs) {
      const m = r.total;
      tableRow('overall', [r.name, m.hits, m.misses, m.evictions, pct(m.rate),
        r.deltaPoints.toFixed(1), units(m.cost), units(r.deltaCost)]);
    }
    for (let i = 0; i < runs[0].phases.length; i++) {
      for (const r of runs) {
        const p = r.phases[i];
        const row = tableRow('phaseStats', [p.phase + ' · ' + patterns[p.pattern][0], r.name,
          pct(p.rate), p.hits, p.misses, p.evictions, i ? p.transitionMisses : '—',
          i ? p.recovery ?? 'Unreached' : '—', units(p.cost)]);
        const meter = element('meter');
        meter.max = 100;
        meter.value = p.rate;
        meter.setAttribute('aria-label', r.name + ' phase ' + p.phase + ' hit rate');
        row.cells[2].append(meter);
      }
    }
    timeline(result);
    $('results').hidden = false;
  } catch (error) {
    $('labStatus').className = 'error';
    $('labStatus').textContent = error.message;
  }
}

$('settings').oninput = invalidate;
$('settings').onsubmit = event => { event.preventDefault(); experiment(); };
$('addPhase').onclick = () => addPhase();
$('example').onclick = () => {
  $('settings').reset();
  $('phases').replaceChildren();
  addPhase('manual').value = 'A A B C A';
  experiment();
};
addPhase('hot', 30);
addPhase('shift', 60);
experiment();
