/* Графики: чистый SVG/HTML, без библиотек. Данные приходят из /stats. */
(function () {
  var Z = (window.Z = window.Z || {});
  var esc = Z.esc;

  var MSG = ['сообщение', 'сообщения', 'сообщений'];
  var AP = ['квартира', 'квартиры', 'квартир'];
  var INC = ['инцидент', 'инцидента', 'инцидентов'];

  /* Воронка склейки: сообщения → квартиры → инциденты */
  function funnel(s) {
    var top = Math.max(s.messages, 1);
    function row(n, label, last) {
      var w = Math.max(n / top * 100, 1.5);
      return '<li><span class="f-n">' + n + '</span><div><div class="f-l">' + esc(label) + '</div>' +
        '<div class="f-bar" style="--w:' + w.toFixed(1) + '%"' + (last ? ' data-last="true"' : '') + '></div></div></li>';
    }
    return '<ol class="funnel" aria-label="Склейка жалоб">' +
      row(s.messages, Z.plural(s.messages, MSG) + ' жителей', false) +
      row(s.apartments, Z.plural(s.apartments, AP) + ' после склейки повторов', false) +
      row(s.incidents, Z.plural(s.incidents, INC) + ' для диспетчера', true) +
      '</ol>';
  }

  /* Жалобы по часам за 24 ч */
  function hours(s) {
    var W = 320, H = 118, L = 24, B = 18, T = 8;
    var data = s.hourly, n = data.length;
    var max = Math.max.apply(null, data.map(function (d) { return d.n; }));
    var yMax = Math.max(4, Math.ceil(max / 2) * 2);
    var slot = (W - L) / n, bw = Math.max(slot - 4, 4), ph = H - B - T;
    var peakIdx = data.reduce(function (b, d, i) { return d.n > data[b].n ? i : b; }, 0);
    function y(v) { return T + ph - (v / yMax) * ph; }

    var out = '<svg class="chart-hours" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' +
      esc(max ? 'Жалобы по часам за 24 часа, пик в ' + Z.time(data[peakIdx].t) + ': ' + max : 'Жалоб за последние 24 часа нет') + '">';
    [yMax, yMax / 2].forEach(function (v) {
      out += '<line class="grid" x1="' + L + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
        '<text x="' + (L - 6) + '" y="' + (y(v) + 3) + '" text-anchor="end">' + v + '</text>';
    });
    out += '<line class="axis" x1="' + L + '" x2="' + W + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
    data.forEach(function (d, i) {
      var h = d.n ? Math.max((d.n / yMax) * ph, 2) : 0;
      var x = L + i * slot + (slot - bw) / 2;
      out += '<rect class="bar' + (max && i === peakIdx ? ' peak' : '') + '" x="' + x.toFixed(1) + '" y="' + (y(0) - h).toFixed(1) +
        '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2"><title>' + Z.time(d.t) + ': ' + Z.pl(d.n, MSG) + '</title></rect>';
    });
    [0, 6, 12, 18].forEach(function (i) {
      var cx = L + i * slot + slot / 2;
      out += '<text x="' + cx.toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle">' + Z.time(data[i].t) + '</text>';
    });
    out += '<text x="' + W + '" y="' + (H - 4) + '" text-anchor="end">сейчас</text></svg>';

    var last3 = data.slice(-3).reduce(function (a, d) { return a + d.n; }, 0);
    var sum = max
      ? '<p class="chart-sum">Пик в <b>' + Z.time(data[peakIdx].t) + '</b>: ' + Z.pl(max, MSG) + ' за час. За последние 3 часа: <b>' + last3 + '</b>.</p>'
      : '<p class="chart-sum">За сутки сообщений нет.</p>';
    return out + sum;
  }

  /* Язык сообщений */
  function langs(s) {
    var l = s.langs, total = Math.max(l.ru + l.kk + l.mix, 1);
    var rows = [['ru', 'Русский', l.ru], ['kk', 'Қазақша', l.kk], ['mix', 'Вперемешку', l.mix]];
    var bar = rows.map(function (r) {
      return r[2] ? '<span class="lang-' + r[0] + '" style="flex:' + r[2] + '"></span>' : '';
    }).join('');
    var legend = rows.map(function (r) {
      return '<li><i class="lang-' + r[0] + '"></i><span>' + r[1] + '</span><b>' + r[2] + ' <span style="font-weight:400;color:var(--muted)">(' + Math.round(r[2] / total * 100) + '%)</span></b></li>';
    }).join('');
    return '<div class="lang-bar" aria-hidden="true">' + bar + '</div><ul class="lang-legend">' + legend + '</ul>';
  }

  Z.charts = { funnel: funnel, hours: hours, langs: langs };
})();
