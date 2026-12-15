/* Одна общая всплывающая карточка. Наведение или фокус показывают, клик закрепляет (нужно для тачскрина). */
(function () {
  var Z = (window.Z = window.Z || {});
  var el, anchor = null, pinned = false;

  function init() {
    if (el) return;
    el = Z.$('#popover');
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(true); });
    document.addEventListener('click', function (e) {
      if (!pinned) return;
      if (el.contains(e.target) || (anchor && anchor.contains(e.target))) return;
      hide(true);
    });
    window.addEventListener('resize', function () { hide(true); });
    document.addEventListener('scroll', function () { hide(true); }, true);
  }

  function place() {
    var vw = window.innerWidth, vh = window.innerHeight;
    if (vw <= 640) { el.classList.add('sheet'); return; }
    el.classList.remove('sheet');
    var r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    var left = r.right + 14;
    if (left + w > vw - 8) left = r.left - 14 - w;
    if (left < 8) left = Math.max(8, Math.min(vw - w - 8, r.left));
    var top = Math.max(8, Math.min(vh - h - 8, r.top + r.height / 2 - h / 2));
    el.style.left = left + 'px';
    el.style.top = top + 'px';
  }

  function show(a, html, opts) {
    init();
    if (anchor && anchor !== a) anchor.removeAttribute('aria-describedby');
    anchor = a;
    pinned = !!(opts && opts.pin);
    el.innerHTML = html;
    el.hidden = false;
    el.classList.toggle('is-pinned', pinned);
    a.setAttribute('aria-describedby', 'popover');
    place();
  }

  function hide(force) {
    init();
    if (pinned && !force) return;
    el.hidden = true;
    pinned = false;
    if (anchor) { anchor.removeAttribute('aria-describedby'); anchor.removeAttribute('aria-expanded'); }
    anchor = null;
  }

  Z.popover = {
    show: show, hide: hide,
    isPinned: function () { return pinned; },
    anchor: function () { return anchor; }
  };
})();
