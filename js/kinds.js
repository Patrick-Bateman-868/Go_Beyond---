/* Классы аварии.
   Порядок = путь тепла от источника к жителю: ЦТП → ввод в дом → тепловой узел → стояк → квартира.
   Бэкенд присылает только `kind` (enum), подписи и пиктограммы живут здесь, чтобы потом добавить казахский интерфейс. */
(function () {
  var Z = (window.Z = window.Z || {});

  Z.KIND_ORDER = ['ctp', 'house', 'top', 'riser', 'apartment'];

  Z.KINDS = {
    ctp:       { label: 'ЦТП',           hint: 'тепловой пункт на несколько домов' },
    house:     { label: 'Весь дом',      hint: 'ввод в дом' },
    top:       { label: 'Верхние этажи', hint: 'тепловой узел, не хватает давления' },
    riser:     { label: 'Стояк',         hint: 'вертикальная колонка квартир' },
    apartment: { label: 'Квартира',      hint: 'отдельные квартиры' }
  };

  /* Пиктограмма = мини-фасад 3×4, в котором горят клетки именно этой аварии. */
  var ALL = [];
  for (var r = 0; r < 4; r++) for (var c = 0; c < 3; c++) ALL.push([r, c]);
  var LIT = {
    apartment: [[2, 1]],
    riser: [[0, 1], [1, 1], [2, 1], [3, 1]],
    top: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]],
    house: ALL,
    ctp: ALL
  };

  Z.pictogram = function (kind) {
    var lit = LIT[kind] || [], out = '';
    for (var r = 0; r < 4; r++) {
      for (var c = 0; c < 3; c++) {
        var on = lit.some(function (p) { return p[0] === r && p[1] === c; });
        out += '<rect x="' + (4 + c * 8) + '" y="' + (r * 8) + '" width="6" height="6" rx="1.2" class="' + (on ? 'pg-on' : 'pg-off') + '"/>';
      }
    }
    var base = kind === 'ctp'
      ? '<rect x="0" y="31" width="30" height="2" class="pg-pipe"/><rect x="0" y="28" width="8" height="8" rx="1.5" class="pg-on"/>'
      : '<rect x="3" y="33" width="24" height="2" class="pg-pipe"/>';
    return '<svg class="pg" viewBox="0 0 30 38" width="22" height="28" aria-hidden="true" focusable="false">' + out + base + '</svg>';
  };
})();
