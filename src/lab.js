import { patterns } from './workloads.js';
import { execute, presets, importJSON, csv } from './experiment.js';
import { consequences, insights, recoveryText, pct, units } from './insights.js';
import { chart, colors } from './chart.js';

const $ = id => document.getElementById(id);
const number = id => $(id).valueAsNumber;
let active, current, title, links;
const plot = chart($('graph'), select, inspect);
const icons = {
  up: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  down: 'M12 3v13m-5-5 5 5 5-5M4 15v5h16v-5',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  tune: 'M3 6h4m4 0h10M3 18h10m4 0h4M7 3h4v6H7zM13 15h4v6h-4z',
  stack: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  play: 'M6 3l14 9-14 9z',
  pulse: 'M2 12h5l3-9 4 18 3-9h5'
};
for (const el of document.querySelectorAll('[data-icon]')) {
  el.insertAdjacentHTML('afterbegin', `<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">
    <path d="${icons[el.dataset.icon]}"/></svg>`);
}

function route() {
  const hash = location.hash.slice(1);
  const page = ['studio','visualizer','replay'].includes(hash) ? hash : 'overview';
  for (const id of ['studio','visualizer','overview','replay']) {
    $(id).hidden = id !== page;
    const link = document.querySelector('a[href="#' + id + '"]');
    if (id === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  $('heading').hidden = $('analysis').hidden = page === 'studio' || page === 'visualizer';
  $('exports').open = false;
  if (page === 'replay' && active) select(current);
  window.scrollTo(0, 0);
}
window.onhashchange = route;
for (const link of document.querySelectorAll('nav a')) {
  link.onclick = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (link.hash !== location.hash) history.pushState(null, '', link.hash);
    route();
  };
}

function invalidate() {
  $('labStatus').textContent = $('phases').children.length ? '' : 'Add a phase before running your experiment.';
}

function element(tag, text) {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  return e;
}
function addPhase(pattern = 'scan', count = 20) {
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
  };
  select.onchange();
  row.querySelector('button').onclick = () => { row.remove(); invalidate(); };
  row.config = () => ({ pattern: select.value, count: length.valueAsNumber,
    parameter: param.valueAsNumber, text: text.value });
  $('phases').append(row);
  invalidate();
  return { text, param };
}

function tableRow(id, values) {
  const tr = element('tr');
  for (const v of values) tr.append(element('td', v));
  $(id).append(tr);
  return tr;
}

function policy(name) {
  const label = element('span', name);
  label.className = 'policy';
  label.style.setProperty('--color', colors[name]);
  return label;
}

function jump(label, index) {
  const button = element('button', label);
  button.className = 'link';
  button.onclick = () => inspect(index);
  return button;
}

function explain() {
  const metric = $('metric').value;
  const { winners, best, evidence } = insights(active.result, metric);
  const label = $('metric').selectedOptions[0].text;
  const value = metric === 'rate' ? pct(best) : units(best);
  const lead = element('strong', value);
  lead.style.color = winners.length === 1 ? colors[winners[0]] : 'inherit';
  const rank = winners.length > 1 ? ' tie' : active.result.runs.length === 1 ? ' only' : ' leads';
  $('winner').replaceChildren(lead, element('span', winners.join(' / ') + rank + ' · ' + label.toLowerCase()));
  $('evidence').replaceChildren();
  const { runs } = active.result;
  const phase = runs[0].phases[1];
  if (phase) {
    const times = runs.map(r => r.name + ' ' + recoveryText(r.phases[1]).toLowerCase());
    evidence.push({ title: 'Phase 2 recovery', index: phase.start, text: times.join(' · ') });
  }
  if (!evidence.length) $('evidence').textContent = runs.length === 1 ?
    'Select another policy in Workload Studio to compare decisions.' : 'All selected policies agreed on hits and victims.';
  for (const item of evidence) {
    const row = element('div');
    row.append(element('strong', item.title), jump('#' + item.index + ' ↗', item.index), element('p', item.text));
    $('evidence').append(row);
  }
}

