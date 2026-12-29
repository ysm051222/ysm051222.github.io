(() => {
  const toggle = document.getElementById('theme-toggle');
  const media = matchMedia('(prefers-color-scheme: dark)');
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const dark = theme === 'dark';
    toggle.textContent = dark ? 'Light mode' : 'Dark mode';
    toggle.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    themeMeta?.setAttribute('content', dark ? '#1c1d1b' : '#faf9f6');
  }
  applyTheme(document.documentElement.dataset.theme || 'light');
  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(theme);
    try { localStorage.setItem('theme', theme); } catch (_) {}
  });
  media.addEventListener?.('change', event => {
    try { if (localStorage.getItem('theme')) return; } catch (_) {}
    applyTheme(event.matches ? 'dark' : 'light');
  });

  const navLinks = [...document.querySelectorAll('.site-nav a[href^="#"]')];
  const navSections = navLinks.map(link => document.getElementById(link.hash.slice(1)));
  let navFrame = 0;
  function updateNavigation() {
    navFrame = 0;
    const readingLine = Math.min(160, window.innerHeight * .25);
    let current = 0;
    navSections.forEach((section, i) => {
      if (section && section.getBoundingClientRect().top <= readingLine) current = i;
    });
    const bottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 3;
    if (bottom && window.scrollY > 0) {
      const target = navSections.findIndex(section => section && '#' + section.id === location.hash);
      const rect = navSections[target]?.getBoundingClientRect();
      current = rect && rect.top >= -8 && rect.top < window.innerHeight ? target : navSections.length - 1;
    }
    navLinks.forEach((link, i) => {
      if (i === current) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
  function queueNavigation() {
    if (!navFrame) navFrame = requestAnimationFrame(updateNavigation);
  }
  window.addEventListener('scroll', queueNavigation, { passive: true });
  window.addEventListener('resize', queueNavigation);
  window.addEventListener('hashchange', queueNavigation);
  window.addEventListener('pageshow', queueNavigation);
  updateNavigation();
  requestAnimationFrame(() => document.documentElement.classList.add('ui-ready'));

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const motionButton = document.getElementById('graph-motion');
  const resetButton = document.getElementById('graph-reset');
  const hint = document.getElementById('graph-hint');
  let motion = !reducedMotion.matches;
  const controllers = [];

  document.querySelectorAll('.interest-graph').forEach(graph => {
    const compact = graph.classList.contains('graph-compact');
    const { width, height } = graph.viewBox.baseVal;
    const nodes = [...graph.querySelectorAll('.node')].map((el, i) => {
      const dot = el.querySelector('.node-dot');
      const x = +dot.getAttribute('cx'), y = +dot.getAttribute('cy');
      return { el, key: el.dataset.node, x, y, ax: x, ay: y, vx: 0, vy: 0,
        phase: i * 2.399963, box: null };
    });
    const byKey = new Map(nodes.map(n => [n.key, n]));
    const edges = [...graph.querySelectorAll('.edge')].map(el => ({
      el, a: byKey.get(el.dataset.from), b: byKey.get(el.dataset.to)
    }));
    let hovered = null, focused = null, drag = null, suppressClick = null;
    let frame = 0, last = 0, time = 0, inView = true;
    const visible = () => graph.getBoundingClientRect().width > 0;
    const clamp = (x, min, max) => Math.max(min, Math.min(max, x));

    function measure() {
      if (!visible()) return;
      nodes.forEach(n => {
        const b = n.el.querySelector('text').getBBox();
        n.box = { l: Math.min(-7, b.x - n.ax) - 3, r: Math.max(7, b.x + b.width - n.ax) + 3,
          t: Math.min(-7, b.y - n.ay) - 3, b: Math.max(7, b.y + b.height - n.ay) + 3 };
      });
    }
    function bound(n) {
      const b = n.box || { l: -10, r: 10, t: -10, b: 10 };
      const x = clamp(n.x, 3 - b.l, width - 3 - b.r);
      const y = clamp(n.y, 3 - b.t, height - 3 - b.b);
      if (x !== n.x) n.vx = 0;
      if (y !== n.y) n.vy = 0;
      n.x = x; n.y = y;
    }
    function render() {
      nodes.forEach(n => n.el.setAttribute('transform', `translate(${(n.x - n.ax).toFixed(2)} ${(n.y - n.ay).toFixed(2)})`));
      edges.forEach(({el, a, b}) => {
        el.setAttribute('x1', a.x.toFixed(2)); el.setAttribute('y1', a.y.toFixed(2));
        el.setAttribute('x2', b.x.toFixed(2)); el.setAttribute('y2', b.y.toFixed(2));
      });
    }
    function highlight() {
      const key = (drag?.moved && drag.node.key) || hovered || focused;
      const neighbours = new Set(key ? [key] : []);
      edges.forEach(({el, a, b}) => {
        const incident = key && (a.key === key || b.key === key);
        el.classList.toggle('is-active', Boolean(incident));
        el.classList.toggle('is-muted', Boolean(key && !incident));
        if (incident) { neighbours.add(a.key); neighbours.add(b.key); }
      });
      nodes.forEach(({el, key: k}) => {
        el.classList.toggle('is-active', k === key);
        el.classList.toggle('is-muted', Boolean(key && !neighbours.has(k)));
      });
    }
    function tick(now) {
      frame = 0;
      if (!motion || !inView || document.hidden || !visible()) { last = 0; return; }
      const dt = last ? Math.min((now - last) / 1000, .032) : 1/60;
      last = now; time += dt;
      const amplitude = compact ? 7 : 12;
      const pinned = drag?.moved ? drag.node : null;
      nodes.forEach(n => {
        n.fx = (n.ax + amplitude * Math.sin(time * .60 + n.phase) - n.x) * 9;
        n.fy = (n.ay + amplitude * .72 * Math.sin(time * .48 + n.phase * 1.31) - n.y) * 9;
      });
      edges.forEach(({a, b}) => {
        const dx = (b.x - a.x) - (b.ax - a.ax);
        const dy = (b.y - a.y) - (b.ay - a.ay);
        const k = 5;
        a.fx += dx * k; a.fy += dy * k;
        b.fx -= dx * k; b.fy -= dy * k;
      });
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        if (!a.box || !b.box) continue;
        const al = a.x + a.box.l, ar = a.x + a.box.r, at = a.y + a.box.t, ab = a.y + a.box.b;
        const bl = b.x + b.box.l, br = b.x + b.box.r, bt = b.y + b.box.t, bb = b.y + b.box.b;
        const ox = Math.min(ar, br) - Math.max(al, bl) + 3;
        const oy = Math.min(ab, bb) - Math.max(at, bt) + 3;
        if (ox > 0 && oy > 0) {
          if (ox < oy) { const f = (al + ar < bl + br ? -1 : 1) * ox * 25; a.fx += f; b.fx -= f; }
          else { const f = (at + ab < bt + bb ? -1 : 1) * oy * 25; a.fy += f; b.fy -= f; }
        }
      }
      const damping = Math.exp(-6.5 * dt);
      nodes.forEach(n => {
        if (n !== pinned) {
          n.vx = (n.vx + n.fx * dt) * damping; n.vy = (n.vy + n.fy * dt) * damping;
          n.x += n.vx * dt; n.y += n.vy * dt; bound(n);
        }
      });
      render(); frame = requestAnimationFrame(tick);
    }
    function sync() {
      if (motion && inView && !document.hidden && visible()) {
        if (!frame) { measure(); last = 0; frame = requestAnimationFrame(tick); }
      } else if (frame) { cancelAnimationFrame(frame); frame = 0; last = 0; }
    }
    function point(event) {
      const matrix = graph.getScreenCTM();
      return matrix ? new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()) : null;
    }
    function move(event) {
      if (!drag || drag.id !== event.pointerId) return;
      if (!drag.moved && Math.hypot(event.clientX - drag.sx, event.clientY - drag.sy) < 6) return;
      const p = point(event); if (!p) return;
      if (!drag.moved) {
        drag.moved = true;
        graph.classList.add('is-dragging');
        try { drag.node.el.setPointerCapture(event.pointerId); } catch (_) {}
        highlight();
      }
      event.preventDefault();
      const n = drag.node;
      n.x = p.x + drag.ox; n.y = p.y + drag.oy; n.vx = 0; n.vy = 0;
      bound(n); render();
    }
    function end(event) {
      if (!drag || drag.id !== event.pointerId) return;
      if (drag.moved) suppressClick = drag.node;
      try { if (drag.node.el.hasPointerCapture(event.pointerId)) drag.node.el.releasePointerCapture(event.pointerId); } catch (_) {}
      drag = null; graph.classList.remove('is-dragging'); highlight();
    }
    nodes.forEach(n => {
      const el = n.el;
      el.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') { hovered = n.key; highlight(); } });
      el.addEventListener('pointerleave', () => { if (hovered === n.key) hovered = null; highlight(); });
      el.addEventListener('focus', () => { focused = n.key; highlight(); });
      el.addEventListener('blur', () => { if (focused === n.key) focused = null; highlight(); });
      el.addEventListener('dragstart', event => event.preventDefault());
      el.addEventListener('pointerdown', event => {
        if (event.button !== 0 || !event.isPrimary || drag) return;
        suppressClick = null; measure();
        const p = point(event); if (!p) return;
        drag = { id: event.pointerId, node: n, sx: event.clientX, sy: event.clientY,
          ox: n.x - p.x, oy: n.y - p.y, moved: false };
      });
      el.addEventListener('click', event => {
        if (suppressClick === n && event.detail !== 0) { event.preventDefault(); event.stopPropagation(); }
        suppressClick = null;
      });
    });
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    graph.addEventListener('lostpointercapture', end);
    window.addEventListener('blur', () => {
      if (drag) end({ pointerId: drag.id });
      hovered = null; highlight();
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(entries => { inView = entries[0].isIntersecting; sync(); }).observe(graph);
    }
    window.addEventListener('resize', () => { if (visible()) measure(); sync(); });
    document.addEventListener('visibilitychange', sync);
    controllers.push({ sync, reset() {
      time = 0; last = 0;
      nodes.forEach(n => { n.x = n.ax; n.y = n.ay; n.vx = n.vy = 0; });
      render();
    } });
    sync();
  });
  function updateMotion() {
    motionButton.textContent = motion ? 'Pause' : 'Resume';
    hint.textContent = 'Drag and click!';
    controllers.forEach(c => c.sync());
  }
  motionButton.hidden = resetButton.hidden = false;
  motionButton.addEventListener('click', () => { motion = !motion; updateMotion(); });
  resetButton.addEventListener('click', () => controllers.forEach(c => c.reset()));
  reducedMotion.addEventListener?.('change', event => { motion = !event.matches; updateMotion(); });
  updateMotion();
})();
