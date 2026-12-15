/* Выбор ЖК и дома. Дома сгруппированы по ЦТП: так сразу видно, какие соседи жалуются, а какие молчат. */
(function () {
  var Z = (window.Z = window.Z || {});
  var esc = Z.esc, icon = Z.icon;

  function chip(h, hid) {
    var alert = h.apartments > 0;
    var sub = alert ? Z.pl(h.apartments, ['кв.', 'кв.', 'кв.']) : h.silentOnAlertedCtp ? 'тихо, обзвонить' : 'без жалоб';
    return '<button type="button" class="house" data-id="' + esc(h.id) + '" data-alert="' + alert + '" aria-pressed="' + (h.id === hid) + '">' +
      '<span class="h-num">' + h.number + (alert ? icon('snow', 15) : '') + '</span><span class="h-sub">' + esc(sub) + '</span></button>';
  }

  function render(el, st, handlers) {
    var cx = st.complexes.filter(function (c) { return c.id === st.cid; })[0];
    var opts = st.complexes.map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (c.id === st.cid ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
    var groups = cx.ctps.map(function (ctp) {
      var hs = cx.houses.filter(function (h) { return h.ctpId === ctp.id; });
      return '<div class="ctp-group" data-alert="' + ctp.alert + '"><div class="ctp-head" data-alert="' + ctp.alert + '">' +
        (ctp.alert ? icon('warn', 14) : '') + esc(ctp.name) + (ctp.alert ? ', авария' : '') + '</div>' +
        '<div class="ctp-chips">' + hs.map(function (h) { return chip(h, st.hid); }).join('') + '</div></div>';
    }).join('');

    el.innerHTML =
      '<div class="field"><label for="sel-complex">Жилой комплекс</label><div class="select-wrap"><select id="sel-complex">' + opts + '</select>' + icon('chevron', 18) + '</div></div>' +
      '<div class="field"><span class="field-label" id="lbl-houses">Номер дома</span><div class="houses" role="group" aria-labelledby="lbl-houses">' + groups + '</div></div>';

    Z.$('#sel-complex', el).onchange = function (e) { handlers.onComplex(e.target.value); };
    Z.$('.houses', el).onclick = function (e) {
      var b = e.target.closest('.house');
      if (b) handlers.onHouse(b.dataset.id);
    };
  }

  Z.picker = { render: render };
})();
