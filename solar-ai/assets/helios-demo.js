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
    { tab: 'Analysis', cap: 'Analysis · deviation of every inverter, combiner box and tracker', dur: 11000, a: [0.3, 2.85] },
    { tab: 'Vegetation', cap: 'Vegetation control · mowing run, line by line between the trackers', dur: 15000, a: [0.6, 1.9] },
    { tab: 'Inventory', cap: 'Inventory · spare parts by store, used by work orders, reordered in time', dur: 9000, a: [1.5, 1.5] },
  ];
  // Vegetación (inventado): crecimiento por bloque en 6 semanas (cm); 30 cm empieza a dar sombra al borde de los módulos
  // Vegetación (inventado): el corte se mide en líneas, una por cada pasillo entre filas de trackers (11 por bloque).
  // Una pasada (run) termina cuando están las 44 líneas de la planta; entonces empieza la siguiente.
  // l0/l1 = líneas hechas al empezar y al terminar la toma (con decimales: la máquina va a mitad de una línea).
  const LINES = 11;
  const VEG = [
    { bi: 3, l0: 11, l1: 11, machine: 'Mower M1', when: 'Mon–Tue' },
    { bi: 1, l0: 4, l1: 9.6, machine: 'Tractor T1', when: 'Wed' },
    { bi: 2, l0: 2, l1: 6.4, machine: 'Mower M2', when: 'Wed' },
    { bi: 0, l0: 0, l1: 0, machine: 'Tractor T1', when: 'Next' },
  ];
  const RUN = { n: 3, started: 'Monday', today: 'Thursday', prev: 'Run 2 took 8 days' };
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const VW = 0.6;   // parte de la toma de vegetación con las máquinas trabajando; el resto es el resumen de la pasada
  // línea k de un bloque: x del pasillo; la máquina la recorre en zigzag (pares de sur a norte, impares al revés)
  const lineX = (b, k) => b.cx - HALF_W + PITCH * (k + 1);
  const lineAt = (b, l) => {
    const k = Math.min(LINES - 1, Math.floor(l)), f = l - k, dir = k % 2 ? -1 : 1;
    return { k, f, x: lineX(b, k), z: b.cz + dir * (HALF_D - f * HALF_D * 2), dir };
  };
  // Inventario (inventado): stock inicial, mínimo y cuánto consume la orden de la toma
  const INV = [
    { part: 'Fuse 15 A gPV', store: 'Store A', stock: 6, min: 4, use: 2 },
    { part: 'IGBT module', store: 'Store A', stock: 2, min: 2, use: 1 },
    { part: 'Tracker controller', store: 'Store A', stock: 3, min: 2, use: 0 },
    { part: 'Inverter fan', store: 'Store B', stock: 5, min: 4, use: 2 },
    { part: 'PV module 550 W', store: 'Store B', stock: 18, min: 10, use: 0 },
    { part: 'MC4 connector', store: 'Store B', stock: 120, min: 50, use: 0 },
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
  // Análisis (inventado): cociente medido / esperado de cada tracker a lo largo del día.
  // Inversor 03-B parado de 11:00 a 13:00; caja de conexión 02-4 baja desde las 09:00 (strings fundidos);
  // dos trackers del bloque 04 atascados en horizontal; suciedad en las filas 1-2 del bloque 01.
  const hourOf = a => 6 + a / Math.PI * 13;
  const idealTilt = a => { const d = sunDir(a); return clamp(-Math.atan2(d.x, d.y), -MAXTILT, MAXTILT); };
  function devOf(p, a) {
    if (Math.sin(a) < 0.12) return null;                       // sin sol: sin dato
    const h = hourOf(a);
    if (p.bi === 2 && p.r >= 6 && h >= 11 && h < 13) return 0;  // inversor parado
    if (p.bi === 1 && (p.r === 6 || p.r === 7) && h >= 9) return 0.78;
    if (p.stuck) return clamp(Math.cos(idealTilt(a)) * 1.02, 0.5, 1);
    if (p.bi === 0 && p.r <= 1) return 0.93;
    return 1;
  }
  const devColor = v => v == null ? 0x5b6470 : v === 0 ? 0x7f1d1d : v < 0.85 ? 0xef4444 : v < 0.95 ? 0xf59e0b : 0x22c55e;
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
        panels.push({ x: b.cx - HALF_W + PITCH / 2 + r * PITCH, z: b.cz - 15 + s * 30, bi, r, s, stuck: bi === 3 && (r === 9 || r === 10) && s === 1 });
    });
    const pMat = new T.MeshStandardMaterial({ map: panelTexture(T), color: 0xffffff, metalness: 0.45, roughness: 0.3 });
    const pMesh = new T.InstancedMesh(new T.BoxGeometry(2.3, 0.07, SEG), pMat, panels.length);
    pMesh.castShadow = true; pMesh.receiveShadow = true;
    const aMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.1 });   // análisis: color plano por desviación
    const C = new T.Color(1, 1, 1);
    panels.forEach((_, i) => pMesh.setColorAt(i, C));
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
    const Q0 = new T.Quaternion();
    const setTilt = th => {
      Q.setFromAxisAngle(Z, th);
      panels.forEach((p, i) => { P.set(p.x, PIVOT + 0.08, p.z); M.compose(P, p.stuck ? Q0 : Q, S); pMesh.setMatrixAt(i, M); });
      pMesh.instanceMatrix.needsUpdate = true;
    };

    // casetas de inversores y subestación
    const boxMat = new T.MeshStandardMaterial({ color: 0xe3e6ea, roughness: 0.7 });
    const box = (x, z, w, h, d, mat = boxMat) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat); m.position.set(x, h / 2, z); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
    const invs = [], cbs = [];
    BLOCKS.forEach((b, bi) => {
      const z = b.cz > 0 ? 2 : -2;
      ['A', 'B'].forEach((side, j) => {
        const x = b.cx + (j ? 16.5 : -16.5), mat = boxMat.clone();
        invs.push({ id: 'INV ' + b.id + '-' + side, bi, rows: j ? [6, 11] : [0, 5], mesh: box(x, z, 4.5, 2.6, 2.4, mat), pos: new T.Vector3(x, 2.6, z) });
      });
      b.inv = invs[invs.length - 1].pos;                       // el B de cada bloque
      for (let k2 = 0; k2 < 6; k2++) {
        const x = b.cx - HALF_W + PITCH * (2 * k2 + 1), mat = new T.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.6 });
        cbs.push({ id: 'CB ' + b.id + '-' + (k2 + 1), bi, rows: [2 * k2, 2 * k2 + 1], mesh: box(x, b.cz, 1.1, 1.5, 0.8, mat), pos: new T.Vector3(x, 1.5, b.cz) });
      }
    });
    const invBase = new T.Color(0xe3e6ea), cbBase = new T.Color(0x9aa1a8);
    const meanDev = (bi, rows, a) => { let s = 0, n = 0; panels.forEach(p => { if (p.bi === bi && p.r >= rows[0] && p.r <= rows[rows.length - 1]) { const v = devOf(p, a); if (v == null) { n = -1e9; } else { s += v; n++; } } }); return n > 0 ? s / n : null; };
    let anaOn = false;
    function setAnalysis(on, a) {
      if (on !== anaOn) {
        anaOn = on; pMesh.material = on ? aMat : pMat;
        if (!on) { C.set(0xffffff); panels.forEach((_, i) => pMesh.setColorAt(i, C)); pMesh.instanceColor.needsUpdate = true;
          invs.forEach(v => { v.mesh.material.color.copy(invBase); v.mesh.material.emissive.set(0); }); cbs.forEach(c => { c.mesh.material.color.copy(cbBase); c.mesh.material.emissive.set(0); }); }
      }
      if (!on) return;
      panels.forEach((p, i) => { C.set(devColor(devOf(p, a))); pMesh.setColorAt(i, C); });
      pMesh.instanceColor.needsUpdate = true;
      [...invs, ...cbs].forEach(e => { e.dev = meanDev(e.bi, e.rows, a); const c = devColor(e.dev); e.mesh.material.color.set(c); e.mesh.material.emissive.set(c).multiplyScalar(0.35); });
    }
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
    // líneas de corte: una franja por pasillo; debajo el color de pendiente y encima el relleno de hecha
    const LW = 2.6, LL = HALF_D * 2;
    const nL = BLOCKS.length * LINES;
    const lineGeo = new T.PlaneGeometry(LW, LL).rotateX(-Math.PI / 2);
    const base = new T.InstancedMesh(lineGeo, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, fog: false }), nL);
    const fill = new T.InstancedMesh(lineGeo, new T.MeshBasicMaterial({ color: 0xffffff, fog: false }), nL);
    base.visible = fill.visible = false; base.renderOrder = 1; fill.renderOrder = 2;
    scene.add(base, fill);
    const LC = { pend: new T.Color(0xd8c48e), old: new T.Color(0x2f8f4e), today: new T.Color(0x7ee08f) };
    const SL = new T.Vector3(1, 1, 1), Q1 = new T.Quaternion();
    BLOCKS.forEach((b, bi) => { for (let k = 0; k < LINES; k++) { const i = bi * LINES + k; M.compose(P.set(lineX(b, k), 0.06, b.cz), Q1, SL.set(1, 1, 1)); base.setMatrixAt(i, M); base.setColorAt(i, LC.pend); } });
    base.instanceMatrix.needsUpdate = true; base.instanceColor.needsUpdate = true;
    // máquinas: tractor naranja y cortadora verde, con su cabina
    const mk = (color) => {
      const g = new T.Group();
      const body = new T.Mesh(new T.BoxGeometry(2.2, 1.2, 3.4), new T.MeshStandardMaterial({ color, roughness: 0.5 }));
      body.position.y = 0.9; body.castShadow = true;
      const cab = new T.Mesh(new T.BoxGeometry(1.8, 1.1, 1.6), new T.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.4 }));
      cab.position.set(0, 2, -0.5); cab.castShadow = true;
      const deck = new T.Mesh(new T.BoxGeometry(2.6, 0.3, 1.2), new T.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.6 }));
      deck.position.set(0, 0.35, 2.1);
      g.add(body, cab, deck); g.visible = false; scene.add(g); return g;
    };
    const running = VEG.filter(v => v.l1 > v.l0);
    const machines = running.map(v => ({ v, g: mk(v.machine.startsWith('Tractor') ? 0xf97316 : 0x22c55e) }));
    // u (0-1) -> líneas hechas de cada bloque; las de hoy se pintan claras y las anteriores oscuras
    function setLines(on, u) {
      base.visible = fill.visible = on; machines.forEach(m => { m.g.visible = on; });
      if (!on) return;
      VEG.forEach(v => {
        const b = BLOCKS[v.bi], l = v.l0 + (v.l1 - v.l0) * u;
        for (let k = 0; k < LINES; k++) {
          const i = v.bi * LINES + k, f = clamp(l - k, 0, 1), dir = k % 2 ? -1 : 1;
          const len = Math.max(0.001, f) * LL, z = b.cz + dir * (HALF_D - len / 2);   // el relleno crece desde donde entra la máquina
          M.compose(P.set(lineX(b, k), 0.08, z), Q1, SL.set(1, 1, Math.max(0.001, f))); fill.setMatrixAt(i, M);
          fill.setColorAt(i, k < Math.floor(v.l0) ? LC.old : LC.today);
        }
      });
      fill.instanceMatrix.needsUpdate = true; fill.instanceColor.needsUpdate = true;
      machines.forEach(m => { const pos = lineAt(BLOCKS[m.v.bi], m.v.l0 + (m.v.l1 - m.v.l0) * u); m.g.position.set(pos.x, 0, pos.z); m.g.rotation.y = pos.dir > 0 ? Math.PI : 0; });
    }
    const machinePos = () => machines.map(m => ({ v: m.v, p: new T.Vector3(m.g.position.x, 4, m.g.position.z) }));
    // almacén de repuestos: dos contenedores junto a la subestación
    const contA = new T.MeshStandardMaterial({ color: 0x3d6f8f, roughness: 0.6, metalness: 0.3 }), contB = new T.MeshStandardMaterial({ color: 0x8f5a3d, roughness: 0.6, metalness: 0.3 });
    box(-31, -108, 12, 2.6, 2.4, contA); box(-15, -108, 12, 2.6, 2.4, contB);
    const stores = { A: new T.Vector3(-31, 3.4, -108), B: new T.Vector3(-15, 3.4, -108) };
    return { scene, setSun, heat, setAnalysis, panels, invs, cbs, setLines, stores, machinePos };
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
    if (k === 4) {                           // mapa de la planta para seguir el corte del día
      const fov = 40, t = Math.tan(fov / 2 * Math.PI / 180), up = ease(clamp((u - VW) / 0.15, 0, 1));
      const h = Math.max(78 / t, 90 / (t * aspect)) * (1.08 + 0.3 * up);
      return { pos: [(4 - Math.min(u, VW) / VW * 8) * (1 - up), h, h * (0.32 - 0.2 * up) + 8], tgt: [0, 0, 8], fov };
    }
    if (k === 5) {                           // vuelta lenta alrededor de los contenedores de repuestos
      const ang = 1.2 + u * 0.5, r = (30 - u * 4) * (aspect < 1.2 ? 1.5 : 1);
      return { pos: [-23 + Math.cos(ang) * r, 11, -108 + Math.sin(ang) * r], tgt: [-23, 1, -108], fov: 50 };
    }
    if (k === 3) {
      const fov = 40, t = Math.tan(fov / 2 * Math.PI / 180), h = Math.max(78 / t, 90 / (t * aspect)) * 1.1, dz = 10;
      return { pos: [-6 + u * 12, h, h * 0.3 + dz], tgt: [0, 0, dz], fov };
    }
    // mapa casi cenital, norte arriba; en vertical la planta sube para dejar sitio al panel de abajo
    const fov = 42, t = Math.tan(fov / 2 * Math.PI / 180), h = Math.max(80 / t, 92 / (t * aspect)) * (1.06 - u * 0.05);
    const dz = 6;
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
    const { scene, setSun, heat, setAnalysis, panels, invs, cbs, setLines, stores, machinePos } = buildScene(T, small);
    const camera = new T.PerspectiveCamera(45, 16 / 9, 0.5, 2000);

    // capa HTML: pestañas, hora, rótulo, etiquetas del mapa, panel de generación
    root.classList.add('hd');
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', 'HeliOS 3D animation of an example solar plant: drone view, trackers following the sun, a map with generation by block, and an analysis view that colours every inverter, combiner box and tracker by its deviation through the day');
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
    // análisis: etiquetas de lo que se sale de lo normal y panel con conteos y la franja del día
    const stuckPos = new T.Vector3(BLOCKS[3].cx - HALF_W + PITCH / 2 + 9.5 * PITCH, 3, BLOCKS[3].cz + 15);
    const soilPos = new T.Vector3(BLOCKS[0].cx - HALF_W + PITCH, 3, BLOCKS[0].cz);
    const AL = [
      { pos: invs.find(v => v.id === 'INV 03-B').pos, text: a => { const h = hourOf(a); return h >= 11 && h < 13 ? ['INV 03-B', 'stopped', 'bad'] : null; } },
      { pos: cbs.find(c => c.id === 'CB 02-4').pos, text: a => hourOf(a) >= 9 && Math.sin(a) >= 0.12 ? ['Combiner box 02-4', '78 % · 2 strings down', 'bad'] : null },
      { pos: stuckPos, text: a => { const v = devOf({ stuck: true }, a); return v != null && v < 0.95 ? ['Trackers 04-10, 04-11', 'stuck flat · ' + Math.round(v * 100) + ' %', v < 0.85 ? 'bad' : 'warn'] : null; } },
      { pos: soilPos, text: a => Math.sin(a) >= 0.12 ? ['Rows 01-1, 01-2', 'soiling · 93 %', 'warn'] : null },
    ].map(o => { const l = el('div', 'hd-label hd-al'); l.append(el('span'), el('b')); return Object.assign(o, { l }); });
    const ana = el('div', 'hd-ana');
    const cnt = (label) => { const r = el('div', 'hd-ana-row'); const v = el('b', null, '0'); r.append(el('span', null, label), v); ana.append(r); return v; };
    ana.append(el('span', 'hd-ana-t', 'Below 85 % now'));
    const nInv = cnt('Inverters'), nCb = cnt('Combiner boxes'), nTrk = cnt('Trackers off setpoint');
    const strip = el('div', 'hd-strip'); const cells = [];
    for (let j = 0; j < 26; j++) { const c = el('i'); strip.append(c); cells.push(c); }
    const cur = el('em'); strip.append(cur);
    const leg = el('div', 'hd-leg'); [['ok', '≥ 95 %'], ['warn', '85–95 %'], ['bad', '< 85 %'], ['stop', 'stopped']].forEach(([c, t]) => { const s = el('span', c, t); leg.append(s); });
    ana.append(el('span', 'hd-ana-s', 'Plant, 06:00 → 19:00'), strip, leg, el('small', null, 'Example · made-up data'));
    const plantDev = a => { let s = 0, n = 0; panels.forEach(p => { const v = devOf(p, a); if (v != null) { s += v; n++; } }); return n ? s / n : null; };
    const cls = v => v == null ? 'na' : v === 0 ? 'stop' : v < 0.85 ? 'bad' : v < 0.95 ? 'warn' : 'ok';
    // vegetación: etiqueta por bloque y panel con barras y la orden de corte
    const vlabels = VEG.map(v => { const l = el('div', 'hd-label hd-vl'); l.append(el('span', null, 'Block ' + BLOCKS[v.bi].id), el('b')); return l; });
    const mlabels = VEG.filter(v => v.l1 > v.l0).map(v => { const l = el('div', 'hd-label hd-ml'); l.append(el('span', null, v.machine), el('b')); return l; });
    const veg = el('div', 'hd-side hd-veg');
    veg.append(el('span', 'hd-ana-t', 'Mowing run ' + RUN.n + ' · started ' + RUN.started));
    const vtot = el('div', 'hd-vtot'); const vtotB = el('b'); const vtotBar = el('i'); const vtr = el('span', 'hd-vtrack'); vtr.append(vtotBar);
    vtot.append(el('span', null, 'Lines'), vtr, vtotB); veg.append(vtot);
    const vblk = el('div', 'hd-ana-row'); const vblkB = el('b'); vblk.append(el('span', null, 'Blocks complete'), vblkB); veg.append(vblk);
    const vrows = VEG.map(v => {
      const r = el('div', 'hd-task'); const ic = el('i'); const st = el('em'); const sub = el('span');
      const txt = el('div'); txt.append(el('b', null, 'Block ' + BLOCKS[v.bi].id), sub);
      r.append(ic, txt, st); veg.append(r); return { r, st, sub, v };
    });
    const vlog = el('div', 'hd-vlog'); veg.append(vlog);
    const vleg = el('div', 'hd-leg'); [['today', 'Done today'], ['old', 'Earlier this run'], ['pend', 'To do']].forEach(([c, tx]) => vleg.append(el('span', c, tx)));
    veg.append(vleg, el('small', null, RUN.prev + ' · the next run starts when all 44 lines are done · Example · made-up data'));
    // resumen de la pasada: indicador general sobre el mapa completo
    const vsum = el('div', 'hd-side hd-vsum');
    vsum.append(el('span', 'hd-ana-t', 'Mowing run ' + RUN.n + ' · whole plant'));
    const gauge = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); gauge.setAttribute('viewBox', '0 0 120 120'); gauge.setAttribute('class', 'hd-gauge'); gauge.setAttribute('aria-hidden', 'true');
    const gBg = document.createElementNS('http://www.w3.org/2000/svg', 'circle'), gFg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    [gBg, gFg].forEach(c => { c.setAttribute('cx', 60); c.setAttribute('cy', 60); c.setAttribute('r', 50); });
    gBg.setAttribute('class', 'bg'); gFg.setAttribute('class', 'fg'); gauge.append(gBg, gFg);
    const gWrap = el('div', 'hd-gwrap'); const gPct = el('b'); const gSub = el('span'); const gTxt = el('div'); gTxt.append(gPct, gSub); gWrap.append(gauge, gTxt);
    const sLeft = el('div', 'hd-ana-row'), sLeftB = el('b'); sLeft.append(el('span', null, 'Lines left'), sLeftB);
    const sPace = el('div', 'hd-ana-row'), sPaceB = el('b'); sPace.append(el('span', null, 'Pace today'), sPaceB);
    const sEta = el('div', 'hd-ana-row'), sEtaB = el('b'); sEta.append(el('span', null, 'Run finishes'), sEtaB);
    const sBlocks = el('div', 'hd-sblocks');
    const sb = VEG.map(v => { const r = el('div'); const bar = el('i'); const tr = el('span', 'hd-vtrack'); tr.append(bar); const pc = el('b'); r.append(el('span', null, 'B' + BLOCKS[v.bi].id), tr, pc); sBlocks.append(r); return { bar, pc }; });
    vsum.append(gWrap, sLeft, sPace, sEta, sBlocks, el('small', null, 'Then run ' + (RUN.n + 1) + ' starts again from block 04 · Example · made-up data'));
    // inventario: tabla de repuestos y una orden que los consume
    const inv = el('div', 'hd-side hd-inv');
    inv.append(el('span', 'hd-ana-t', 'Spare parts · Stores A and B'));
    const tb = el('table'); const thr = el('tr'); ['Part', 'Store', 'Stock', 'Min'].forEach(h => thr.append(el('th', null, h))); tb.append(thr);
    const irows = INV.map(it => { const tr = el('tr'); const st = el('td', 'n'); tr.append(el('td', null, it.part), el('td', null, it.store), st, el('td', 'n', String(it.min))); tb.append(tr); return { tr, st, it }; });
    const iwo = el('div', 'hd-wo'); const iwoT = el('span'); iwo.append(el('b', null, 'WO-1043 used 2 × fuse 15 A · WO-1047 used 1 × IGBT, 2 × fan'), iwoT);
    inv.append(tb, iwo, el('small', null, 'Example · made-up data'));
    const slabels = Object.entries(stores).map(([k2, pos]) => { const l = el('div', 'hd-label hd-sl'); l.append(el('span', null, 'Store ' + k2), el('b', null, k2 === 'A' ? 'Electrical' : 'Mechanical')); return { l, pos }; });
    const dip = el('div', 'hd-dip');
    root.append(canvas, tabs, clk, cap, prog, ...labels, alarm, panel, ...AL.map(o => o.l), ana, ...vlabels, ...mlabels, veg, vsum, inv, ...slabels.map(s => s.l), dip);
    fallback && fallback.remove();

    let shot = 0, t0 = performance.now(), running = false, raf = 0, W = 1, H = 1, ox = 0, oy = 0;
    const sidePanel = { 2: panel, 3: ana, 4: veg, 5: inv };
    // pone una etiqueta sobre su punto 3D, dentro de la zona libre (no bajo el panel, las pestañas ni el rótulo)
    const place = (l, v) => {
      const w = l.offsetWidth || 120, h = l.offsetHeight || 30;
      const x = clamp((v.x + 1) / 2 * W, w / 2 + 8, W - ox - w / 2 - 8);
      const y = clamp((1 - v.y) / 2 * H, (W < 560 ? 40 : 52) + h / 2, H - oy - (W < 560 ? 38 : 56) - h / 2);
      l.style.left = x + 'px'; l.style.top = y + 'px';
    };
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
      root.classList.toggle('ana', i === 3);
      root.classList.toggle('veg', i === 4);
      root.classList.toggle('inv', i === 5);
    }
    function go(i) { shot = i; t0 = performance.now() - (calm ? SHOTS[i].dur * 0.6 : 0); select(i); if (!running) frame(performance.now(), true); }

    function frame(now, still) {
      const s = SHOTS[shot];
      let el_ = now - t0;
      if (!still && el_ >= s.dur) { shot = (shot + 1) % SHOTS.length; t0 = now; el_ = 0; select(shot); }
      const u = clamp(el_ / SHOTS[shot].dur, 0, 1), S = SHOTS[shot];
      const a = lerp(S.a[0], S.a[1], shot === 1 ? ease(u) : u);
      setSun(a);
      // vegetación: primero las máquinas trabajando (uw), luego el resumen de la pasada sobre el mapa completo
      const vegSum = shot === 4 && u >= VW, uw = shot === 4 ? Math.min(1, u / VW) : u;
      sidePanel[4] = vegSum ? vsum : veg; root.classList.toggle('vsum', vegSum);
      // si la toma tiene panel, la escena se centra en el espacio que queda libre (a la izquierda o arriba)
      const pEl = sidePanel[shot];
      ox = 0; oy = 0;
      if (pEl) {
        const rr = root.getBoundingClientRect(), pr = pEl.getBoundingClientRect();
        if (pr.left > rr.left + rr.width * 0.35) ox = Math.max(0, rr.right - pr.left + 4);
        else oy = Math.max(0, rr.bottom - pr.top + 4);
      }
      const p = shotPose(shot, ease(u), (W - ox) / Math.max(1, H - oy), a);
      camera.position.set(...p.pos); camera.lookAt(...p.tgt);
      if (oy) { camera.fov = 2 * Math.atan(Math.tan(p.fov / 2 * Math.PI / 180) * (H + oy) / Math.max(1, H - oy)) * 180 / Math.PI;   /* la zona libre (H - oy) abarca el ángulo de la toma */ camera.aspect = W / (H + oy); }
      else { camera.fov = p.fov; camera.aspect = (W + ox) / H; }
      if (ox || oy) camera.setViewOffset(W + ox, H + oy, ox, oy, W, H); else camera.clearViewOffset();
      camera.updateProjectionMatrix();
      cap.style.maxWidth = ox ? (W - ox - 22) + 'px' : '';   // el rótulo de abajo no pasa bajo el panel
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
        if (onMap) { V.set(b.cx, 4, b.cz).project(camera); place(l, V); }
      });
      if (onMap) {
        V.copy(BLOCKS[2].inv).project(camera); place(alarm, V);
        pv.textContent = total.toFixed(1) + ' MW';
        const pts = []; for (let j = 0; j <= 40; j++) { const aa = a * j / 40, v = BLOCKS.reduce((t, b) => t + blockMW(b, aa), 0); pts.push((j * 3).toFixed(1) + ',' + (34 - v / 19.5 * 32).toFixed(1)); }
        line.setAttribute('points', pts.join(' '));
      }
      // análisis
      const onAna = shot === 3;
      setAnalysis(onAna, a);
      if (onAna) {
        AL.forEach(o => {
          const t = o.text(a); o.l.classList.toggle('on', !!t);
          if (!t) return;
          o.l.firstChild.textContent = t[0]; o.l.lastChild.textContent = t[1]; o.l.dataset.k = t[2];
          V.copy(o.pos).project(camera); place(o.l, V);
        });
        nInv.textContent = invs.filter(v => v.dev != null && v.dev < 0.85).length + ' / ' + invs.length;
        nCb.textContent = cbs.filter(c => c.dev != null && c.dev < 0.85).length + ' / ' + cbs.length;
        const st = devOf({ stuck: true }, a); nTrk.textContent = (st != null && Math.abs(idealTilt(a)) > 5 * Math.PI / 180 ? 2 : 0) + ' / ' + panels.length;
        const hNow = hourOf(a);
        cells.forEach((c, j) => { const h = 6 + j * 0.5 + 0.25; c.className = h <= hNow ? cls(plantDev((h - 6) / 13 * Math.PI)) : ''; });
        cur.style.left = clamp((hNow - 6) / 13 * 100, 0, 100) + '%';
      }
      // vegetación: avanza el día de corte (07:00 -> 15:00) y se van completando líneas
      const onVeg = shot === 4;
      setLines(onVeg, uw);
      if (onVeg) {
        const hourAt = uu => clock(0.3 + uu * 1.8);
        let tot = 0, blocks = 0; const log = [];
        VEG.forEach((v, i) => {
          const l = v.l0 + (v.l1 - v.l0) * uw, n = Math.floor(l), fin = n >= LINES, run = v.l1 > v.l0 && !fin && !vegSum;
          tot += n; if (fin) blocks++;
          // hora a la que se terminó cada línea de hoy
          for (let k = Math.floor(v.l0); k < n; k++) { const uk = (k + 1 - v.l0) / (v.l1 - v.l0); log.push({ t: uk, txt: 'B' + BLOCKS[v.bi].id + ' · line ' + (k + 1) + ' · ' + hourAt(uk) + ' · ' + v.machine.split(' ')[1] }); }
          const s = fin ? 'done' : run ? 'run' : n > 0 ? 'run' : 'todo';
          const row = vrows[i]; row.r.dataset.s = s;
          row.st.textContent = n + ' / ' + LINES;
          row.sub.textContent = fin ? v.machine + ' · done ' + (v.l1 > v.l0 ? 'today ' + hourAt((LINES - v.l0) / (v.l1 - v.l0)) : v.when) : run ? v.machine + ' · line ' + (n + 1) + ' now' : v.when === 'Next' ? 'Next · ' + v.machine : v.machine;
          const lb = vlabels[i]; lb.dataset.s = s; lb.lastChild.textContent = vegSum ? Math.round(l / LINES * 100) + ' % · ' + n + ' / ' + LINES : n + ' / ' + LINES + ' lines';
          sb[i].bar.style.width = (l / LINES * 100) + '%'; sb[i].pc.textContent = Math.round(l / LINES * 100) + ' %';
          lb.style.display = run ? 'none' : '';     // mientras la máquina trabaja, su etiqueta ya dice el avance
          V.set(BLOCKS[v.bi].cx, 3, BLOCKS[v.bi].cz).project(camera); place(lb, V);
        });
        vtotB.textContent = tot + ' / ' + LINES * VEG.length; vtotBar.style.width = (tot / (LINES * VEG.length) * 100) + '%';
        vblkB.textContent = blocks + ' / ' + VEG.length;
        // indicador general: % de la pasada, líneas que faltan, ritmo de hoy y día estimado de término
        const all = LINES * VEG.length, pct = tot / all, today = VEG.reduce((s2, v) => s2 + (v.l1 - v.l0), 0);
        gFg.style.strokeDashoffset = String(314.16 * (1 - pct));
        gPct.textContent = Math.round(pct * 100) + ' %'; gSub.textContent = tot + ' of ' + all + ' lines';
        sLeftB.textContent = String(all - tot);
        sPaceB.textContent = today.toFixed(1) + ' lines / day';
        const daysLeft = Math.ceil((all - tot) / Math.max(1, today));
        sEtaB.textContent = DAYS[(DAYS.indexOf(RUN.today) + daysLeft) % 7] + ' (' + daysLeft + (daysLeft === 1 ? ' day)' : ' days)');
        log.sort((x, y) => y.t - x.t);
        vlog.textContent = ''; log.slice(0, 2).forEach(e => vlog.append(el('span', null, '✓ ' + e.txt)));
        machinePos().forEach((m, i) => {
          const l = mlabels[i], ll = m.v.l0 + (m.v.l1 - m.v.l0) * uw;
          l.style.display = vegSum ? 'none' : '';
          l.lastChild.textContent = 'Line ' + Math.min(LINES, Math.floor(ll) + 1) + ' · ' + Math.round((ll % 1) * 100) + ' %';
          V.copy(m.p).project(camera); place(l, V);
        });
      }
      // inventario: la orden consume repuestos a mitad de la toma
      const onInv = shot === 5;
      if (onInv) {
        const used = u > 0.4;
        irows.forEach(r => {
          const n = r.it.stock - (used ? r.it.use : 0), lowS = n <= r.it.min;
          r.st.textContent = String(n); r.tr.classList.toggle('used', used && r.it.use > 0); r.tr.classList.toggle('low', lowS);
        });
        iwo.classList.toggle('on', used);
        iwoT.textContent = u > 0.7 ? 'Reorder suggested: IGBT module, inverter fan, fuse 15 A' : 'Stock updated on close';
        slabels.forEach(s => { V.copy(s.pos).project(camera); place(s.l, V); });
      }
      clk.textContent = onVeg ? (vegSum ? 'Run ' + RUN.n : clock(0.3 + uw * 1.8)) : clock(a);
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
