/* Левая панель: сводка по ЖК, склейка, классификация, графики. */
(function () {
  var Z = (window.Z = window.Z || {});
  var esc = Z.esc, icon = Z.icon;

  function render(el, cx, s, handlers) {
    var alerts = (s.ctpAlerts || []).map(function (a) {
      return '<div class="ctp-alert"><div class="ctp-alert-t">' + icon('warn', 18) + 'Похоже на ' + esc(a.ctpName) + '</div>' +
        '<p>Жалуются ' + a.complaining.length + ' из ' + a.total + ' домов (' + esc(a.complaining.join(', ')) + ').' +
        (a.silent.length ? ' Молчат ' + a.silent.length + ': ' + esc(a.silent.join(', ')) + '. Это повод обзвонить, а не считать их исправными.' : '') + '</p>' +
        '<button type="button" class="btn btn-ghost" data-ctp="' + esc(a.ctpName) + '">Подтвердить ЦТП и вызвать бригаду</button></div>';
    }).join('');

    var rows = Z.KIND_ORDER.map(function (k) {
      var n = s.byKind[k] || 0, K = Z.KINDS[k];
      return '<li><button type="button" class="cls" data-kind="' + k + '" data-zero="' + (n === 0) + '"' + (n === 0 ? ' disabled' : '') + '>' +
        Z.pictogram(k) + '<span class="cls-n">' + esc(K.label) + '<small>' + esc(K.hint) + '</small></span><span class="cls-c">' + n + '</span></button></li>';
    }).join('');

    el.innerHTML =
      '<p class="side-title">Сводка за 24 часа</p>' +
      '<h2 class="side-h">' + esc(cx.name) + '</h2>' + alerts +
      '<section class="sec" aria-labelledby="s-funnel"><h3 id="s-funnel">Склейка жалоб</h3>' +
      '<p class="sec-sub">ИИ превращает поток сообщений в инциденты, чтобы диспетчер видел аварии, а не повторы.</p>' +
      Z.charts.funnel(s) +
      '<p class="funnel-foot">Без жалоб ' + Z.pl(s.houses - s.housesWithComplaints, ['дом', 'дома', 'домов']) + ' из ' + s.houses + '.</p></section>' +
      '<section class="sec" aria-labelledby="s-kinds"><h3 id="s-kinds">Классификация проблем</h3>' +
      '<p class="sec-sub">Где сломалось, считается по узору жалоб на схеме.</p><ul class="cls-list">' + rows + '</ul></section>' +
      '<section class="sec" aria-labelledby="s-hours"><h3 id="s-hours">Жалобы по часам</h3>' + Z.charts.hours(s) + '</section>' +
      '<section class="sec" aria-labelledby="s-lang"><h3 id="s-lang">Язык сообщений</h3>' +
      '<p class="sec-sub">Русский, казахский и смесь обрабатываются одинаково.</p>' + Z.charts.langs(s) + '</section>';

    el.onclick = function (e) {
      var kb = e.target.closest('.cls');
      if (kb && !kb.disabled) handlers.onKind(kb.dataset.kind);
      var cb = e.target.closest('[data-ctp]');
      if (cb) Z.toast('Бригада теплосети вызвана на ' + cb.dataset.ctp);
    };
  }

  Z.dashboard = { render: render };
})();
