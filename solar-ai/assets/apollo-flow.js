/* Apollo: animación del flujo completo, en bucle. Datos INVENTADOS (no es ninguna planta real).
   Escritorio de Apollo (informe diario, mes, desviaciones, inventario, órdenes de trabajo) + teléfono del técnico:
   Apollo detecta una desviación, mira el inventario, crea la orden y se la manda al técnico más cercano,
   que la acepta y va, como una app de reparto.
   Uso: <div class="apollo-flow"></div>. Las pestañas se pueden pulsar; «Replay» vuelve a la historia. */
(() => {
  'use strict';
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const svg = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const kpis = list => { const g = el('div', 'af-kpis'); list.forEach(([v, k, c]) => { const d = el('div', 'af-kpi' + (c ? ' ' + c : '')); d.append(el('b', null, v), el('span', null, k)); g.append(d); }); return g; };
  const table = (head, rows) => {
    const t = el('table', 'af-table'), h = el('tr'); head.forEach(x => h.append(el('th', null, x)));
    const th = el('thead'); th.append(h); const tb = el('tbody');
    const trs = rows.map(r => { const tr = el('tr'); r.forEach(c => tr.append(el('td', null, c))); tb.append(tr); return tr; });
    t.append(th, tb); return { t, tb, trs };
  };

  const TABS = [['daily', 'Daily report'], ['month', 'This month'], ['dev', 'Deviations'], ['inv', 'Inventory'], ['wo', 'Work orders']];
  const SAY = {
    daily: 'Good morning. Yesterday the plant made 98.2 % of what it should have with that sun.',
    month: 'This month is on track. One deviation is open.',
    dev: 'Inverter B07 is 18 % below expected since 10:40. Most likely a blown string fuse.',
    inv: 'Two 15 A fuses are in Store A. I reserved them. B07 is under warranty.',
    wo: 'I created WO-1043 and sent it to Sam, the nearest technician, 1.2 km away.',
    done: 'WO-1043 is closed. B07 is back to 100 %.',
  };

  function dayChart(fault) {
    // potencia esperada (línea) y real (área) de un día inventado; la caída de B07 desde las 10:40
    const W = 300, H = 96, n = 28, x = i => 6 + i * (W - 12) / (n - 1), y = v => H - 14 - v * (H - 24);
    const exp = [...Array(n)].map((_, i) => Math.max(0, Math.sin(Math.PI * (i - 2) / (n - 5))) ** 1.2);
    const act = exp.map((v, i) => (fault && i >= 13 ? v * 0.82 : v * 0.985));
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'af-chart', 'aria-hidden': 'true' });
    s.append(svg('path', { d: `M${x(0)},${y(0)} ` + act.map((v, i) => `L${x(i)},${y(v)}`).join(' ') + ` L${x(n - 1)},${y(0)}Z`, class: 'act' }));
    s.append(svg('path', { d: exp.map((v, i) => (i ? 'L' : 'M') + x(i) + ',' + y(v)).join(' '), class: 'exp' }));
    const mark = svg('g', { class: 'mark' });
    mark.append(svg('rect', { x: x(13), y: 6, width: x(n - 1) - x(13), height: H - 20, rx: 4 }));
    const t = svg('text', { x: x(13) + 5, y: 16 }); t.textContent = 'B07 −18 %'; mark.append(t);
    if (fault) s.append(mark);
    return s;
  }
  function monthChart() {
    const W = 300, H = 96, s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'af-chart', 'aria-hidden': 'true' });
    let seed = 3; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let d = 0; d < 28; d++) {
      const e = 0.55 + 0.4 * r(), a = d === 27 ? e * 0.86 : e * (0.96 + r() * 0.04), bw = 7, x0 = 6 + d * 10.4;
      s.append(svg('rect', { x: x0, y: H - 14 - e * 70, width: bw, height: e * 70, class: 'e' }));
      s.append(svg('rect', { x: x0 + 1.5, y: H - 14 - a * 70, width: bw - 3, height: a * 70, class: d === 27 ? 'a low' : 'a' }));
    }
    return s;
  }

  function mount(root) {
    root.textContent = '';
    root.classList.add('af');
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', 'Apollo animation with made-up data: Apollo reads the daily and monthly reports, finds an inverter running 18 percent below expected, reserves the spare parts, creates a work order and sends it to the nearest technician, who accepts it on the phone, goes and closes it');

    /* ---- escritorio ---- */
    const desk = el('div', 'af-desk');
    const head = el('div', 'af-head');
    const ttl = el('div', 'af-ttl'); ttl.append(el('i', 'af-orb'), el('b', null, 'Apollo'), el('span', 'af-live', 'Watching the plant'));
    const replay = el('button', 'af-replay', '↻ Replay'); replay.type = 'button';
    head.append(ttl, el('span', 'af-note', 'Example · made-up data'), replay);
    const nav = el('div', 'af-nav'); nav.setAttribute('role', 'tablist');
    const tabs = {}; TABS.forEach(([k, label]) => { const b = el('button', null, label); b.type = 'button'; b.setAttribute('role', 'tab'); b.addEventListener('click', () => manual(k)); nav.append(b); tabs[k] = b; });
    const views = el('div', 'af-views');
    const V = {};
    const view = k => { const v = el('div', 'af-view'); v.dataset.k = k; views.append(v); V[k] = v; return v; };

    const vd = view('daily');
    vd.append(kpis([['98.2 %', 'of expected'], ['99.6 %', 'availability'], ['3', 'alarms, 2 were clouds']]), dayChart(false));

    const vm = view('month');
    vm.append(kpis([['97.4 %', 'of expected'], ['99.1 %', 'availability'], ['12', 'work orders closed']]), monthChart());

    const vdev = view('dev');
    const dv = table(['Where', 'Deviation', 'Since', 'Likely cause'], [
      ['Inverter B07', '−18 %', '10:40', 'String fuse'],
      ['Trackers B12', '−4 %', 'Mon', 'Off setpoint'],
      ['Row 3, block 05', '−2 %', '2 wks', 'Soiling'],
    ]);
    dv.trs[0].classList.add('new'); vdev.append(el('span', 'af-scan'), dv.t, dayChart(true));

    const vinv = view('inv');
    const iv = table(['Part', 'Stock', 'Where', ''], [
      ['Fuse 15 A gPV', '6', 'Store A', 'Reserved 2'],
      ['Tracker controller', '3', 'Store A', ''],
      ['MC4 connector', '120', 'Store B', ''],
      ['IGBT module', '1', 'Store A', ''],
    ]);
    iv.trs[0].classList.add('res'); vinv.append(iv.t);

    const vwo = view('wo');
    const wos = el('div', 'af-wos');
    const newWo = el('div', 'af-wo new');
    const wtop = el('div', 'af-wo-top'); const wstat = el('span', 'af-st', 'Sent to Sam');
    wtop.append(el('b', null, 'WO-1043'), el('span', 'af-pri', 'High'), wstat);
    newWo.append(wtop, el('span', 'af-wo-t', 'Replace string fuse · Inverter B07'), el('small', null, '2 × fuse 15 A reserved · under warranty · est. 45 min'));
    const oldWo = (id, t, st) => { const w = el('div', 'af-wo'), tp = el('div', 'af-wo-top'); tp.append(el('b', null, id), el('span', 'af-st ok', st)); w.append(tp, el('span', 'af-wo-t', t)); return w; };
    wos.append(newWo, oldWo('WO-1042', 'Tracker controller reset · B12', 'Done'), oldWo('WO-1041', 'Module cleaning · block 05', 'Scheduled'));
    vwo.append(wos);

    const say = el('div', 'af-say'); const sayT = el('span'); say.append(el('i', 'af-orb sm'), sayT);
    desk.append(head, nav, views, say);

    /* ---- teléfono del técnico ---- */
    const phone = el('div', 'af-phone');
    const scr = el('div', 'af-scr');
    const bar = el('div', 'af-pbar'); bar.append(el('span', null, 'Field app'), el('span', 'af-on', '● On shift'));
    const idle = el('div', 'af-idle'); idle.append(el('i', 'af-radar'), el('span', null, 'Waiting for jobs…'));
    // oferta, como en una app de reparto
    const offer = el('div', 'af-offer');
    const ring = svg('svg', { viewBox: '0 0 40 40', class: 'af-ring', 'aria-hidden': 'true' });
    ring.append(svg('circle', { cx: 20, cy: 20, r: 17, class: 'bg' }), svg('circle', { cx: 20, cy: 20, r: 17, class: 'fg' }));
    const otop = el('div', 'af-otop'); otop.append(el('span', 'af-tagnew', 'New job'), ring);
    const btns = el('div', 'af-btns'); const dec = el('span', 'af-dec', 'Decline'); const acc = el('span', 'af-acc', 'Accept');
    btns.append(dec, acc);
    offer.append(otop, el('b', 'af-otitle', 'Inverter B07 · string fuse'),
      (() => { const m = el('div', 'af-meta'); m.append(el('span', null, '1.2 km · 4 min'), el('span', null, '~45 min'), el('span', 'hi', 'High')); return m; })(),
      el('small', null, 'Parts ready: 2 × fuse 15 A, Store A'), btns);
    // de camino
    const route = el('div', 'af-route');
    const map = svg('svg', { viewBox: '0 0 160 120', class: 'af-map', 'aria-hidden': 'true' });
    for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) map.append(svg('rect', { x: 14 + c * 28, y: 10 + r * 26, width: 22, height: 18, rx: 2, class: 'blk' }));
    map.append(svg('path', { d: 'M8 112 L8 90 L66 90 L66 38 L120 38', class: 'path' }));
    const dot = svg('circle', { cx: 8, cy: 112, r: 4.5, class: 'me' });
    map.append(svg('circle', { cx: 120, cy: 38, r: 5, class: 'dest' }), dot);
    const eta = el('div', 'af-eta'); const etaT = el('b', null, 'On the way · 4 min'); eta.append(etaT, el('span', null, 'Inverter B07'));
    route.append(map, eta);
    // en sitio: lista
    const job = el('div', 'af-job');
    const checks = ['Isolate inverter B07', 'Replace 2 string fuses', 'Restart and check output', 'Photo of the repair'].map(t => { const li = el('li', null, t); return li; });
    const ul = el('ul'); checks.forEach(li => ul.append(li));
    const jdone = el('div', 'af-jdone'); jdone.append(el('b', null, '✓ Job done'), el('span', null, 'B07 back to 100 %'));
    job.append(el('b', 'af-jt', 'WO-1043 · on site'), ul, jdone);
    scr.append(bar, idle, offer, route, job);
    phone.append(scr);

    root.append(desk, phone);

    /* ---- historia ---- */
    let timers = [], running = false, story = true;
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    const clear = () => { timers.forEach(clearTimeout); timers = []; };
    const setTab = k => { Object.entries(tabs).forEach(([kk, b]) => b.setAttribute('aria-selected', String(kk === k))); Object.values(V).forEach(v => v.classList.toggle('on', v.dataset.k === k)); };
    const speak = t => { say.classList.remove('in'); void say.offsetWidth; sayT.textContent = t; say.classList.add('in'); };
    const pstate = s => { phone.dataset.s = s; root.dataset.p = s; };
    const status = (t, cls) => { wstat.textContent = t; wstat.className = 'af-st ' + (cls || ''); };
    function reset() {
      root.classList.remove('found', 'reserved', 'created', 'pressed');
      pstate('idle'); status('Sent to Sam'); dot.setAttribute('cx', 8); dot.setAttribute('cy', 112);
      checks.forEach(c => c.classList.remove('ok')); jdone.classList.remove('on'); etaT.textContent = 'On the way · 4 min';
    }
    function moveDot(ms) {
      const pts = [[8, 112], [8, 90], [66, 90], [66, 38], [120, 38]], seg = [];
      let L = 0; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); L += d; }
      const t0 = performance.now();
      const step = now => {
        if (!running) return;
        let d = Math.min(1, (now - t0) / ms) * L, i = 0;
        while (i < seg.length - 1 && d > seg[i]) { d -= seg[i]; i++; }
        const f = Math.min(1, d / seg[i]), p = pts[i], q = pts[i + 1];
        dot.setAttribute('cx', p[0] + (q[0] - p[0]) * f); dot.setAttribute('cy', p[1] + (q[1] - p[1]) * f);
        etaT.textContent = 'On the way · ' + Math.max(1, Math.ceil(4 * (1 - (now - t0) / ms))) + ' min';
        if (now - t0 < ms) requestAnimationFrame(step); else etaT.textContent = 'Arrived';
      };
      requestAnimationFrame(step);
    }
    function cycle() {
      clear(); reset(); story = true; root.classList.remove('manual');
      setTab('daily'); speak(SAY.daily);
      at(3400, () => { setTab('month'); speak(SAY.month); });
      at(6400, () => { setTab('dev'); root.classList.add('scanning'); });
      at(7400, () => { root.classList.remove('scanning'); root.classList.add('found'); speak(SAY.dev); });
      at(10400, () => { setTab('inv'); root.classList.add('reserved'); speak(SAY.inv); });
      at(13000, () => { setTab('wo'); root.classList.add('created'); speak(SAY.wo); });
      at(13800, () => pstate('offer'));
      at(16200, () => root.classList.add('pressed'));
      at(16600, () => { pstate('route'); status('Accepted · on the way', 'go'); moveDot(2600); });
      at(19400, () => { pstate('job'); status('In progress', 'go'); });
      checks.forEach((c, i) => at(19900 + i * 550, () => c.classList.add('ok')));
      at(22300, () => { jdone.classList.add('on'); status('Done', 'ok'); speak(SAY.done); });
      at(26500, () => running && cycle());
    }
    function finalState() {
      clear(); root.classList.add('found', 'reserved', 'created'); setTab('wo'); speak(SAY.done);
      pstate('job'); checks.forEach(c => c.classList.add('ok')); jdone.classList.add('on'); status('Done', 'ok');
    }
    function manual(k) {
      // quien pulsa una pestaña manda: se para la historia y se ve esa vista ya resuelta
      clear(); story = false; root.classList.add('manual', 'found', 'reserved', 'created'); setTab(k);
      speak(SAY[k]); if (phone.dataset.s === 'idle' || phone.dataset.s === 'offer') { pstate('job'); checks.forEach(c => c.classList.add('ok')); jdone.classList.add('on'); status('Done', 'ok'); }
    }
    replay.addEventListener('click', () => { if (calm) { finalState(); return; } running = true; cycle(); });

    if (calm) { finalState(); return; }
    setTab('daily'); speak(SAY.daily); pstate('idle');
    new IntersectionObserver(es => {
      const vis = es[0].isIntersecting;
      if (vis && !running) { running = true; if (story) cycle(); }
      else if (!vis && running) { running = false; if (story) clear(); }
    }, { threshold: 0.3 }).observe(root);
  }

  const start = () => document.querySelectorAll('.apollo-flow').forEach(mount);
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
})();
