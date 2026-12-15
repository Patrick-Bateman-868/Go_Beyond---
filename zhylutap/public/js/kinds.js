/* Уровни аварии. Порядок = путь тепла от источника к жителю: ЦТП → тепловой узел дома → стояк → квартира.
   Бэкенд присылает код уровня (CTP / ITP / RISER / APT), подписи и пиктограммы живут здесь.
   Пиктограммы — из фронтенда команды: мини-фасад 3×4, в котором горят клетки именно этой аварии. */
(function () {
  var Z = (window.Z = window.Z || {});

  Z.HYP = ['CTP', 'ITP', 'RISER', 'APT'];

  Z.KINDS = {
    CTP:   { label: 'ЦТП',           hint: 'тепловой пункт на несколько домов', crew: 'теплосеть' },
    ITP:   { label: 'Тепловой узел', hint: 'ИТП / элеватор в подвале дома',   crew: 'ОСИ (узел — зона ОСИ)' },
    RISER: { label: 'Стояк',         hint: 'вертикальная колонка квартир',   crew: 'сантехник ОСИ' },
    APT:   { label: 'Квартира',      hint: 'батарея или подводка в квартире', crew: 'сантехник ОСИ' }
  };

  var ALL = [];
  for (var r = 0; r < 4; r++) for (var c = 0; c < 3; c++) ALL.push([r, c]);
  var LIT = {
    APT: [[2, 1]],
    RISER: [[0, 1], [1, 1], [2, 1], [3, 1]],
    TOP: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]],
    ITP: ALL,
    CTP: ALL
  };

  Z.pictogram = function (kind) {
    var lit = LIT[kind] || [], out = '';
    for (var r = 0; r < 4; r++) {
      for (var c = 0; c < 3; c++) {
        var on = lit.some(function (p) { return p[0] === r && p[1] === c; });
        out += '<rect x="' + (4 + c * 8) + '" y="' + (r * 8) + '" width="6" height="6" rx="1.2" class="' + (on ? 'pg-on' : 'pg-off') + '"/>';
      }
    }
    var base = kind === 'CTP'
      ? '<rect x="0" y="31" width="30" height="2" class="pg-pipe"/><rect x="0" y="28" width="8" height="8" rx="1.5" class="pg-on"/>'
      : '<rect x="3" y="33" width="24" height="2" class="pg-pipe"/>';
    return '<svg class="pg" viewBox="0 0 30 38" width="22" height="28" aria-hidden="true" focusable="false">' + out + base + '</svg>';
  };

  /* Название вывода для заголовка: «Стояк 2-3», «ЦТП-3», «Тепловой узел» */
  Z.kindTitle = function (inc) {
    var dx = inc.dx;
    if (dx.kind === 'leak') return 'Течь';
    if (dx.kind === 'hot_water') return 'Горячая вода';
    if (dx.best === 'CTP') return Z.state.ref.byId[inc.building].ctp;
    if (dx.best === 'RISER' && dx.stack) return 'Стояк ' + (dx.stack.col + 1) + ', подъезд ' + dx.stack.entrance;
    if (dx.best === 'ITP' && dx.top_only) return 'Тепловой узел: верх';
    return Z.KINDS[dx.best].label;
  };
  Z.kindOf = function (inc) {
    var dx = inc.dx;
    if (dx.kind !== 'heating') return 'APT';
    return dx.best === 'ITP' && dx.top_only ? 'TOP' : dx.best;
  };
})();
