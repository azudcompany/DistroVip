/* Animaciones del panel: entrada de secciones, números que cuentan y paneles con resorte.
   panel.js llama a PFX.section() al cambiar de sección, PFX.after() después de cada render
   y PFX.overlay() después de dibujar un panel lateral o ventana. */
(function () {
  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var ENTER_MS = 1700, COUNT_MS = 1100;

  /* Resorte (tensión 170, fricción 24) como curva CSS linear() */
  try {
    if (CSS.supports('transition-timing-function', 'linear(0, 1)')) {
      var x = 0, v = 0, t = 0, dt = 1 / 240, pts = [0];
      while (t < 4) { for (var k = 0; k < 4; k++) { var a = 170 * (1 - x) - 24 * v; v += a * dt; x += v * dt; t += dt; } pts.push(+x.toFixed(4)); if (t > .25 && Math.abs(1 - x) < .0015 && Math.abs(v) < .02) break; }
      pts[pts.length - 1] = 1;
      root.style.setProperty('--spring', 'linear(' + pts.join(',') + ')');
      root.style.setProperty('--spring-dur', Math.round(t * 1000) + 'ms');
    }
  } catch (e) {}

  var enterAt = performance.now(), ovKey = '', ovAt = 0, countToken = 0;
  var ARS = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
  var easeOut = function (p) { return 1 - Math.pow(1 - p, 3); };

  function countUp(els, t0) {
    var my = ++countToken;
    var items = els.map(function (el, i) {
      var txt = el.textContent.trim();
      var isMoney = /\$/.test(txt);
      if (!isMoney && !/^[\d.]+$/.test(txt)) return null;
      var n = parseInt(txt.replace(/[^\d-]/g, ''), 10);
      if (isNaN(n) || Math.abs(n) < 2) return null;
      return { el: el, n: n, money: isMoney, delay: 200 + i * 70 };
    }).filter(Boolean);
    if (!items.length) return;
    function step(now) {
      if (my !== countToken) return;
      var done = true;
      items.forEach(function (it) {
        var p = Math.min(1, Math.max(0, (now - t0 - it.delay) / COUNT_MS));
        if (p < 1) done = false;
        var val = Math.round(it.n * easeOut(p));
        it.el.textContent = it.money ? ARS.format(val).replace(/\s/g, ' ') : String(val);
      });
      if (!done) requestAnimationFrame(step);
    }
    step(performance.now());
  }

  window.PFX = {
    section: function () { enterAt = performance.now(); },
    after: function (app) {
      var main = app.querySelector('.main');
      if (!main || reduce) return;
      var el = performance.now() - enterAt;
      if (el > ENTER_MS) { main.classList.remove('enter'); return; }
      main.style.setProperty('--t', el.toFixed(0) + 'ms');
      Array.prototype.forEach.call(main.children, function (c, i) { c.style.setProperty('--k', i); });
      main.querySelectorAll('.kpis, .pipeline').forEach(function (g) {
        Array.prototype.forEach.call(g.children, function (c, i) { c.style.setProperty('--j', i); });
      });
      main.querySelectorAll('tbody').forEach(function (tb) {
        Array.prototype.forEach.call(tb.children, function (r, i) { r.style.setProperty('--r', Math.min(i, 16)); });
      });
      main.classList.add('enter');
      if (el < COUNT_MS) countUp(Array.prototype.slice.call(main.querySelectorAll('.kpi .v, .pipe .n')), enterAt);
    },
    overlay: function (box, key) {
      if (!key) { ovKey = ''; return; }
      if (key !== ovKey) { ovKey = key; ovAt = performance.now(); }
      var el = performance.now() - ovAt;
      var d = box.querySelector('.drawer, .modal'), s = box.querySelector('.scrim');
      [d, s].forEach(function (n) { if (n) n.style.animationDelay = (-el).toFixed(0) + 'ms'; });
      var b = box.querySelector('.drawer-b');
      if (b) {
        b.style.setProperty('--t', el.toFixed(0) + 'ms');
        Array.prototype.forEach.call(b.children, function (c, i) { c.style.setProperty('--k', Math.min(i, 10)); });
        if (el > 1400) Array.prototype.forEach.call(b.children, function (c) { c.style.animation = 'none'; });
      }
    },
  };
})();
