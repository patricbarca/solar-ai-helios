/* Asistente de presupuesto de SolarAI: una conversación guiada (sin IA ni servidor propio) que pregunta
   qué necesita, el tamaño y el lugar de la planta, nombre y correo, muestra un resumen y lo envía por FormSubmit
   a hello@solarai.com.au (el mismo destino que el formulario anterior).
   Aparece como un círculo de chat abajo a la derecha en todas las páginas; los botones «Request a quote»
   (enlaces a #contact) lo abren, y ?product=apollo en el enlace o en la página salta la primera pregunta. */
(() => {
  'use strict';
  const PRODUCTS = [['analysis', 'Data analysis'], ['termosolar', 'TermoSolar'], ['apollo', 'Apollo'], ['helios', 'HeliOS'], ['all', 'Not sure yet']];
  const SIZES = ['Under 50 MW', '50–150 MW', 'Over 150 MW', 'Several plants'];
  const ASK_BY = {
    analysis: 'Great. Data analysis it is: we find where the plant loses energy and what it costs.',
    termosolar: 'Great. TermoSolar: we find hotspots and bypass-diode faults from your drone\'s thermal photos.',
    apollo: 'Great. Apollo: the AI agent that turns alarms into work orders for your team.',
    helios: 'Great. HeliOS: the whole plant in 3D, with alarms, work orders and the field app.',
    all: 'No problem. We\'ll suggest what fits once we know a bit about the plant.',
  };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(r => setTimeout(r, calm ? 0 : ms));
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const okEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

  const ENDPOINT = 'https://formsubmit.co/ajax/hello@solarai.com.au';
  function mount(root, onClose) {
    const endpoint = ENDPOINT;
    root.textContent = '';
    const head = el('div', 'qc-head');
    const who = el('div', 'qc-who'); who.append(el('i', 'qc-av'), (() => { const d = el('div'); d.append(el('b', null, 'SolarAI assistant'), el('span', 'qc-on', 'Online · replies in seconds')); return d; })());
    const x = el('button', 'qc-x'); x.type = 'button'; x.setAttribute('aria-label', 'Close chat');
    x.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    x.addEventListener('click', onClose);
    head.append(who, x);
    const log = el('div', 'qc-log'); log.setAttribute('role', 'log'); log.setAttribute('aria-live', 'polite');
    const chips = el('div', 'qc-chips');
    const form = el('form', 'qc-input'); form.noValidate = true;
    const input = el('input'); input.type = 'text'; input.setAttribute('aria-label', 'Your answer'); input.autocomplete = 'off';
    const send = el('button', 'qc-send'); send.type = 'submit'; send.setAttribute('aria-label', 'Send');
    send.innerHTML = '<svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    form.append(input, send);
    root.append(head, log, chips, form);

    const data = { interest: '', size: '', location: '', message: '', name: '', email: '' };
    let resolver = null;

    const scroll = () => { log.scrollTop = log.scrollHeight; };
    async function bot(text) {
      const typing = el('div', 'qc-msg bot typing'); typing.append(el('i'), el('i'), el('i')); log.append(typing); scroll();
      await wait(Math.min(900, 300 + text.length * 8));
      typing.remove(); const m = el('div', 'qc-msg bot', text); log.append(m); scroll(); return m;
    }
    const me = text => { const m = el('div', 'qc-msg me', text); log.append(m); scroll(); };

    // espera una respuesta: botones, texto libre o ambos
    function ask({ options = [], placeholder = 'Type your answer…', type = 'text', free = true, skip = false } = {}) {
      chips.textContent = '';
      options.forEach(([val, label]) => { const b = el('button', 'qc-chip', label); b.type = 'button'; b.addEventListener('click', () => answer(val, label)); chips.append(b); });
      if (skip) { const b = el('button', 'qc-chip ghost', 'Skip'); b.type = 'button'; b.addEventListener('click', () => answer('', 'Skip')); chips.append(b); }
      form.classList.toggle('off', !free); input.disabled = !free; send.disabled = !free;
      input.type = type; input.placeholder = placeholder; input.value = '';
      if (free && matchMedia('(hover: hover)').matches && root.dataset.started) input.focus({ preventScroll: true });
      return new Promise(r => { resolver = r; });
    }
    function answer(val, label) {
      if (!resolver) return;
      const r = resolver; resolver = null; chips.textContent = ''; me(label); r(val);
    }
    form.addEventListener('submit', e => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v || !resolver) return;
      answer(v, v);
    });

    let preset = '';
    async function run() {
      log.textContent = ''; Object.keys(data).forEach(k => data[k] = '');
      const want = preset; preset = '';
      await bot('Hi! I\'m the SolarAI assistant. I\'ll take a few details and send them to our team.');
      if (want && PRODUCTS.some(p => p[0] === want) && want !== 'all') {
        data.interest = want;
        await bot('You\'re asking about ' + PRODUCTS.find(p => p[0] === want)[1] + '. ' + ASK_BY[want].replace(/^Great\. [^:]+: /, '').replace(/^./, c => c.toUpperCase()));
      } else {
        await bot('What can we help you with?');
        data.interest = await ask({ options: PRODUCTS, free: false });
        await bot(ASK_BY[data.interest]);
      }
      await bot('How big is the plant?');
      data.size = await ask({ options: SIZES.map(s => [s, s]), placeholder: 'Or type it, e.g. 120 MW', skip: true });
      await bot('Where is it? A town or region is enough.');
      data.location = await ask({ placeholder: 'e.g. Mildura, Victoria', skip: true });
      await bot('Anything we should know? A problem you\'re seeing, a deadline, the data you have…');
      data.message = await ask({ placeholder: 'Tell us in a sentence or two', skip: true });
      await bot('Thanks. What\'s your name?');
      data.name = await ask({ placeholder: 'Your name' });
      await bot('And your work email, so we can reply?');
      for (;;) {
        const v = await ask({ placeholder: 'name@company.com', type: 'email' });
        if (okEmail(v)) { data.email = v; break; }
        await bot('That email doesn\'t look right: it needs an @ and a domain. Try again?');
      }
      await summary();
    }

    async function summary() {
      const label = PRODUCTS.find(p => p[0] === data.interest)?.[1] || data.interest;
      const m = await bot('Here\'s what I\'ll send to the team:');
      const dl = el('dl', 'qc-sum');
      [['Interested in', label], ['Plant size', data.size || '—'], ['Location', data.location || '—'], ['Notes', data.message || '—'], ['Name', data.name], ['Email', data.email]]
        .forEach(([k, v]) => dl.append(el('dt', null, k), el('dd', null, v)));
      m.append(dl); scroll();
      const go = await ask({ options: [['send', 'Send it'], ['restart', 'Start again']], free: false });
      if (go === 'restart') { run(); return; }
      await submit();
    }

    async function submit() {
      const sending = await bot('Sending…');
      const fd = new FormData();
      fd.append('_subject', 'New SolarAI quote request (chat): ' + (PRODUCTS.find(p => p[0] === data.interest)?.[1] || data.interest));
      fd.append('_template', 'table');
      fd.append('name', data.name); fd.append('email', data.email); fd.append('interest', data.interest);
      fd.append('plant_size', data.size || '-'); fd.append('location', data.location || '-'); fd.append('message', data.message || '-');
      fd.append('source', 'Website chat assistant');
      try {
        const r = await fetch(endpoint, { method: 'POST', headers: { Accept: 'application/json' }, body: fd });
        const res = await r.json().catch(() => ({}));
        if (!r.ok || String(res.success) === 'false') throw new Error(res.message || r.status);   // FormSubmit responde 200 con success "false" si falla
        sending.remove();
        await bot('Done, ' + data.name.split(' ')[0] + '. The team has your details and will reply to ' + data.email + ' within 2 business days.');
        const again = await ask({ options: [['restart', 'Start a new request']], free: false });
        if (again === 'restart') run();
      } catch {
        sending.remove();
        await bot('I couldn\'t send it just now. You can try again, or email hello@solarai.com.au.');
        const retry = await ask({ options: [['send', 'Try again'], ['restart', 'Start again']], free: false });
        if (retry === 'send') submit(); else run();
      }
    }

    root.dataset.started = '1';
    let begun = false;
    // abre el chat: la primera vez empieza la conversación; con producto nuevo, la reinicia con ese producto
    return {
      begin(product) {
        if (!begun) { begun = true; preset = product || ''; run(); }
        else if (product && product !== data.interest && !resolver?.busy) { preset = product; run(); }
        setTimeout(() => (input.disabled ? chips.querySelector('button') : input)?.focus({ preventScroll: true }), 350);
      },
    };
  }
  // círculo de webchat: botón flotante + ventana
  function widget() {
    const fab = el('button', 'qc-fab'); fab.type = 'button'; fab.setAttribute('aria-label', 'Chat with the SolarAI assistant'); fab.setAttribute('aria-expanded', 'false');
    fab.innerHTML = '<svg class="ic-chat" width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6c-.5.4-1.3.1-1.3-.6V16A2.5 2.5 0 0 1 4 13.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="8.5" cy="9.5" r="1.1" fill="currentColor"/><circle cx="12" cy="9.5" r="1.1" fill="currentColor"/><circle cx="15.5" cy="9.5" r="1.1" fill="currentColor"/></svg><svg class="ic-x" width="22" height="22" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    const tease = el('button', 'qc-tease'); tease.type = 'button';
    tease.append(el('span', null, 'Need a quote? I can help.'));
    const pop = el('div', 'qc-pop'); pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'SolarAI assistant'); pop.hidden = true;
    const box = el('div', 'qchat'); pop.append(box);
    document.body.append(pop, tease, fab);
    const close = () => { pop.hidden = true; document.documentElement.classList.remove('qc-open'); fab.setAttribute('aria-expanded', 'false'); fab.focus({ preventScroll: true }); };
    const api = mount(box, close);
    const open = product => {
      tease.remove();
      pop.hidden = false; document.documentElement.classList.add('qc-open'); fab.setAttribute('aria-expanded', 'true');
      api.begin(product);
    };
    fab.addEventListener('click', () => (pop.hidden ? open('') : close()));
    tease.addEventListener('click', () => open(''));
    addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) close(); });
    // los botones «Request a quote» abren el chat en vez de ir a un formulario
    document.addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('a[href*="#contact"]');
      if (!a) return;
      e.preventDefault();
      open(new URL(a.href, location.href).searchParams.get('product') || '');
    });
    // llegó con ?product=…#contact (enlaces antiguos o compartidos): abre directo
    const q = new URLSearchParams(location.search).get('product');
    if (location.hash === '#contact') open(q || '');
    // la burbuja aparece un rato y se va sola, para no tapar la página
    else setTimeout(() => { if (pop.hidden && document.body.contains(tease)) { tease.classList.add('on'); setTimeout(() => tease.classList.remove('on'), 7000); } }, 6000);
  }
  const start = widget;
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
})();
