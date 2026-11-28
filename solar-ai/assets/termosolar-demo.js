/* TermoSolar: animación de cómo funciona, en bucle.
   1) se suben las fotos térmicas, 2) un barrido detecta las fallas y las enmarca,
   3) cada falla cae sobre su módulo en el mapa, 4) queda el informe listo.
   Foto: dataset público (Roboflow Universe, CC BY 4.0). Las posiciones de las cajas son las que marcó TermoSolar en esa foto.
   Se monta en cada <div class="ts-demo">; usa la ruta del propio script para encontrar la foto. */
(() => {
  const BASE = (document.currentScript && document.currentScript.src.replace(/[^/]*$/, '')) || 'assets/';
  const PHOTO = BASE + 'termosolar/thermal-raw.jpg';
  // caja en % de la foto: izquierda, arriba, ancho, alto; tipo; confianza; posición del pin en el mapa (en unidades del SVG)
  const FAULTS = [
    { l: 0.4, t: 65.6, w: 2.8, h: 7.4, kind: 'diode', conf: 69, pin: [44, 76], below: true },
    { l: 5.2, t: 65.6, w: 3.4, h: 7.4, kind: 'diode', conf: 75, pin: [52, 76] },
    { l: 65.8, t: 62.3, w: 3.2, h: 7.6, kind: 'hotspot', conf: 68, pin: [118, 70] },
    { l: 50.9, t: 80.1, w: 3.2, h: 7.6, kind: 'diode', conf: 82, pin: [100, 96] },
    { l: 63.5, t: 86.3, w: 3.0, h: 7.6, kind: 'diode', conf: 81, pin: [116, 104] },
  ];
  const LABEL = { diode: 'Bypass diode', hotspot: 'Hotspot' };
  const STEPS = ['Upload the thermal photos', 'Find the faults', 'Place each one on its module', 'Get the report'];
  const SVGNS = 'http://www.w3.org/2000/svg';
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const svg = (tag, attrs) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };

  function mount(root) {
    root.textContent = '';
    root.classList.add('tsd');
    root.setAttribute('role', 'img');
    root.setAttribute('aria-label', 'Animation: thermal drone photos are uploaded, TermoSolar finds four bypass-diode faults and one hotspot, places each one on its module on a map and produces the report');

    // Foto con barrido y cajas
    const photo = el('div', 'tsd-photo');
    const img = el('img'); img.src = PHOTO; img.alt = ''; img.decoding = 'async';
    const scan = el('div', 'tsd-scan');
    photo.append(img, scan);
    const boxes = FAULTS.map(f => {
      const b = el('div', 'tsd-box ' + f.kind + (f.below ? ' below' : ''));
      Object.assign(b.style, { left: f.l + '%', top: f.t + '%', width: f.w + '%', height: f.h + '%' });
      b.append(el('span', null, (f.kind === 'diode' ? 'Diode ' : 'Hotspot ') + f.conf + '%'));
      photo.append(b);
      return b;
    });
    const tag = el('div', 'tsd-tag', 'Photo 8 of 13 · 40 m · DJI M3T');
    photo.append(tag);

    // Panel lateral: pasos, contador, mapa, informe
    const side = el('div', 'tsd-side');
    const list = el('ol', 'tsd-steps');
    const items = STEPS.map((s, i) => { const li = el('li'); li.append(el('i', null, String(i + 1)), el('span', null, s)); list.append(li); return li; });
    const up = el('div', 'tsd-up'); const bar = el('i'); up.append(el('span', 'tsd-up-t', '0 / 13 photos'), el('b')); up.lastChild.append(bar);
    const count = el('div', 'tsd-count'); const cn = el('b', null, '0'); count.append(cn, el('span', null, ' faults found'));
    const map = svg('svg', { viewBox: '0 0 200 130', class: 'tsd-map', 'aria-hidden': 'true' });
    map.append(svg('rect', { x: 0, y: 0, width: 200, height: 130, rx: 8, class: 'tsd-ground' }));
    for (let r = 0; r < 6; r++) for (let c = 0; c < 9; c++) map.append(svg('rect', { x: 12 + c * 20, y: 12 + r * 18, width: 17, height: 11, rx: 1.5, class: 'tsd-mod' }));
    const foot = svg('rect', { x: 36, y: 60, width: 92, height: 54, rx: 2, class: 'tsd-foot' });
    map.append(foot);
    const pins = FAULTS.map(f => { const g = svg('circle', { cx: f.pin[0], cy: f.pin[1], r: 4.2, class: 'tsd-pin ' + f.kind }); map.append(g); return g; });
    const rep = el('div', 'tsd-rep');
    rep.append(el('b', null, 'Report ready'), el('span', null, '4 bypass diodes · 1 hotspot · PDF, KML, GeoJSON'));
    side.append(list, up, count, map, rep);
    root.append(photo, side);

    const ui = { root, img, scan, boxes, items, bar, upT: up.firstChild, cn, pins, foot, rep, tag };
    if (calm) { finalState(ui); return; }
    let timers = [], running = false;
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    const clear = () => { timers.forEach(clearTimeout); timers = []; };

    function cycle() {
      clear(); reset(ui);
      // 1. subida
      setStep(ui, 0);
      for (let k = 1; k <= 13; k++) at(k * 95, () => { ui.bar.style.width = (k / 13 * 100) + '%'; ui.upT.textContent = k + ' / 13 photos'; });
      at(300, () => root.classList.add('show-photo'));
      // 2. barrido y cajas, en el orden en que el barrido las alcanza
      at(1500, () => { setStep(ui, 1); root.classList.add('scanning'); });
      const order = FAULTS.map((f, i) => [f.t, i]).sort((a, b) => a[0] - b[0]);
      let n = 0;
      order.forEach(([t, i]) => at(1500 + 2600 * (t / 100), () => { ui.boxes[i].classList.add('on'); ui.cn.textContent = String(++n); }));
      at(4200, () => root.classList.remove('scanning'));
      // 3. mapa
      at(4500, () => { setStep(ui, 2); root.classList.add('show-map'); });
      ui.pins.forEach((p, i) => at(4900 + i * 260, () => p.classList.add('on')));
      // 4. informe
      at(6800, () => { setStep(ui, 3); ui.rep.classList.add('on'); });
      at(11000, () => running && cycle());
    }
    // solo anima mientras se ve
    new IntersectionObserver(es => {
      const vis = es[0].isIntersecting;
      if (vis && !running) { running = true; cycle(); }
      else if (!vis && running) { running = false; clear(); }
    }, { threshold: 0.25 }).observe(root);
  }

  function setStep(ui, s) { ui.items.forEach((li, i) => { li.classList.toggle('done', i < s); li.classList.toggle('now', i === s); }); ui.root.dataset.step = String(s); }
  function reset(ui) {
    ui.root.classList.remove('show-photo', 'scanning', 'show-map');
    ui.boxes.forEach(b => b.classList.remove('on')); ui.pins.forEach(p => p.classList.remove('on'));
    ui.rep.classList.remove('on'); ui.bar.style.width = '0%'; ui.upT.textContent = '0 / 13 photos'; ui.cn.textContent = '0';
  }
  function finalState(ui) {
    ui.root.classList.add('show-photo', 'show-map');
    ui.boxes.forEach(b => b.classList.add('on')); ui.pins.forEach(p => p.classList.add('on'));
    ui.rep.classList.add('on'); ui.bar.style.width = '100%'; ui.upT.textContent = '13 / 13 photos'; ui.cn.textContent = String(FAULTS.length);
    ui.items.forEach(li => li.classList.add('done')); ui.root.dataset.step = '3';
  }

  const start = () => document.querySelectorAll('.ts-demo').forEach(mount);
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
})();
