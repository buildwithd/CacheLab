import { pct } from './insights.js';

export const colors = { LRU: '#52e0bc', LFU: '#b399ff', FIFO: '#ffb868' };
const phaseColors = ['#62cfbf', '#b7a1ff', '#dfae78', '#83b5fa'];
const labels = { hot: 'Hot set', skew: 'Skewed', interrupted: 'Hot + scan', scan: 'Scan',
  shift: 'Shift', burst: 'Burst', manual: 'Manual', cycle: 'Cycle' };

// The same horizontal scale drives phase strips, curves, marks and outcome rows.
export function chart(root, select, inspect) {
  const canvas = document.createElement('canvas');
  const cursor = root.querySelector('#cursor');
  const tip = root.querySelector('#tooltip');
  root.replaceChildren(canvas, cursor, tip);
  const ctx = canvas.getContext('2d');
  const left = 46, top = 48, bottom = 228;
  let result, width = 0, count, current = 1;
  const x = index => left + (index - 0.5) * width / count;
  const y = value => bottom - value * (bottom - top) / 100;

  function draw() {
    if (!result || !root.clientWidth) return;
    const { runs, decisions } = result;
    const w = root.clientWidth, h = bottom + 50 + runs.length * 18;
    width = w - left - 8;
    const scale = devicePixelRatio || 1;
    canvas.width = w * scale;
    canvas.height = h * scale;
    canvas.style.height = h + 'px';
    ctx.scale(scale, scale);
    ctx.font = '12px ui-monospace, monospace';
    ctx.textBaseline = 'middle';
    const line = (a,b,c,d) => {
      ctx.beginPath();
      ctx.moveTo(a,b);
      ctx.lineTo(c,d);
      ctx.stroke();
    };
    const phases = runs[0].phases;
    phases.forEach((p,i) => {
      const start = x(p.start - .5), span = width * (p.hits + p.misses) / count;
      const color = phaseColors[i % phaseColors.length];
      ctx.fillStyle = color + '21';
      ctx.fillRect(start, 0, Math.max(0, span - 2), 25);
      ctx.fillStyle = color;
      ctx.fillRect(start, 23, Math.max(.25, span - 2), 2);
      const title = (i + 1) + ' · ' + labels[p.pattern];
      ctx.textAlign = 'center';
      const short = p.pattern === 'interrupted' ? 'Scan mix' : labels[p.pattern];
      const name = [title, short, String(i+1)].find(t => ctx.measureText(t).width + 8 < span);
      if (name) ctx.fillText(name, start + span/2, 12);
      if (i && phases.length < width/6) {
        ctx.strokeStyle = '#383c44';
        ctx.setLineDash([3,4]);
        line(start, top, start, bottom);
        ctx.setLineDash([]);
      }
    });
    ctx.textAlign = 'right';
    ctx.fillStyle = '#adb5c2';
    ctx.strokeStyle = '#30343c';
    for (const v of [0,25,50,75,100]) {
      ctx.fillText(v + '%', left - 9, y(v));
      line(left,y(v),left+width,y(v));
    }
    const ticks = Math.min(count, Math.max(2, Math.floor(width/85)));
    for (let i=0; i<ticks; i++) {
      const index = 1 + Math.round((count-1)*i/Math.max(1,ticks-1));
      ctx.textAlign = i === ticks-1 ? 'right' : 'center';
      ctx.fillText(index, x(index), bottom + 19);
    }
    ctx.lineJoin = 'round';
    // Dashed strokes leave the underlying solid series visible on exact ties.
    runs.forEach(({ name, events }, j) => {
      ctx.strokeStyle = colors[name];
      ctx.lineWidth = 2;
      ctx.setLineDash([[], [7,3], [3,3]][j]);
      ctx.beginPath();
      const row = bottom + 49 + j * 18;
      ctx.textAlign = 'right';
      ctx.fillStyle = colors[name];
      ctx.fillText(name, left-9, row+5);
      for (const e of events) {
        const a = x(e.index), b = y(e.rollingRate);
        if (e.index === phases[e.phase-1].start) {
          ctx.moveTo(a,b);
          ctx.fillStyle = colors[name];
          ctx.fillRect(a-2,b-2,4,4);
        } else ctx.lineTo(a,b);
        ctx.fillStyle = e.hit ? '#369f8d' : '#ba626c';
        ctx.fillRect(x(e.index-.5),row,Math.max(1,width/count - (width/count > 4 ? 1 : 0)),10);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    });
    ctx.fillStyle = '#d4d9e3';
    for (const i of decisions) {
      ctx.beginPath();
      const a = x(i), b = bottom + 36;
      ctx.moveTo(a,b-3); ctx.lineTo(a+3,b); ctx.lineTo(a,b+3); ctx.lineTo(a-3,b);
      ctx.fill();
    }
    mark(current);
  }

  function mark(index, preview = false) {
    if (!preview) current = index;
    const e = result.runs[0].events[index-1];
    cursor.style.left = x(index) + 'px';
    cursor.replaceChildren();
    const phase = result.runs[0].phases[e.phase-1];
    const lines = [`#${index} · ${e.key} · ${e.phase} ${labels[phase.pattern]}`];
    for (const r of result.runs) {
      const event = r.events[index-1];
      const dot = document.createElement('i');
      dot.style.top = y(event.rollingRate) + 'px';
      dot.style.background = colors[r.name];
      cursor.append(dot);
      lines.push(r.name + '  ' + pct(event.rollingRate) + (event.hit ? '  Hit' : '  Miss') +
        (event.eviction ? ' · evicted ' + event.eviction.key : ''));
    }
    tip.textContent = lines.join('\n');
    tip.style.left = Math.max(0, Math.min(root.clientWidth - 222, x(index) + (x(index) > root.clientWidth/2 ? -232 : 12))) + 'px';
    if (preview) return;
    root.setAttribute('aria-valuenow', index);
    root.setAttribute('aria-valuetext', lines.join('. '));
  }

  function pointer(e, preview = false) {
    if (!width) return;
    const offset = e.clientX - root.getBoundingClientRect().left - left;
    const index = Math.max(1, Math.min(count, 1 + Math.floor(offset * count / width)));
    if (preview) mark(index, true);
    else select(index);
    tip.hidden = false;
  }
  root.onpointermove = e => { if (e.pointerType === 'mouse') pointer(e, true); };
  root.onclick = pointer;
  root.onpointerleave = root.onblur = () => { tip.hidden = true; mark(current); };
  root.onkeydown = e => {
    const jump = { ArrowLeft: current-1, ArrowDown: current-1, ArrowRight: current+1,
      ArrowUp: current+1, Home: 1, End: count, PageUp: current+10, PageDown: current-10 };
    if (e.key === 'Enter') return inspect(current);
    if (Object.hasOwn(jump, e.key)) {
      e.preventDefault();
      select(Math.max(1, Math.min(count, jump[e.key])));
      tip.hidden = false;
    }
  };
  new ResizeObserver(draw).observe(root);
  return {
    mark,
    load(data) {
      result = data;
      current = 1;
      count = data.runs[0].events.length;
      root.setAttribute('aria-valuemax', count);
      tip.hidden = true;
      draw();
    }
  };
}
