/* HeliOS: animación 3D de una planta solar inventada (no es ningún proyecto real), en tres tomas que se repiten:
   1) vista de dron al amanecer, desde el lado del sol; 2) a ras de suelo, los trackers girando con el sol encima;
   3) el mapa desde arriba, con la generación de cada bloque (cifras inventadas).
   Se monta en cada <div class="helios-demo">. Usa three.js desde jsDelivr; si no hay WebGL o falla la carga,
   se queda la imagen que trae el div dentro. Solo dibuja mientras se ve. */
(() => {
  const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SHOTS = [
    { tab: 'Drone view', cap: 'Drone view · the whole plant at sunrise', dur: 7000, a: [0.22, 0.72] },
    { tab: 'Trackers', cap: 'Every tracker follows the sun', dur: 7000, a: [0.72, 2.4] },
    { tab: 'Map', cap: 'Map · generation by block', dur: 7000, a: [1.3, 1.75] },
  ];
  // Planta de ejemplo: 4 bloques de 12 filas; f = rendimiento relativo (el 03 tiene un inversor parado)
  const BLOCKS = [
    { id: '01', cx: -38, cz: -33, f: 1.0 },
    { id: '02', cx: 38, cz: -33, f: 0.97 },
    { id: '03', cx: -38, cz: 33, f: 0.56, alarm: 'Inverter 03-B stopped' },
    { id: '04', cx: 38, cz: 33, f: 0.99 },
  ];
  const ROWS = 12, PITCH = 5.5, SEG = 26, HALF_W = 33, HALF_D = 28, PIVOT = 1.75;
  const MAXTILT = 55 * Math.PI / 180;
  const ease = x => x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // sol: a va de 0 (amanecer, este) a π (atardecer, oeste) pasando por el norte (hemisferio sur)
  function sunDir(a) {
    const az = Math.PI / 2 - a;                      // desde el norte, positivo hacia el este
    const elv = (36 * Math.sin(a) + 3) * Math.PI / 180;
    return { x: Math.cos(elv) * Math.sin(az), y: Math.sin(elv), z: -Math.cos(elv) * Math.cos(az), az, elv };
  }
  const blockMW = (b, a) => 4.8 * b.f * Math.max(0, Math.sin(a)) ** 1.15;
  const clock = a => { const m = Math.round((6 + a / Math.PI * 13) * 60); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

  function panelTexture(T) {
    // módulos de 2 en vertical por 24 a lo largo del tracker
    const c = document.createElement('canvas'); c.width = 128; c.height = 1024;
    const g = c.getContext('2d');
    g.fillStyle = '#16264d'; g.fillRect(0, 0, 128, 1024);
    g.strokeStyle = 'rgba(150,180,230,.55)'; g.lineWidth = 3;
    for (let i = 0; i <= 24; i++) { g.beginPath(); g.moveTo(0, i * 1024 / 24); g.lineTo(128, i * 1024 / 24); g.stroke(); }
    g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 1024); g.stroke();
    g.strokeRect(1, 1, 126, 1022);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  function glowTexture(T) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,240,200,1)'); r.addColorStop(0.25, 'rgba(255,210,122,.55)'); r.addColorStop(1, 'rgba(255,190,90,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  }

  function buildScene(T, small) {
    const scene = new T.Scene();
    scene.fog = new T.Fog(0x9cc4e4, 260, 700);
    const hemi = new T.HemisphereLight(0xd6e8ff, 0x7a6f48, 1.1);
    const sun = new T.DirectionalLight(0xffffff, 2.6);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -100, right: 100, top: 100, bottom: -100, near: 20, far: 520 });
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05;
    scene.add(hemi, sun, sun.target);

    const ground = new T.Mesh(new T.PlaneGeometry(2000, 2000), new T.MeshStandardMaterial({ color: 0x7d7651, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    const pad = new T.Mesh(new T.PlaneGeometry(170, 150), new T.MeshStandardMaterial({ color: 0x8c8460, roughness: 1 }));
    pad.rotation.x = -Math.PI / 2; pad.position.y = 0.01; pad.receiveShadow = true; scene.add(pad);
    const roadMat = new T.MeshStandardMaterial({ color: 0xc2b48f, roughness: 1 });
    const strip = (x, z, w, d) => { const m = new T.Mesh(new T.PlaneGeometry(w, d), roadMat); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, z); m.receiveShadow = true; scene.add(m); };
    strip(0, 0, 8, 150); strip(0, 0, 170, 8); strip(0, -72, 170, 5); strip(0, 72, 170, 5); strip(-82, 0, 5, 150); strip(82, 0, 5, 150);
    strip(0, -95, 8, 40);   // acceso a la subestación

    // trackers: paneles (giran), tubos y postes (fijos)
    const panels = [];
    BLOCKS.forEach((b, bi) => {
      for (let r = 0; r < ROWS; r++) for (let s = 0; s < 2; s++)
        panels.push({ x: b.cx - HALF_W + PITCH / 2 + r * PITCH, z: b.cz - 15 + s * 30, bi });
    });
    const pMat = new T.MeshStandardMaterial({ map: panelTexture(T), color: 0xffffff, metalness: 0.45, roughness: 0.3 });
    const pMesh = new T.InstancedMesh(new T.BoxGeometry(2.3, 0.07, SEG), pMat, panels.length);
    pMesh.castShadow = true; pMesh.receiveShadow = true;
    const tMesh = new T.InstancedMesh(new T.CylinderGeometry(0.09, 0.09, SEG + 0.6, 6).rotateX(Math.PI / 2), new T.MeshStandardMaterial({ color: 0x9aa1a8, metalness: 0.6, roughness: 0.5 }), panels.length);
    const posts = panels.length * 5;
    const postMesh = new T.InstancedMesh(new T.CylinderGeometry(0.1, 0.1, PIVOT, 6), new T.MeshStandardMaterial({ color: 0x8b9096, metalness: 0.5, roughness: 0.6 }), posts);
    postMesh.castShadow = true;
    const M = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(1, 1, 1), Z = new T.Vector3(0, 0, 1);
    let k = 0;
    panels.forEach((p, i) => {
      M.makeTranslation(p.x, PIVOT, p.z); tMesh.setMatrixAt(i, M);
      for (let j = 0; j < 5; j++) { M.makeTranslation(p.x, PIVOT / 2, p.z - SEG / 2 + 1 + j * (SEG - 2) / 4); postMesh.setMatrixAt(k++, M); }
    });
    scene.add(pMesh, tMesh, postMesh);
    const setTilt = th => {
      Q.setFromAxisAngle(Z, th);
      panels.forEach((p, i) => { P.set(p.x, PIVOT + 0.08, p.z); M.compose(P, Q, S); pMesh.setMatrixAt(i, M); });
      pMesh.instanceMatrix.needsUpdate = true;
    };

    // casetas de inversores y subestación
    const boxMat = new T.MeshStandardMaterial({ color: 0xe3e6ea, roughness: 0.7 });
    const box = (x, z, w, h, d, mat = boxMat) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat); m.position.set(x, h / 2, z); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
    BLOCKS.forEach(b => { b.inv = new T.Vector3(b.cx, 2.6, b.cz > 0 ? 2 : -2); box(b.cx, b.inv.z, 4.5, 2.6, 2.4); });
    box(0, -118, 30, 0.4, 22, new T.MeshStandardMaterial({ color: 0x9a9a92, roughness: 1 }));
    [-8, 0, 8].forEach(x => box(x, -120, 4, 4.5, 4, new T.MeshStandardMaterial({ color: 0x8e979f, metalness: 0.4, roughness: 0.5 })));
    box(10, -110, 8, 3.2, 5);

    // valla perimetral
    const fp = [[-86, -76], [86, -76], [86, 76], [-86, 76], [-86, -76]].map(([x, z]) => new T.Vector3(x, 1.4, z));
    scene.add(new T.Line(new T.BufferGeometry().setFromPoints(fp), new T.LineBasicMaterial({ color: 0x5d625f })));

    // arbustos fuera de la planta
    const bushN = small ? 220 : 420;
    const bush = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshStandardMaterial({ color: 0x4f5b33, roughness: 1, flatShading: true }), bushN);
    bush.castShadow = true;
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < bushN; i++) {
      let x, z; do { x = (rnd() - 0.5) * 700; z = (rnd() - 0.5) * 700; } while (Math.abs(x) < 100 && Math.abs(z) < 140);
      const s = 1.5 + rnd() * 3.5; M.compose(P.set(x, s * 0.6, z), Q.identity(), new T.Vector3(s, s * 0.8, s)); bush.setMatrixAt(i, M);
    }
    scene.add(bush);

    // sol visible
    const sunBall = new T.Mesh(new T.SphereGeometry(9, 24, 16), new T.MeshBasicMaterial({ color: 0xfff1c4, fog: false }));
    const glow = new T.Sprite(new T.SpriteMaterial({ map: glowTexture(T), blending: T.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
    glow.scale.set(120, 120, 1);
    scene.add(sunBall, glow);

    // capas de generación para el mapa
    const heat = BLOCKS.map(b => {
      const m = new T.Mesh(new T.PlaneGeometry(HALF_W * 2 + 2, HALF_D * 2 + 2), new T.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0, depthWrite: false, fog: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(b.cx, 3.4, b.cz); scene.add(m); return m;
    });

    const sky = new T.Color(), dawn = new T.Color(0xf2a772), day = new T.Color(0x8ec3ec), warm = new T.Color(0xffc58a), white = new T.Color(0xffffff);
    function setSun(a) {
      const d = sunDir(a);
      sun.position.set(d.x * 220, d.y * 220, d.z * 220); sun.target.position.set(0, 0, 0);
      sunBall.position.set(d.x * 420, d.y * 420, d.z * 420); glow.position.copy(sunBall.position);
      const lo = clamp(d.elv / (20 * Math.PI / 180), 0, 1);
      sky.copy(dawn).lerp(day, lo); scene.background = sky; scene.fog.color.copy(sky);
      sun.color.copy(warm).lerp(white, lo); sun.intensity = 0.6 + 2.2 * lo; hemi.intensity = 0.45 + 0.5 * lo;
      // seguimiento de un eje: la normal del panel apunta al sol en el plano este-oeste
      setTilt(clamp(-Math.atan2(d.x, d.y), -MAXTILT, MAXTILT));
      return d;
    }
    return { scene, setSun, heat };
  }

  function shotPose(k, u, aspect, a) {
    const narrow = aspect < 1.2 ? 1.45 : 1;
    if (k === 0) {                           // dron desde el lado del sol, acercándose
      const ang = 0.2 + u * 0.7, r = (190 - u * 35) * narrow;
      return { pos: [Math.cos(ang) * r, (88 - u * 20) * Math.sqrt(narrow), Math.sin(ang) * r], tgt: [0, 0, 0], fov: 45 };
    }
    if (k === 1) {                           // pasillo del bloque 04, mirando hacia el sol
      // dentro del pasillo, mirando a lo largo de las filas: se ve cómo giran y el sol encima
      const b = BLOCKS[3], x = b.cx, z = b.cz + 34 - u * 22, yaw = clamp(sunDir(a).az * 0.5, -0.45, 0.45), pitch = 0.13;
      return { pos: [x, 6.2, z], tgt: [x + Math.sin(yaw) * 50, 6.2 + Math.tan(pitch) * 50, z - Math.cos(yaw) * 50], fov: aspect < 1.2 ? 76 : 66 };
    }
    // mapa casi cenital, norte arriba; en vertical la planta sube para dejar sitio al panel de abajo
    const fov = 42, t = Math.tan(fov / 2 * Math.PI / 180), h = Math.max(80 / t, 92 / (t * aspect)) * (1.08 - u * 0.06) * (aspect < 1.2 ? 1.12 : 1);
    const dz = aspect < 1.2 ? 34 : 6;
    return { pos: [0, h, h * 0.18 + dz], tgt: [0, 0, dz], fov };
  }

  async function mount(root) {
    const fallback = root.querySelector('img');
    let T;
    try { T = await import(THREE_URL); } catch (e) { return; }
    const canvas = el('canvas', 'hd-canvas');
    let renderer;
    try { renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' }); } catch (e) { return; }
    if (!renderer.getContext()) return;
    const small = innerWidth < 760;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.outputColorSpace = T.SRGBColorSpace; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    const { scene, setSun, heat } = buildScene(T, small);
    const camera = new T.PerspectiveCamera(45, 16 / 9, 0.5, 2000);

    // capa HTML: pestañas, hora, rótulo, etiquetas del mapa, panel de generación
    root.classList.add('hd');
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', 'HeliOS 3D animation of an example solar plant: drone view, trackers following the sun, and a map with generation by block');
    const tabs = el('div', 'hd-tabs'); tabs.setAttribute('role', 'tablist');
    const btns = SHOTS.map((s, i) => { const b = el('button', null, s.tab); b.type = 'button'; b.setAttribute('role', 'tab'); b.addEventListener('click', () => go(i)); tabs.append(b); return b; });
    const clk = el('div', 'hd-clock', '06:00');
    const cap = el('div', 'hd-cap'); const capT = el('span'); cap.append(el('i'), capT);
    const prog = el('div', 'hd-prog'); const progI = el('i'); prog.append(progI);
    const labels = BLOCKS.map(b => { const l = el('div', 'hd-label'); l.append(el('span', null, 'Block ' + b.id), el('b')); return l; });
    const alarm = el('div', 'hd-alarm'); alarm.append(el('i'), el('span', null, BLOCKS[2].alarm));
    const panel = el('div', 'hd-panel');
    const pv = el('b'); const spark = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    spark.setAttribute('viewBox', '0 0 120 36'); spark.setAttribute('aria-hidden', 'true');
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'); spark.append(line);
    panel.append(el('span', null, 'Plant output'), pv, spark, el('small', null, 'Example · made-up data'));
    const dip = el('div', 'hd-dip');
    root.append(canvas, tabs, clk, cap, prog, ...labels, alarm, panel, dip);
    fallback && fallback.remove();

    let shot = 0, t0 = performance.now(), running = false, raf = 0, W = 1, H = 1;
    const V = new T.Vector3();
    function size() {
      const r = root.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height);
      renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
    }
    new ResizeObserver(() => { size(); if (!running) frame(performance.now(), true); }).observe(root);
    size();

    function select(i) {
      btns.forEach((b, k) => b.setAttribute('aria-selected', String(k === i)));
      capT.textContent = SHOTS[i].cap;
      root.classList.toggle('map', i === 2);
    }
    function go(i) { shot = i; t0 = performance.now() - (calm ? SHOTS[i].dur * 0.6 : 0); select(i); if (!running) frame(performance.now(), true); }

    function frame(now, still) {
      const s = SHOTS[shot];
      let el_ = now - t0;
      if (!still && el_ >= s.dur) { shot = (shot + 1) % SHOTS.length; t0 = now; el_ = 0; select(shot); }
      const u = clamp(el_ / SHOTS[shot].dur, 0, 1), S = SHOTS[shot];
      const a = lerp(S.a[0], S.a[1], shot === 1 ? ease(u) : u);
      setSun(a);
      const p = shotPose(shot, ease(u), camera.aspect, a);
      camera.position.set(...p.pos); camera.lookAt(...p.tgt);
      if (camera.fov !== p.fov) { camera.fov = p.fov; camera.updateProjectionMatrix(); }
      // mapa: color por generación y etiquetas
      const onMap = shot === 2;
      let total = 0;
      BLOCKS.forEach((b, i) => {
        const mw = blockMW(b, a); total += mw;
        const c = new T.Color(b.f < 0.8 ? 0xf59e0b : 0x34d399);
        heat[i].material.color.copy(c); heat[i].material.opacity = onMap ? 0.42 * clamp(u * 4, 0, 1) : 0;
        const l = labels[i];
        l.lastChild.textContent = mw.toFixed(1) + ' MW';
        l.classList.toggle('low', b.f < 0.8);
        if (onMap) { V.set(b.cx, 4, b.cz).project(camera); l.style.left = ((V.x + 1) / 2 * 100) + '%'; l.style.top = ((1 - V.y) / 2 * 100) + '%'; }
      });
      if (onMap) {
        V.copy(BLOCKS[2].inv).project(camera); alarm.style.left = ((V.x + 1) / 2 * 100) + '%'; alarm.style.top = ((1 - V.y) / 2 * 100) + '%';
        pv.textContent = total.toFixed(1) + ' MW';
        const pts = []; for (let j = 0; j <= 40; j++) { const aa = a * j / 40, v = BLOCKS.reduce((t, b) => t + blockMW(b, aa), 0); pts.push((j * 3).toFixed(1) + ',' + (34 - v / 19.5 * 32).toFixed(1)); }
        line.setAttribute('points', pts.join(' '));
      }
      clk.textContent = clock(a);
      progI.style.width = (u * 100) + '%';
      dip.style.opacity = still || calm ? 0 : String(clamp(1 - Math.min(el_, S.dur - el_) / 260, 0, 1));
      renderer.render(scene, camera);
    }
    const loop = now => { if (!running) return; frame(now); raf = requestAnimationFrame(loop); };
    const play = () => { if (running || calm) return; running = true; t0 = performance.now() - (pausedAt || 0); raf = requestAnimationFrame(loop); };
    let pausedAt = 0;
    const pause = () => { if (!running) return; running = false; cancelAnimationFrame(raf); pausedAt = performance.now() - t0; };

    select(0);
    if (calm) { go(0); return; }
    let vis = false;
    new IntersectionObserver(es => { vis = es[0].isIntersecting; vis && !document.hidden ? play() : pause(); }, { threshold: 0.2 }).observe(root);
    document.addEventListener('visibilitychange', () => (vis && !document.hidden ? play() : pause()));
    frame(performance.now(), true);
  }

  const start = () => document.querySelectorAll('.helios-demo').forEach(mount);
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
})();
