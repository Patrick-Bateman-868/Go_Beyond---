/* Графики сводки: чистый SVG/HTML без библиотек. Основа — js/charts.js фронтенда команды;
   данные считаются здесь же из состояния диспетчерской. */
(function () {
  var Z = (window.Z = window.Z || {});
  var esc = Z.esc;

  Z.stats = function (S) {
    var incs = Object.keys(S.incidents).map(function (k) { return S.incidents[k]; });
    var byKind = { CTP: 0, ITP: 0, RISER: 0, APT: 0 };
    var ctpCounted = {};
    incs.forEach(function (i) {
      if (i.dx.kind !== 'heating') return;
      if (i.dx.best === 'CTP') {
        var c = S.ref.byId[i.building].ctp;
        if (ctpCounted[c]) return; // авария ЦТП — один инцидент, сколько бы домов ни жаловалось
        ctpCounted[c] = true;
      }
      byKind[i.dx.best]++;
    });
    var langs = { ru: 0, kk: 0, mixed: 0 };
    S.messages.forEach(function (m) { var l = m.ext && m.ext.lang; if (langs[l] != null) langs[l]++; });
    // по часам: 12 корзин по 1 часу до последнего сообщения
    var last = S.messages.length ? Math.max.apply(null, S.messages.map(function (m) { return Date.parse(m.ts); })) : Date.now();
    var end = Math.ceil(last / 3600000) * 3600000, hours = [];
    for (var h = 11; h >= 0; h--) hours.push({ t: new Date(end - (h + 1) * 3600000).toISOString(), n: 0 });
    S.messages.forEach(function (m) {
      var i = 11 - Math.floor((end - 1 - Date.parse(m.ts)) / 3600000);
      if (i >= 0 && i < 12) hours[i].n++;
    });
    var crews = byKind.CTP + byKind.ITP + byKind.RISER + byKind.APT;
    return { messages: S.counts.messages, apartments: S.counts.households, unnumbered: S.counts.households_unnumbered || 0, incidents: incs.length, crews: crews, byKind: byKind, langs: langs, hours: hours };
  };

  /* Воронка склейки: сообщения → квартиры → инциденты */
  Z.charts = {};
  Z.charts.funnel = function (s) {
    var top = Math.max(s.messages, 1);
    function row(n, label, last) {
      var w = Math.max(n / top * 100, 1.5);
      return '<li><span class="f-n">' + n + '</span><div><div class="f-l">' + esc(label) + '</div>' +
        '<div class="f-bar" style="--w:' + w.toFixed(1) + '%"' + (last ? ' data-last="true"' : '') + '></div></div></li>';
    }
    return '<ol class="funnel" aria-label="Склейка жалоб">' +
      row(s.messages, Z.plural(s.messages, Z.F.msg) + ' жителей', false) +
      row(s.apartments, Z.plural(s.apartments, Z.F.apt) + ' после склейки повторов' + (s.unnumbered ? ' (и ещё ' + s.unnumbered + ' без номера)' : ''), false) +
      row(s.incidents, Z.plural(s.incidents, Z.F.inc) + ' по домам', false) +
      row(s.crews, Z.plural(s.crews, ['выезд', 'выезда', 'выездов']) + ': авария ЦТП — один выезд на все дома', true) + '</ol>';
  };

  Z.charts.kinds = function (s) {
    return '<ul class="cls-list">' + Z.HYP.map(function (k) {
      var n = s.byKind[k] || 0, K = Z.KINDS[k];
      return '<li><button type="button" class="cls" data-kind="' + k + '" data-zero="' + (n === 0) + '"' + (n === 0 ? ' disabled' : '') + '>' +
        Z.pictogram(k) + '<span class="cls-n">' + esc(K.label) + '<small>выезд: ' + esc(K.crew) + '</small></span><span class="cls-c">' + n + '</span></button></li>';
    }).join('') + '</ul>';
  };

  Z.charts.hours = function (s) {
    var W = 300, H = 104, L = 20, B = 18, T = 6;
    var data = s.hours, n = data.length;
    var max = Math.max.apply(null, data.map(function (d) { return d.n; }));
    var yMax = Math.max(4, Math.ceil(max / 2) * 2);
    var slot = (W - L) / n, bw = Math.max(slot - 5, 4), ph = H - B - T;
    var peak = data.reduce(function (b, d, i) { return d.n > data[b].n ? i : b; }, 0);
    function y(v) { return T + ph - (v / yMax) * ph; }
    var out = '<svg class="chart-hours" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' +
      esc(max ? 'Сообщения по часам, пик в ' + Z.time(data[peak].t) + ': ' + max : 'Сообщений пока нет') + '">';
    [yMax, yMax / 2].forEach(function (v) {
      out += '<line class="grid" x1="' + L + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 5) + '" y="' + (y(v) + 3) + '" text-anchor="end">' + v + '</text>';
    });
    out += '<line class="axis" x1="' + L + '" x2="' + W + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
    data.forEach(function (d, i) {
      var h = d.n ? Math.max((d.n / yMax) * ph, 2) : 0, x = L + i * slot + (slot - bw) / 2;
      out += '<rect class="bar' + (max && i === peak ? ' peak' : '') + '" x="' + x.toFixed(1) + '" y="' + (y(0) - h).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2"><title>' + Z.time(d.t) + ': ' + Z.pl(d.n, Z.F.msg) + '</title></rect>';
    });
    [0, 4, 8].forEach(function (i) { out += '<text x="' + (L + i * slot + slot / 2).toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle">' + Z.time(data[i].t) + '</text>'; });
    out += '<text x="' + W + '" y="' + (H - 4) + '" text-anchor="end">сейчас</text></svg>';
    return out + (max ? '<p class="chart-sum">Пик в <b>' + Z.time(data[peak].t) + '</b>: ' + Z.pl(max, Z.F.msg) + ' за час.</p>' : '');
  };

  Z.charts.langs = function (s) {
    var l = s.langs, total = Math.max(l.ru + l.kk + l.mixed, 1);
    var rows = [['ru', 'Русский', l.ru], ['kk', 'Қазақша', l.kk], ['mixed', 'Вперемешку', l.mixed]];
    return '<div class="lang-bar" aria-hidden="true">' + rows.map(function (r) { return r[2] ? '<span class="lang-' + r[0] + '" style="flex:' + r[2] + '"></span>' : ''; }).join('') + '</div>' +
      '<ul class="lang-legend">' + rows.map(function (r) {
        return '<li><i class="lang-' + r[0] + '"></i><span>' + r[1] + '</span><b>' + r[2] + ' <span class="muted">(' + Math.round(r[2] / total * 100) + '%)</span></b></li>';
      }).join('') + '</ul>';
  };
})();
