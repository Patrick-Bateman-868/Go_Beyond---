/* Общие мелочи: экранирование, склонение, время, иконки, тост. Основа — js/util.js фронтенда команды. */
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
  Z.pl = function (n, f) { return n + ' ' + Z.plural(n, f); };
  Z.F = {
    msg: ['сообщение', 'сообщения', 'сообщений'],
    apt: ['квартира', 'квартиры', 'квартир'],
    inc: ['инцидент', 'инцидента', 'инцидентов'],
    house: ['дом', 'дома', 'домов'],
    q: ['вопрос', 'вопроса', 'вопросов']
  };

  /* Время показываем по Атырау (UTC+5), как у диспетчера */
  Z.time = function (iso) {
    return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Atyrau' });
  };
  Z.pct = function (p) { return Math.round((p || 0) * 100) + '%'; };
  Z.short = function (label) { return String(label || '').replace(/^ул\.\s*/, ''); };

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
    play: '<path d="M7 5v14l12-7z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4h4"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
    gauge: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="m12 17 4-6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    drop: '<path d="M12 3.5c3 4 6 7.3 6 10.5a6 6 0 0 1-12 0c0-3.2 3-6.5 6-10.5z"/>',
    split: '<path d="M6 4v5a4 4 0 0 0 4 4h4a4 4 0 0 1 4 4v3"/><path d="M18 4v5a4 4 0 0 1-4 4"/><path d="m15 7 3-3 3 3M3 7l3-3 3 3"/>',
    loop: '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
    child: '<circle cx="12" cy="5.5" r="2.5"/><path d="M12 8v7M8 11h8M9.5 21l2.5-6 2.5 6"/>',
    therm: '<path d="M10 4a2 2 0 1 1 4 0v10.5a4 4 0 1 1-4 0z"/><path d="M12 9v7"/>',
    gas: '<path d="M12 3c2 3 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.5 2 1.5 3 3 3-1-3 0-5.5 0-7.5z"/>',
    sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
    ruler: '<path d="M3 17 17 3l4 4L7 21z"/><path d="m7 13 2 2M10 10l2 2M13 7l2 2"/>',
    inbox: '<path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5 5h14l2 8v6H3v-6z"/>',
    dot: '<circle cx="12" cy="12" r="3"/>'
  };
  Z.icon = function (name, size) {
    size = size || 16;
    return '<svg class="ic" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICONS[name] || '') + '</svg>';
  };

  var toastTimer;
  Z.toast = function (msg, ms) {
    var el = Z.$('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, ms || 3800);
  };

  /* Кнопка «в работе»: подпись меняется, повторный клик не проходит */
  Z.busy = function (btn, label) {
    if (!btn) return function () {};
    var old = btn.innerHTML;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.innerHTML = '<span class="spin" aria-hidden="true"></span>' + (label ? '<span>' + Z.esc(label) + '</span>' : '');
    return function () { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.innerHTML = old; };
  };
  /* Квартиры инцидента: сообщения без номера квартиры и без телефона не выдаём за отдельные квартиры */
  Z.aptCount = function (inc, S) {
    var n = 0, u = 0;
    inc.households.forEach(function (k) { var h = S.households[k]; if (h && h.unnumbered) u++; else n++; });
    return { n: n, u: u, text: n ? Z.pl(n, ['кв.', 'кв.', 'кв.']) + (u ? ' +' + u + ' без номера' : '') : Z.pl(u, ['жалоба', 'жалобы', 'жалоб']) + ' без номера кв.' };
  };
})();