function bar(cell, value, max, color) {
  const track = element('span');
  track.className = 'bar';
  const fill = element('i');
  fill.style.width = (max ? value * 100 / max : 0) + '%';
  fill.style.background = color;
  track.append(fill);
  cell.prepend(track);
}

function comparisons() {
  const { runs, decisions, divergences } = active.result;
  const { costs, window } = active.config;
  $('baseline').textContent = 'Baseline · ' + runs[0].name;
  $('diffCount').textContent = divergences.length + ' hit/miss differences · ' + decisions.length + ' eviction differences';
  $('costNote').textContent = `Simulated cost units · Hit ${costs.hit} / Miss ${costs.miss} / Eviction ${costs.eviction}. No latency measured.`;
  $('definition').textContent = `Early misses cover the first ${window} requests after each transition. Recovery counts requests until a full ${window}-request window reaches the previous phase’s overall hit rate. Windows restart each phase.`;
  $('overall').replaceChildren();
  $('phaseStats').replaceChildren();
  $('legend').replaceChildren();
  const maximum = Math.max(...runs.map(r => r.total.cost));
  for (const r of runs) {
    const m = r.total;
    $('legend').append(policy(r.name));
    const row = tableRow('overall', ['', pct(m.rate), r.deltaPoints.toFixed(1), m.hits,
      m.misses, m.evictions, units(m.cost), units(r.deltaCost)]);
    row.cells[0].append(policy(r.name));
    bar(row.cells[1], m.rate, 100, colors[r.name]);
    bar(row.cells[6], m.cost, maximum, colors[r.name]);
  }
  for (let i = 0; i < runs[0].phases.length; i++) {
    for (const r of runs) {
      const p = r.phases[i];
      const row = tableRow('phaseStats', ['', '', pct(p.rate), p.hits, p.misses, p.evictions,
        i ? p.transitionMisses : '—', i ? recoveryText(p) : '—', units(p.cost)]);
      row.cells[0].append(jump(p.phase + ' · ' + patterns[p.pattern][0], p.start));
      row.cells[1].append(policy(r.name));
      bar(row.cells[2], p.rate, 100, colors[r.name]);
    }
  }
}

function inspect(index) {
  select(index);
  if (location.hash !== '#replay') history.pushState(null, '', '#replay');
  route();
  $('position').focus({preventScroll:true});
  $('replay').scrollIntoView({block:'nearest'});
}

function select(index) {
  current = index;
  $('position').value = index;
  $('prev').disabled = index === 1;
  $('next').disabled = index === active.trace.length;
  $('inspect').querySelector('span').textContent = '#' + index;
  plot.mark(index);
  if ($('replay').hidden) return;
  const { runs } = active.result;
  const slider = $('position');
  const first = runs[0].events[index - 1];
  const pattern = patterns[active.trace[index-1].pattern][0];
  $('request').textContent = `#${index} of ${slider.max} · Phase ${first.phase} · ${pattern} · Key ${first.key}`;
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
      link.onclick = () => inspect(e.priorEviction);
      card.append(link);
    }
    const later = links.get(run.name).get(index);
    if (later) card.append(jump(`${v.key} missed at #${later} →`, later));
    const m = e.cumulative;
    card.append(element('p', `Rolling ${pct(e.rollingRate)} · Overall ${pct(m.rate)}`),
      element('small', [quantity(m.hits, 'hit'), m.misses + (m.misses === 1 ? ' miss' : ' misses'),
        quantity(m.evictions, 'eviction')].join(' · ')));
    const phase = run.phases[e.phase - 1];
    if (phase.target !== null) {
      card.append(element('p', `Phase ${phase.phase} · ${phase.transitionMisses} early misses · Recovery to ${pct(phase.target)}: ${recoveryText(phase)}`));
    }
    $('events').append(card);
  }
}

function quantity(n, noun) {
  return n + ' ' + noun + (n === 1 ? '' : 's');
}

