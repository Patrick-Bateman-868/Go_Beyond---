/* Слой движения диспетчерской на GSAP. Каждое движение показывает изменение данных, а не украшает:
   · вход один раз при загрузке: шапка, колонки, сцена;
   · смена инцидента: сцена приходит снизу на 10px, шкалы вероятностей вырастают до своего значения;
   · цифры воронки (сообщения → квартиры → инциденты) досчитывают от старого значения к новому.
   При prefers-reduced-motion всё стоит на месте и сразу показывает итог. Без GSAP страница работает как есть. */
(function () {
  var Z = window.Z = window.Z || {};
  var g = window.gsap;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var on = function () { return !!g && !reduce.matches; };
  var prev = [];
  var booted = false;

  if (g) g.defaults({ ease: 'power3.out', duration: 0.5 });

  function boot() {
    if (booted || !on()) { booted = true; return; }
    booted = true;
    var tl = g.timeline({ defaults: { ease: 'expo.out', duration: 0.9 } });
    tl.from('.topbar', { autoAlpha: 0, y: -8, duration: 0.6, clearProps: 'all' })
      .from('.rail-left', { autoAlpha: 0, x: -12, clearProps: 'all' }, '<0.1')
      .from('.rail-right', { autoAlpha: 0, x: 12, clearProps: 'all' }, '<');
  }

  function stage(root) {
    if (!on() || !root) return;
    var parts = root.querySelectorAll('.inc-head, .banner, .xray-wrap, .card');
    g.from(parts, { autoAlpha: 0, y: 10, duration: 0.45, stagger: 0.04, clearProps: 'opacity,visibility,transform' });
    g.from(root.querySelectorAll('.hyp-bar'), { scaleX: 0, duration: 0.8, ease: 'expo.out', stagger: 0.05, delay: 0.15, clearProps: 'transform' });
    g.from(root.querySelectorAll('.dx-conf b'), { autoAlpha: 0, y: 6, duration: 0.5, delay: 0.2, clearProps: 'all' });
  }

  function kpis() {
    var els = Array.prototype.slice.call(document.querySelectorAll('#kpis li b'));
    els.forEach(function (b, i) {
      var node = b.firstChild;
      if (!node || node.nodeType !== 3) return;
      var to = parseInt(node.nodeValue, 10);
      var from = prev[i];
      prev[i] = to;
      if (!on() || isNaN(to) || from == null || from === to) return;
      var o = { v: from };
      g.to(o, { v: to, duration: 0.8, ease: 'power2.out', onUpdate: function () { node.nodeValue = String(Math.round(o.v)); } });
      g.fromTo(b, { color: 'var(--accent-text)' }, { color: '', duration: 1.2, ease: 'power1.out', clearProps: 'color' });
    });
  }

  function listIn(root) {
    if (!on() || !root) return;
    g.from(root.querySelectorAll('.inc'), { autoAlpha: 0, x: -8, duration: 0.4, stagger: 0.035, clearProps: 'all' });
  }

  Z.motion = { boot: boot, stage: stage, kpis: kpis, listIn: listIn, enabled: on };
})();
