/* Точка входа: состояние и связка экранов. Данные берутся только через window.api (js/api.js). */
(function () {
  var Z = window.Z, api = window.api, cfg = window.ZHYLU_CONFIG;
  var S = { complexes: [], cid: null, hid: null, house: null, stats: null, sig: '' };
  var el = {};

  function cx() { return S.complexes.filter(function (c) { return c.id === S.cid; })[0]; }
  function pickDefault(c) {
    var withC = c.houses.filter(function (h) { return h.apartments > 0; });
    return (withC[0] || c.houses[0]).id;
  }

  function setLive(ok) {
    var live = Z.$('#live');
    live.dataset.state = ok ? 'ok' : 'error';
    Z.$('#live-text').textContent = ok
      ? (api.isMock ? 'Демо-данные, ' : '') + 'обновлено ' + new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      : 'Нет связи с сервером';
  }

  function renderPicker() {
    Z.picker.render(el.picker, S, { onComplex: selectComplex, onHouse: function (id) { selectHouse(id); } });
  }
  function renderSide() {
    Z.dashboard.render(el.side, cx(), S.stats, {
      onKind: function (kind) {
        var h = cx().houses.filter(function (x) { return x.kind === kind; })[0];
        if (h) { selectHouse(h.id); }
      }
    });
  }
  function renderHouse(opts) {
    opts = opts || {};
    Z.facade.mount(el.facade, S.house, opts);
    Z.diagnosis.render(el.diag, S.house, { onAnswer: onAnswer });
    S.sig = JSON.stringify(S.house);
  }

  function selectComplex(id) {
    return Promise.all([api.getStats(id)]).then(function (r) {
      S.cid = id; S.stats = r[0];
      var hid = pickDefault(cx());
      S.hid = hid;
      renderSide();
      return selectHouse(hid);
    }).catch(fail);
  }

  function selectHouse(id, o) {
    o = o || {};
    return api.getHouse(id).then(function (h) {
      S.hid = id; S.house = h;
      renderPicker();
      renderHouse({ animate: o.animate !== false, pulse: o.pulse });
      setLive(true);
    }).catch(fail);
  }

  function onAnswer(qid, aid) {
    api.answer(S.hid, qid, aid).then(function (h) {
      S.house = h;
      renderHouse({ animate: false });
    }).catch(fail);
  }

  function reloadAll(o) {
    o = o || {};
    return Promise.all([api.getComplexes(), api.getStats(S.cid)]).then(function (r) {
      S.complexes = r[0]; S.stats = r[1];
      renderSide();
      return selectHouse(o.houseId || S.hid, { animate: !!o.pulse, pulse: o.pulse });
    }).catch(fail);
  }

  function fail(err) {
    if (window.console) console.error(err);
    setLive(false);
  }

  /* Фоновое обновление: перерисовываем, только если данные реально изменились. */
  function poll() {
    if (document.hidden || Z.intake.isOpen() || Z.popover.isPinned()) return;
    Promise.all([api.getComplexes(), api.getStats(S.cid), api.getHouse(S.hid)]).then(function (r) {
      var changed = JSON.stringify(r[2]) !== S.sig;
      S.complexes = r[0]; S.stats = r[1];
      if (changed) { S.house = r[2]; renderSide(); renderPicker(); renderHouse({ animate: false }); }
      setLive(true);
    }).catch(fail);
  }

  /* Тема */
  function effectiveTheme() {
    var c = document.documentElement.classList;
    if (c.contains('theme-dark')) return 'dark';
    if (c.contains('theme-light')) return 'light';
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function paintThemeBtn() {
    var dark = effectiveTheme() === 'dark';
    Z.$('#btn-theme').innerHTML = Z.icon(dark ? 'sun' : 'moon', 20);
    Z.$('#btn-theme').setAttribute('aria-label', dark ? 'Включить светлую тему' : 'Включить тёмную тему');
  }
  function toggleTheme() {
    var next = effectiveTheme() === 'dark' ? 'light' : 'dark', c = document.documentElement.classList;
    c.remove('theme-dark', 'theme-light'); c.add('theme-' + next);
    try { localStorage.setItem('zhylu-theme', next); } catch (e) {}
    paintThemeBtn();
  }

  function boot() {
    el.picker = Z.$('#picker'); el.side = Z.$('#side'); el.facade = Z.$('#facade-panel'); el.diag = Z.$('#diag-panel');
    Z.$('#btn-intake').innerHTML = Z.icon('plus', 18) + '<span class="btn-label-long">Принять жалобу</span>';
    Z.$('#btn-intake').setAttribute('aria-label', 'Принять жалобу');
    Z.$('#btn-theme').addEventListener('click', toggleTheme);
    paintThemeBtn();

    Z.intake.init(function (r) {
      Z.toast('Жалоба добавлена: ' + r.address + ', кв. ' + r.apt);
      var h = r.houseId;
      // Если дом в другом ЖК — переключаемся на него.
      var owner = S.complexes.filter(function (c) { return c.houses.some(function (x) { return x.id === h; }); })[0];
      var go = owner && owner.id !== S.cid ? api.getStats(owner.id).then(function (s) { S.cid = owner.id; S.stats = s; }) : Promise.resolve();
      go.then(function () { return reloadAll({ houseId: h, pulse: r.apt }); });
    });

    api.getComplexes().then(function (list) {
      S.complexes = list;
      return selectComplex(list[0].id);
    }).catch(fail);

    setInterval(poll, cfg.pollMs || 20000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