function loadForm(config) {
  $('phases').replaceChildren();
  for (const id of ['seed', 'universe', 'capacity']) $(id).value = config[id];
  $('windowSize').value = config.window;
  for (const id of ['hit','miss','eviction']) $(id).value = config.costs[id];
  const boxes = [...document.querySelectorAll('[name=policy]')];
  for (const box of boxes) box.checked = config.selected.includes(box.value);
  // Match the baseline order of an imported configuration.
  for (const name of [...config.selected, ...['LRU','LFU','FIFO'].filter(n => !config.selected.includes(n))]) {
    $('settings').querySelector('fieldset').append(boxes.find(box => box.value === name).parentElement);
  }
  for (const p of config.phases) {
    const { param, text } = addPhase(p.pattern, p.count);
    if (p.pattern === 'manual') text.value = p.text;
    else param.value = p.parameter;
  }
}

function display(data, name, reset = true) {
  active = data;
  title = name;
  links = new Map(data.result.runs.map(run => [run.name, consequences(run)]));
  $('feedback').textContent = '';
  $('labStatus').textContent = '';
  const { config, result, trace } = data;
  if (reset) loadForm(config);
  $('name').textContent = name;
  $('preset').value = '';
  $('meta').textContent = `${trace.length} requests   /   Capacity ${config.capacity}   /   Window ${config.window}   /   Seed ${config.seed}`;
  $('trace').textContent = trace.map(t => t.key).join(' ');
  $('position').max = trace.length;
  comparisons();
  explain();
  plot.load(result);
  for (const [id, list] of [['nextDecision', result.decisions], ['nextDiff', result.divergences]]) {
    $(id).disabled = !list.length;
    $(id).onclick = () => select(list.find(i => i > current) ?? list[0]);
  }
  select(result.divergences[0] ?? result.decisions[0] ?? 1);
}

$('settings').oninput = invalidate;
$('settings').onsubmit = event => {
  event.preventDefault();
  try {
    const config = { seed: number('seed'), universe: number('universe'), capacity: number('capacity'),
      window: number('windowSize'), selected: new FormData($('settings')).getAll('policy'),
      costs: { hit: number('hit'), miss: number('miss'), eviction: number('eviction') },
      phases: Array.from($('phases').children, row => row.config()) };
    display(execute(config), 'Custom workload', false);
    location.hash = 'overview';
  } catch (error) { $('labStatus').textContent = error.message; }
};
$('addPhase').onclick = () => addPhase();
$('example').onclick = () => { display(execute(presets['A A B C A']), 'A A B C A'); location.hash = 'replay'; };
$('metric').onchange = explain;
$('inspect').onclick = () => inspect(current);
$('position').oninput = () => select(number('position'));
$('prev').onclick = () => select(current - 1);
$('next').onclick = () => select(current + 1);
$('edit').onclick = () => { location.hash = 'studio'; };
$('rerun').onclick = () => {
  display(execute(active.config), title, false);
  $('feedback').textContent = 'Replayed ' + active.trace.length + ' requests with the same configuration.';
};
$('preset').add(new Option('Presets', ''));
$('preset').options[0].disabled = true;
for (const name of Object.keys(presets)) $('preset').add(new Option(name, name));
$('preset').onchange = () => display(execute(presets[$('preset').value]), $('preset').value);

function download(filename, contents, type) {
  $('exports').open = false;
  const a = element('a');
  a.href = URL.createObjectURL(new Blob([contents], { type }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
$('configJSON').onclick = () => download('cachelab-config.json',
  JSON.stringify({version: 1, config: active.config}, null, 2), 'application/json');
$('resultsJSON').onclick = () => download('cachelab-results.json', JSON.stringify(active), 'application/json');
$('csv').onclick = () => download('cachelab-comparison.csv', csv(active), 'text/csv');
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file) return;
  $('file').value = '';
  try {
    const data = importJSON(await file.text());
    display(data, 'Imported workload');
    location.hash = 'overview';
  } catch (error) {
    $('feedback').textContent = 'Import failed. ' + error.message;
    window.scrollTo(0,0);
  }
};
document.addEventListener('click', e => {
  if (!$('exports').contains(e.target)) $('exports').open = false;
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') $('exports').open = false;
});
route();
display(execute(presets['Mixed workload']), 'Mixed workload');
