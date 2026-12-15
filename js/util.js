/* Общие мелочи: экранирование, склонение, время, иконки. */
(function () {
  var Z = (window.Z = window.Z || {});

  Z.$ = function (sel, root) { return (root || document).querySelector(sel); };
  Z.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  Z.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ENT[c]; }); };

  /* plural(5, ['квартира','квартиры','квартир']) */
  Z.plural = function (n, f) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return f[2];
    if (b > 1 && b < 5) return f[1];
    if (b === 1) return f[0];
    return f[2];
  };
  Z.pl = function (n, f) { return n + ' ' + Z.plural(n, f); };

  Z.time = function (iso) {
    return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  };
  Z.ago = function (iso) {
    var m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (m < 60) return m + ' мин назад';
    var h = Math.floor(m / 60), r = m % 60;
    if (h < 24) return h + ' ч' + (r ? ' ' + r + ' мин' : '') + ' назад';
    return Math.floor(h / 24) + ' дн назад';
  };
  Z.pct = function (p) { return Math.round(p * 100) + '%'; };

  var ICONS = {
    snow: '<path d="M12 3v18M4.6 7.5l14.8 9M19.4 7.5l-14.8 9"/><path d="M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5M3.5 10.8l3.4-.4-.9-3.3M20.5 13.2l-3.4.4.9 3.3M3.5 13.2l3.4.4-.9 3.3M20.5 10.8l-3.4-.4.9-3.3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.1L3.5 17.2a1.8 1.8 0 0 0 2.6 2.6l5.8-5.8a4 4 0 0 0 5.1-5.4l-2.7 2.7-2.4-.7-.7-2.4z"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    warn: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.1"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    dot: '<circle cx="12" cy="12" r="3"/>'
  };
  Z.icon = function (name, size) {
    size = size || 16;
    return '<svg class="ic" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICONS[name] || '') + '</svg>';
  };

  var toastTimer;
  Z.toast = function (msg) {
    var el = Z.$('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 3600);
  };
})();
