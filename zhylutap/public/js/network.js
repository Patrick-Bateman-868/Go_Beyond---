/* Правая колонка: теплосеть по ЦТП (кто жалуется, кто молчит, обзвон ОСИ), сводка и журнал.
   Группировка домов по ЦТП — из выбора домов фронтенда команды; вероятности и обзвон — из бэкенда. */
(function () {
  var Z = (window.Z = window.Z || {});
  var esc = Z.esc, icon = Z.icon;

  function houseChip(id, c, S, ui) {
    var b = S.ref.byId[id], inc = S.incidents[id];
    var whole = c.complaining.indexOf(id) >= 0, warm = c.warm.indexOf(id) >= 0;
    var sil = c.silent.filter(function (x) { return x.building === id; })[0];
    var cb = S.callbacks && S.callbacks[id];
    var state = 'quiet', sub = 'тихо';
    if (whole) { state = 'cold'; sub = cb === 'cold' ? 'холодно, по звонку' : 'холодно целиком'; }
    else if (warm) { state = 'warm'; sub = 'тепло, по звонку'; }
    else if (c.alert && sil) { state = 'silent'; sub = cb === 'no_answer' ? 'не ответили' : 'молчит · ' + Z.pct(sil.p_cold); }
    else if (inc) { state = 'local'; sub = inc.dx.kind === 'heating' ? Z.KINDS[inc.dx.best].label.toLowerCase() : 'течь'; }
    var ico = state === 'cold' || state === 'local' ? icon('snow', 12) : state === 'warm' ? icon('check', 12) : state === 'silent' ? icon('phone', 12) : '';
    return '<button type="button" class="hchip" data-state="' + state + '"' + (inc ? ' data-inc="' + esc(id) + '"' : ' disabled') +
      ' aria-current="' + (ui.selected === id ? 'true' : 'false') + '" title="' + esc(b.label_ru) + ' · активность жителей ' + Z.pct(b.propensity) + '">' +
      '<span class="hc-name">' + esc(Z.short(b.label_ru)) + '</span><span class="hc-sub">' + ico + esc(sub) + '</span></button>';
  }

  function callList(c, S) {
    if (!c.alert || c.confirmed) return '';
    var rows = c.silent.slice(0, 5).map(function (s) {
      var b = S.ref.byId[s.building];
      var contact = String(b.osi_contact || '').replace(/^ОСИ «[^»]*»,\s*/, '');
      return '<li><div class="call-h"><b>' + esc(Z.short(b.label_ru)) + '</b><span class="call-p">' + Z.pct(s.p_cold) + '</span></div>' +
        '<p class="call-c">' + icon('phone', 13) + esc(contact) + (s.propensity < 0.4 ? ' · жители редко жалуются' : '') + (s.callback === 'no_answer' ? ' · <b>не дозвонились</b>' : '') + '</p>' +
        '<div class="call-btns" role="group" aria-label="Итог звонка в ' + esc(b.label_ru) + '">' +
        '<button type="button" class="btn btn-xs btn-cold" data-cb="' + esc(s.building) + '" data-res="cold">' + icon('snow', 12) + 'холодно</button>' +
        '<button type="button" class="btn btn-xs btn-warm" data-cb="' + esc(s.building) + '" data-res="warm">' + icon('check', 12) + 'тепло</button>' +
        '<button type="button" class="btn btn-xs btn-ghost" data-cb="' + esc(s.building) + '" data-res="no_answer">не ответили</button></div></li>';
    }).join('');
    return '<div class="calls"><p class="calls-h">' + icon('phone', 14) + 'Молчат, но, вероятно, тоже без тепла. Обзвонить ОСИ:</p><ol>' + rows + '</ol>' +
      '<p class="hint">«Холодно» добавит дом в аварию, «тепло» понизит вероятность аварии на ЦТП.</p></div>';
  }

  function ctpCard(c, S, ui) {
    var active = c.alert || c.confirmed;
    var chips = c.buildings.map(function (id) { return houseChip(id, c, S, ui); }).join('');
    var head = '<div class="ctp-h"><span class="ctp-name">' + (active ? icon('warn', 15) : '') + esc(c.id) + '</span>' +
      '<span class="ctp-p"><span class="meter" aria-hidden="true"><i style="width:' + (c.posterior * 100).toFixed(1) + '%"></i></span>авария ' + Z.pct(c.posterior) + '</span></div>';
    var text = c.complaining.length
      ? '<p class="ctp-t">Холодно целиком: <b>' + c.complaining.length + ' из ' + c.buildings.length + '</b> домов.' + (active ? '' : ' Пока похоже на проблемы отдельных домов.') + '</p>'
      : '';
    var act = c.confirmed
      ? '<div class="row"><span class="state-pill">' + icon('check', 14) + 'Авария подтверждена</span><button type="button" class="btn btn-ghost btn-sm" data-resolve-ctp="' + esc(c.id) + '">' + icon('wrench', 14) + 'Ремонт выполнен</button></div>'
      : c.alert ? '<button type="button" class="btn btn-danger btn-sm btn-block" data-confirm-ctp="' + esc(c.id) + '">' + icon('warn', 14) + 'Подтвердить аварию ' + esc(c.id) + '</button>' : '';
    return '<article class="ctp" data-active="' + active + '">' + head + text + '<div class="hchips">' + chips + '</div>' + callList(c, S) + act + '</article>';
  }

  function render(el, S, ui) {
    var list = Object.keys(S.ctps).map(function (k) { return S.ctps[k]; });
    list.sort(function (a, b) {
      var ra = (a.alert || a.confirmed ? 2 : 0) + (a.complaining.length || a.buildings.some(function (id) { return S.incidents[id]; }) ? 1 : 0);
      var rb = (b.alert || b.confirmed ? 2 : 0) + (b.complaining.length || b.buildings.some(function (id) { return S.incidents[id]; }) ? 1 : 0);
      return rb - ra || b.posterior - a.posterior || a.id.localeCompare(b.id, 'ru', { numeric: true });
    });
    el.innerHTML = list.map(function (c) { return ctpCard(c, S, ui); }).join('');
  }

  function renderSummary(el, S) {
    var s = Z.stats(S);
    el.innerHTML =
      '<div class="sum-sec"><h3 class="sec-h">Склейка потока</h3>' + Z.charts.funnel(s) + '</div>' +
      '<div class="sum-sec"><h3 class="sec-h">Где ломается</h3>' + Z.charts.kinds(s) + '</div>' +
      '<div class="sum-sec"><h3 class="sec-h">Сообщения по часам</h3>' + Z.charts.hours(s) + '</div>' +
      '<div class="sum-sec"><h3 class="sec-h">Язык сообщений</h3><p class="hint">Русский, казахский и смесь разбираются одинаково.</p>' + Z.charts.langs(s) + '</div>';
  }

  function renderLog(el, S) {
    var ev = S.events.slice().reverse();
    el.innerHTML = ev.length
      ? ev.map(function (e) { return '<li><time>' + Z.time(e.ts) + '</time><span>' + esc(e.text) + '</span></li>'; }).join('')
      : '<li class="muted">Пока пусто.</li>';
  }

  Z.network = { render: render, renderSummary: renderSummary, renderLog: renderLog };
})();
