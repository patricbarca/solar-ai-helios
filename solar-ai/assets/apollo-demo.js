/* Demo interactiva de Apollo (agente de IA de SolarAI) para la web pública.
   TODO es guion con datos INVENTADOS: no llama a ningún modelo ni a ninguna planta real.
   Uso: <div class="apollo-demo" data-autoplay></div> y cargar este script. Cada demo funciona sola. */
(() => {
  'use strict';
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(r => setTimeout(r, calm ? Math.min(ms, 60) : ms));

  /* ---------- ayudantes de DOM (sin innerHTML: todo el texto va como texto) ---------- */
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const kpis = list => { const g = el('div', 'ad-kpis'); list.forEach(([v, k, cls]) => { const d = el('div', 'ad-kpi' + (cls ? ' ' + cls : '')); d.append(el('b', null, v), el('span', null, k)); g.append(d); }); return g; };

  // curva del día: esperada (línea) y real (área), 24 puntos inventados
  function dayChart(exp, act, labels) {
    const W = 320, H = 110, P = 6, max = Math.max(...exp, ...act) * 1.1;
    const x = i => P + i * (W - 2 * P) / (exp.length - 1), y = v => H - 18 - v / max * (H - 30);
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ad-chart', role: 'img', 'aria-label': labels.aria });
    s.append(svg('path', { d: `M${x(0)},${y(0)} ` + act.map((v, i) => `L${x(i)},${y(v)}`).join(' ') + ` L${x(act.length - 1)},${y(0)} Z`, fill: 'rgba(95,211,230,.22)', stroke: '#5fd3e6', 'stroke-width': 1.6 }));
    s.append(svg('path', { d: exp.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' '), fill: 'none', stroke: '#ffb547', 'stroke-width': 1.8, 'stroke-dasharray': '4 3' }));
    labels.marks.forEach(([i, t]) => {
      s.append(svg('line', { x1: x(i), x2: x(i), y1: 8, y2: H - 18, stroke: 'rgba(255,107,94,.7)', 'stroke-width': 1 }));
      const tx = svg('text', { x: x(i) + 3, y: 14, fill: '#ffb0a8', 'font-size': 9, 'font-family': 'JetBrains Mono, monospace' }); tx.textContent = t; s.append(tx);
    });
    ['06', '12', '18'].forEach((h, k) => { const tx = svg('text', { x: x(6 * (k + 1) - 1), y: H - 4, fill: '#8d99ad', 'font-size': 9, 'font-family': 'JetBrains Mono, monospace', 'text-anchor': 'middle' }); tx.textContent = h; s.append(tx); });
    const leg = el('div', 'ad-legend'); leg.append(el('span', 'exp', labels.exp), el('span', 'act', labels.act));
    const box = el('div'); box.append(s, leg); return box;
  }
  function table(head, rows, colCls = []) {
    const t = el('table', 'ad-table'), tr = el('tr'); head.forEach(h => tr.append(el('th', null, h)));
    const th = el('thead'); th.append(tr); const tb = el('tbody');
    rows.forEach(r => { const row = el('tr'); r.forEach((c, i) => row.append(el('td', colCls[i] || null, c))); tb.append(row); });
    t.append(th, tb); return t;
  }
  // botón de acción: Apollo propone, la persona confirma (en la demo no se guarda nada)
  function action(label, doneLabel) {
    const b = el('button', 'ad-act', label); b.type = 'button';
    b.addEventListener('click', () => { b.disabled = true; b.textContent = '✓ ' + doneLabel; b.classList.add('done'); });
    return b;
  }

  /* ---------- guiones: pregunta, pasos del agente, respuesta y tarjeta ---------- */
  const EXP = [0,0,0,0,0,4,14,30,46,58,66,70,71,69,64,55,42,26,10,2,0,0,0,0];
  const ACT = [0,0,0,0,0,4,13,29,45,57,51,52,68,67,62,46,40,25,10,2,0,0,0,0];
  const SCRIPTS = [
    { id: 'perf', q: 'How is the plant performing today?', keys: /perform|today|how is|status|rendimiento|hoy|pr\b/i,
      steps: ['Reading 5-minute SCADA data', 'Modelling expected energy with today\'s sun', 'Comparing 40 inverters and 1,960 trackers'],
      a: 'Today the plant exported 612 MWh, 95.8 % of what a healthy plant would have made with this sun. Two things cost energy: inverter B07 stopped for 40 minutes, and six trackers in B12 are stuck at 15°.',
      card: () => { const c = el('div'); c.append(kpis([['612 MWh', 'exported'], ['95.8 %', 'of expected'], ['−26.8 MWh', 'lost', 'warn']]),
        dayChart(EXP, ACT, { aria: 'Expected versus actual power through the day, with a dip at 10:00 and another at 15:00', exp: 'Expected', act: 'Actual', marks: [[10, 'B07 stop'], [15, 'B12 trackers']] })); return c; } },
    { id: 'alarms', q: 'Any alarms I should act on?', keys: /alarm|fault|work order|\bwo\b|fallo|alarma|orden/i,
      steps: ['Reading 14 new alarms', 'Filtering clouds and known sensor noise', 'Checking parts and warranty for each fix'],
      a: 'Of 14 new alarms, 11 were passing clouds and need no action. I propose two work orders and logged one event. Nothing is created until you confirm.',
      card: () => { const c = el('div', 'ad-wos');
        [['WO-1043', 'Inverter B07 stopped 40 min', 'High', 'hi', '2 × fuse 15 A · under warranty'], ['WO-1044', 'Trackers B12-T08 to T13 off setpoint', 'Medium', 'md', 'Tracker controller reset · 1 h']]
          .forEach(([id, t, p, pc, sub]) => { const w = el('div', 'ad-wo'), top = el('div', 'ad-wo-top'); top.append(el('b', null, id), el('span', 'ad-pri ' + pc, p)); w.append(top, el('span', 'ad-wo-t', t), el('small', null, sub), action('Create work order', 'Created (demo)')); c.append(w); });
        const ev = el('div', 'ad-ev'); ev.append(el('b', null, 'EV-207'), el('span', null, 'Cloud band over B01–B10, 13:10–13:35 · no work order')); c.append(ev); return c; } },
    { id: 'week', q: 'Give me a summary of the week', keys: /week|summary|resumen|semana|report/i,
      steps: ['Reading 7 days of production and work orders', 'Ranking losses by energy and value'],
      a: 'A good week overall: 4,180 MWh exported, 97.2 % of expected. The biggest loss was the B07 inverter (stopped twice, 9.4 MWh). The team closed 23 work orders; 3 are waiting for parts.',
      card: () => { const c = el('div'); c.append(kpis([['4,180 MWh', 'exported'], ['97.2 %', 'of expected'], ['23', 'work orders closed']]),
        table(['Loss', 'Energy', 'Action'], [['Inverter B07 stops', '9.4 MWh', 'WO-1043 open'], ['Soiling B03–B05', '6.1 MWh', 'Wash planned Thu'], ['Trackers B12', '3.2 MWh', 'WO-1044 proposed']])); return c; } },
    { id: 'forecast', q: 'What does tomorrow look like?', keys: /forecast|tomorrow|weather|rain|pron[oó]stico|ma[ñn]ana|clima/i,
      steps: ['Reading the weather forecast and satellite clouds', 'Running the plant model on the forecast'],
      a: 'Clear until about 14:00, then cloud from the west. I expect around 575 MWh. The best window for the tracker repair in B12 is 07:00 to 11:00, before the clouds and the wind pick up.',
      card: () => { const c = el('div'); c.append(kpis([['≈575 MWh', 'expected'], ['07–11 h', 'repair window'], ['32 km/h', 'max gust, 16:00']]),
        dayChart([0,0,0,0,0,4,14,30,46,58,66,70,71,62,48,36,26,16,6,1,0,0,0,0], [0,0,0,0,0,4,14,30,46,58,66,70,71,62,48,36,26,16,6,1,0,0,0,0],
          { aria: 'Forecast power for tomorrow, falling after 14:00 with cloud', exp: 'Clear-sky', act: 'Forecast', marks: [[14, 'clouds']] })); return c; } },
    { id: 'stock', q: 'Do we need any parts?', keys: /part|stock|inventor|order|buy|repuesto|compra|necesit/i,
      steps: ['Checking stock against open work orders', 'Looking up suppliers and lead times'],
      a: 'One item needs ordering: 15 A fuses. There are 4 in stock, the minimum is 10, and WO-1043 needs 2. I suggest ordering 12 from your usual supplier (about 3 days). Everything else is above its minimum.',
      card: () => { const c = el('div'); c.append(table(['Part', 'In stock', 'Minimum', ''], [['Fuse 15 A', '4', '10', 'Order 12'], ['Tracker controller', '3', '2', 'OK'], ['DC connector pair', '48', '20', 'OK']], [null, null, null, 'ad-flag'])),
        c.append(action('Draft purchase request', 'Draft ready (demo)')); return c; } },
    { id: 'event', q: 'Log an event for the cloud dip at 13:10', keys: /event|evento|log|registr/i,
      steps: ['Matching the dip with satellite clouds', 'Writing the event'],
      a: 'Done. I logged the dip as a weather event: no equipment fault, so no work order. It will appear in the daily report.',
      card: () => { const ev = el('div', 'ad-ev'); ev.append(el('b', null, 'EV-208'), el('span', null, 'Cloud band over B01–B10 · 13:10–13:35 · −2.1 MWh · weather, no action')); return ev; } },
  ];

  function init(root) {
    root.classList.add('ad');
    root.setAttribute('role', 'region'); root.setAttribute('aria-label', 'Apollo demo with made-up data');
    const head = el('div', 'ad-head'), title = el('div', 'ad-title');
    title.append(el('i', 'ad-orb'), el('b', null, 'Apollo'), el('span', 'ad-live', 'online'));
    head.append(title, el('span', 'ad-note', 'Demo · made-up data'));
    const log = el('div', 'ad-log'); log.setAttribute('aria-live', 'polite');
    const chips = el('div', 'ad-chips');
    const form = el('form', 'ad-form'), input = el('input'), send = el('button', 'ad-send', 'Ask');
    input.placeholder = 'Ask Apollo about the plant…'; input.setAttribute('aria-label', 'Ask Apollo a question'); input.maxLength = 160; send.type = 'submit';
    form.append(input, send);
    root.append(head, log, chips, form);

    let busy = false, auto = root.hasAttribute('data-autoplay') && !calm, autoIdx = 0, visible = false, touched = false;
    const scroll = () => { log.scrollTop = log.scrollHeight; };

    async function typeInto(node, text) {
      if (calm) { node.textContent = text; return; }
      for (let i = 1; i <= text.length; i += 2) { node.textContent = text.slice(0, i); scroll(); await wait(14); }
      node.textContent = text;
    }
    async function run(s, asked) {
      if (busy) return; busy = true; form.classList.add('busy');
      while (log.children.length > 6) log.firstChild.remove();   // la conversación no crece sin fin
      const u = el('div', 'ad-msg user', asked || s.q); log.append(u); scroll();
      const bot = el('div', 'ad-msg bot'), steps = el('ol', 'ad-steps'); bot.append(steps); log.append(bot);
      for (const t of s.steps) { const li = el('li', 'run', t); steps.append(li); scroll(); await wait(750); li.className = 'ok'; }
      const p = el('p'); bot.append(p); await typeInto(p, s.a);
      if (s.card) { const c = el('div', 'ad-card'); c.append(s.card()); bot.append(c); }
      scroll(); busy = false; form.classList.remove('busy');
    }
    SCRIPTS.forEach(s => { const b = el('button', 'ad-chip', s.q); b.type = 'button'; b.addEventListener('click', () => { stopAuto(); run(s); }); chips.append(b); });
    form.addEventListener('submit', e => {
      e.preventDefault(); const q = input.value.trim(); if (!q || busy) return; stopAuto(); input.value = '';
      const s = SCRIPTS.find(x => x.keys.test(q));
      if (s) run(s, q);
      else run({ q, steps: ['Looking for that in the demo data'], a: 'This demo only knows a few questions about its made-up plant. Try one of the suggestions below: performance, alarms, the week, the forecast, parts or events.' }, q);
    });
    // quien interactúa manda: se apaga la reproducción automática
    const stopAuto = () => { auto = false; touched = true; };
    ['pointerdown', 'focusin'].forEach(ev => root.addEventListener(ev, e => { if (e.target.closest('.ad-chips,.ad-form,.ad-act')) stopAuto(); }));
    async function loop() {
      while (auto && !touched) {
        if (visible && !busy && !document.hidden) { await run(SCRIPTS[autoIdx % SCRIPTS.length]); autoIdx++; await wait(4200); }
        else await wait(600);
      }
    }
    new IntersectionObserver(es => { visible = es[0].isIntersecting; }, { threshold: 0.35 }).observe(root);
    // al empezar: el primer intercambio ya hecho (sin animación) para que la ventana no esté vacía
    const first = SCRIPTS[0], u = el('div', 'ad-msg user', first.q), bot = el('div', 'ad-msg bot'), st = el('ol', 'ad-steps');
    first.steps.forEach(t => st.append(el('li', 'ok', t))); bot.append(st, el('p', null, first.a));
    const c = el('div', 'ad-card'); c.append(first.card()); bot.append(c); log.append(u, bot); autoIdx = 1;
    requestAnimationFrame(scroll);
    if (auto) setTimeout(loop, 3500);
  }
  document.querySelectorAll('.apollo-demo').forEach(init);
})();
