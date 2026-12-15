/* «Рентген подъезда»: полупрозрачный многоэтажный дом, 10 этажей × 3 квартиры.
   Сквозь стекло видны перекрытия, стояки с потоком тепла, подвал с тепловым узлом и труба от ЦТП.
   Зелёная квартира — жалоб нет, красная со снежинкой — есть. Скобки-прицел — то, что выделил ИИ.
   Данные: house.complaints[] и house.diagnosis (kind, shape). */
(function () {
  var Z = (window.Z = window.Z || {});
  var esc = Z.esc;
  var MSG = ['сообщение', 'сообщения', 'сообщений'];
  var AP = ['квартира', 'квартиры', 'квартир'];
  var LANG = { ru: 'Рус', kk: 'Қаз', mix: 'Қаз + Рус' };

  function popoverHtml(house, apt, comp) {
    var f = Math.ceil(apt / house.perFloor), col = ((apt - 1) % house.perFloor) + 1;
    if (!comp) {
      return '<div class="pop-ok"><b>Квартира ' + apt + '</b><br><span>' + f + ' этаж, стояк ' + col + ': жалоб нет</span></div>';
    }
    var e = comp.extracted || {};
    var hw = e.hotWater === true ? 'есть' : e.hotWater === false ? 'нет' : 'не сказано';
    return '<div class="pop-head"><div><div class="pop-title">Квартира ' + apt + '</div><div class="pop-where">' + f + ' этаж, стояк ' + col + '</div></div>' +
      '<span class="pop-lang">' + (LANG[comp.lang] || '') + '</span></div>' +
      '<blockquote class="pop-quote" lang="' + (comp.lang === 'ru' ? 'ru' : 'kk') + '">«' + esc(comp.text) + '»</blockquote>' +
      '<dl class="pop-x"><div class="pop-x-title">Что понял ИИ</div>' +
      '<dt>Адрес</dt><dd>' + esc(house.address) + ', кв. ' + apt + '</dd>' +
      '<dt>Симптом</dt><dd>' + esc((e.symptoms || []).join(', ') || '—') + '</dd>' +
      '<dt>Началось</dt><dd>' + (e.since ? esc(e.since) : 'не указано') + '</dd>' +
      '<dt>Горячая вода</dt><dd>' + hw + '</dd></dl>' +
      '<p class="pop-foot">' + (comp.count > 1
        ? '<b>' + Z.pl(comp.count, MSG) + '</b> от этой квартиры склеены в одну жалобу. Последнее: ' + Z.ago(comp.receivedAt) + '.'
        : 'Получено ' + Z.ago(comp.receivedAt) + '.') + '</p>';
  }

  function n(v) { return Math.round(v * 10) / 10; }
  function P(x, y) { return n(x) + ',' + n(y); }
  function poly(cls, pts) { return '<polygon class="' + cls + '" points="' + pts.map(function (p) { return P(p[0], p[1]); }).join(' ') + '"/>'; }
  function line(cls, x1, y1, x2, y2) { return '<line class="' + cls + '" x1="' + n(x1) + '" y1="' + n(y1) + '" x2="' + n(x2) + '" y2="' + n(y2) + '"/>'; }

  var DEFS =
    '<defs>' +
    '<linearGradient id="xr-front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--x-glass-hi)"/><stop offset="1" style="stop-color:var(--x-glass-lo)"/></linearGradient>' +
    '<linearGradient id="xr-side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color:var(--x-side-hi)"/><stop offset="1" style="stop-color:var(--x-side-lo)"/></linearGradient>' +
    '<linearGradient id="xr-roof" x1="0" y1="1" x2="1" y2="0"><stop offset="0" style="stop-color:var(--x-roof-hi)"/><stop offset="1" style="stop-color:var(--x-roof-lo)"/></linearGradient>' +
    '<radialGradient id="xr-alert" cx=".5" cy=".45" r=".75"><stop offset="0" style="stop-color:var(--x-alert-hi)"/><stop offset="1" style="stop-color:var(--x-alert-lo)"/></radialGradient>' +
    '<radialGradient id="xr-lamp"><stop offset="0" style="stop-color:var(--x-amber);stop-opacity:.75"/><stop offset="1" style="stop-color:var(--x-amber);stop-opacity:0"/></radialGradient>' +
    '<linearGradient id="xr-scan-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--x-flow);stop-opacity:0"/><stop offset="1" style="stop-color:var(--x-flow);stop-opacity:.28"/></linearGradient>' +
    '<pattern id="xr-soil" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" style="stroke:var(--x-line-faint);stroke-width:1.2"/></pattern>' +
    '<symbol id="xr-snow" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M12 3v18M4.6 7.5l14.8 9M19.4 7.5l-14.8 9"/><path d="M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5M3.5 10.8l3.4-.4-.9-3.3M20.5 13.2l-3.4.4.9 3.3M3.5 13.2l3.4.4-.9 3.3M20.5 10.8l-3.4-.4.9-3.3"/></g></symbol>' +
    '</defs>';

  function svg(house, o) {
    var d = house.diagnosis, kind = d.kind, shape = d.shape || {}, F = house.floors, C = house.perFloor;
    var CW = 100, FH = 48, X0 = 34, Y0 = 84, DX = 58, DY = -32;
    var FW = C * CW, B = Y0 + F * FH, G = B + 14, BB = G + 70, W = X0 + FW + DX + 10, H = BB + 12;
    var MY = G + 34;                              // магистраль в подвале
    var XR = X0 + FW;                             // правый край фасада
    function fy(f) { return Y0 + (F - f) * FH; }
    function rx(c) { return X0 + (c - 1) * CW + 10; }
    function side(t, y) { return [XR + DX * t, y + DY * t]; }

    var byApt = {};
    house.complaints.forEach(function (c) { byApt[c.apt] = c; });

    var s = '<svg class="xr-svg" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="Схема подъезда: ' + F + ' этажей, по ' + C + ' квартиры на этаже">' + DEFS;

    /* Земля и подвал в разрезе */
    s += '<rect class="xr-soil" x="0" y="' + G + '" width="' + W + '" height="' + (H - G) + '"/>';
    s += poly('xr-base', [[X0, G], [XR, G], [XR, BB], [X0, BB]]);
    s += poly('xr-base-side', [[XR, G], side(1, G), side(1, BB), [XR, BB]]);
    s += line('xr-ground', 0, G, W, G);

    /* Задние грани и перекрытия, видимые сквозь стекло */
    s += poly('xr-faint', [[X0 + DX, Y0 + DY], [XR + DX, Y0 + DY], [XR + DX, B + DY], [X0 + DX, B + DY]]);
    for (var f = F; f >= 0; f--) {
      var yy = f === 0 ? B : fy(f);
      s += line('xr-faint', X0, yy, X0 + DX, yy + DY);
      if (f > 0) s += line('xr-faint', X0 + DX, yy + DY, XR + DX, yy + DY);
    }

    /* Боковая грань: окна, подъезд с козырьком и фонарём */
    s += poly('xr-side', [[XR, Y0], side(1, Y0), side(1, G), [XR, G]]);
    for (f = F; f >= 1; f--) {
      var ty = fy(f);
      if (f < F) s += line('xr-mid', XR, ty + FH, XR + DX, ty + FH + DY);
      if (f > 1) s += poly('xr-side-win', [side(.3, ty + 12), side(.7, ty + 12), side(.7, ty + 34), side(.3, ty + 34)]);
    }
    var dTop = B - 22;
    s += poly('xr-door', [side(.34, dTop), side(.66, dTop), side(.66, G), side(.34, G)]);
    var c0 = side(.34, dTop - 4), c1 = side(.66, dTop - 4);
    s += poly('xr-canopy', [c0, c1, [c1[0] + 9, c1[1] + 3], [c0[0] + 9, c0[1] + 3]]);
    var lamp = side(.5, dTop - 12);
    s += '<circle cx="' + n(lamp[0]) + '" cy="' + n(lamp[1]) + '" r="14" fill="url(#xr-lamp)"/><circle class="xr-lamp-dot" cx="' + n(lamp[0]) + '" cy="' + n(lamp[1]) + '" r="1.8"/>';

    /* Цоколь с продухами */
    s += poly('xr-plinth', [[X0, B], [XR, B], [XR, G], [X0, G]]);
    s += poly('xr-plinth-side', [[XR, B], side(1, B), side(1, G), [XR, G]]);
    for (var v = 0; v < 5; v++) s += '<rect class="xr-vent" x="' + (X0 + 24 + v * 58) + '" y="' + (B + 5) + '" width="14" height="4" rx="1"/>';

    /* Стеклянный фасад */
    s += poly('xr-front', [[X0, Y0], [XR, Y0], [XR, B], [X0, B]]);

    /* Стояки: подача и обратка. Поток тепла — бегущий пунктир; авария — красный и без движения. */
    var split = kind === 'top' && shape.fromFloor ? fy(shape.fromFloor) + FH : null;
    function riserState(c) {
      if (kind === 'riser' && shape.column === c) return 'dead';
      if (kind === 'house' || kind === 'ctp') return 'off';
      return 'flow';
    }
    for (var c = 1; c <= C; c++) {
      var st = riserState(c);
      [0, 5].forEach(function (off, i) {
        var x = rx(c) + off, cls = 'xr-pipe' + (i ? ' ret' : '');
        if (split) {
          s += '<path class="' + cls + ' base" d="M' + x + ' ' + MY + 'V' + split + '"/><path class="' + cls + ' flow" d="M' + x + ' ' + MY + 'V' + split + '"/>';
          s += '<path class="' + cls + ' cold" d="M' + x + ' ' + split + 'V' + (Y0 + 6) + '"/>';
        } else if (st === 'flow') {
          s += '<path class="' + cls + ' base" d="M' + x + ' ' + MY + 'V' + (Y0 + 6) + '"/><path class="' + cls + ' flow" d="M' + x + ' ' + MY + 'V' + (Y0 + 6) + '"/>';
        } else {
          s += '<path class="' + cls + ' ' + st + '" d="M' + x + ' ' + MY + 'V' + (Y0 + 6) + '"/>';
        }
      });
    }

    /* Перекрытия и стены между квартирами */
    for (f = F - 1; f >= 1; f--) s += line('xr-mid', X0, fy(f), XR, fy(f));
    for (c = 1; c < C; c++) s += line('xr-wall', X0 + c * CW, Y0, X0 + c * CW, B);
    s += poly('xr-edge', [[X0, Y0], [XR, Y0], [XR, B], [X0, B]]);
    s += '<polyline class="xr-edge" points="' + P(XR, Y0) + ' ' + P(XR + DX, Y0 + DY) + ' ' + P(XR + DX, G + DY) + '"/>';

    /* Крыша: парапет, машинное отделение лифта, вентшахты, антенна */
    s += poly('xr-roof', [[X0, Y0], [XR, Y0], [XR + DX, Y0 + DY], [X0 + DX, Y0 + DY]]);
    s += '<polyline class="xr-mid" points="' + P(X0, Y0 - 5) + ' ' + P(XR, Y0 - 5) + ' ' + P(XR + DX, Y0 + DY - 5) + '"/>';
    s += line('xr-mid', X0, Y0, X0, Y0 - 5) + line('xr-mid', XR, Y0, XR, Y0 - 5) + line('xr-mid', XR + DX, Y0 + DY, XR + DX, Y0 + DY - 5);
    var mx = X0 + 170 + DX * .3, my = Y0 + DY * .3, mw = 62, mh = 24, md = .38;
    s += poly('xr-box-side', [[mx + mw, my - mh], [mx + mw + DX * md, my - mh + DY * md], [mx + mw + DX * md, my + DY * md], [mx + mw, my]]);
    s += poly('xr-box-top', [[mx, my - mh], [mx + mw, my - mh], [mx + mw + DX * md, my - mh + DY * md], [mx + DX * md, my - mh + DY * md]]);
    s += poly('xr-box', [[mx, my - mh], [mx + mw, my - mh], [mx + mw, my], [mx, my]]);
    var ax = mx + 18 + DX * .2, ay = my - mh + DY * .2;
    s += line('xr-mid', ax, ay, ax, ay - 26) + line('xr-mid', ax - 7, ay - 20, ax + 7, ay - 20) + line('xr-mid', ax - 4, ay - 14, ax + 4, ay - 14);
    [[X0 + 40, .55], [X0 + 72, .55]].forEach(function (p) {
      var vx = p[0] + DX * p[1], vy = Y0 + DY * p[1];
      s += '<rect class="xr-box" x="' + n(vx) + '" y="' + n(vy - 12) + '" width="9" height="12"/>';
    });

    /* Квартиры */
    var firstAlert = null;
    for (f = F; f >= 1; f--) {
      for (c = 1; c <= C; c++) {
        var apt = (f - 1) * C + c, comp = byApt[apt], x = X0 + (c - 1) * CW, y = fy(f);
        if (comp && firstAlert === null) firstAlert = apt;
        var label = 'Квартира ' + apt + ', ' + f + ' этаж: ' + (comp ? 'есть жалоба' + (comp.count > 1 ? ', ' + Z.pl(comp.count, MSG) : '') : 'жалоб нет');
        var rad = '';
        for (var r = 0; r < 6; r++) rad += 'M' + (x + 22 + r * 4) + ' ' + (y + 35) + 'V' + (y + 40);
        s += '<g class="apt' + (o.pulse === apt ? ' is-new' : '') + '" data-apt="' + apt + '" data-state="' + (comp ? 'alert' : 'ok') + '" role="button" tabindex="-1"' +
          ' aria-label="' + esc(label) + '" style="--i:' + (F - f) + '">' +
          '<rect class="apt-hit" x="' + x + '" y="' + y + '" width="' + CW + '" height="' + FH + '"/>' +
          '<rect class="apt-cell" x="' + (x + 4) + '" y="' + (y + 4) + '" width="' + (CW - 8) + '" height="' + (FH - 8) + '" rx="3"/>' +
          '<rect class="apt-win" x="' + (x + 19) + '" y="' + (y + 10) + '" width="40" height="21" rx="1.5"/>' +
          '<path class="apt-mul" d="M' + (x + 39) + ' ' + (y + 10) + 'V' + (y + 31) + 'M' + (x + 19) + ' ' + (y + 17) + 'H' + (x + 59) + '"/>' +
          '<path class="apt-rad" d="' + rad + '"/>' +
          '<text class="apt-n" x="' + (x + CW - 10) + '" y="' + (y + 20) + '" text-anchor="end">' + apt + '</text>' +
          (comp
            ? '<use class="apt-snow" href="#xr-snow" x="' + (x + CW - 24) + '" y="' + (y + 25) + '" width="14" height="14"/>' +
              (comp.count > 1 ? '<text class="apt-x" x="' + (x + CW - 28) + '" y="' + (y + 36) + '" text-anchor="end">×' + comp.count + '</text>' : '')
            : '') +
          (o.pulse === apt ? '<rect class="apt-ping" x="' + (x + 4) + '" y="' + (y + 4) + '" width="' + (CW - 8) + '" height="' + (FH - 8) + '" rx="3"/>' : '') +
          '</g>';
      }
      s += '<text class="xr-floor" x="' + (X0 - 9) + '" y="' + (fy(f) + FH / 2 + 4) + '" text-anchor="end">' + f + '</text>';
    }

    /* Подвал: подписи стояков, вентили, магистраль, тепловой узел, ввод от ЦТП */
    var inletDead = kind === 'house' || kind === 'ctp';
    var NX = XR - 80, NY = G + 21, NW = 76, NH = 34;
    s += '<path class="xr-pipe ' + (inletDead ? 'dead' : 'base') + '" d="M' + rx(1) + ' ' + MY + 'H' + NX + '"/>';
    if (!inletDead) s += '<path class="xr-pipe flow" d="M' + NX + ' ' + MY + 'H' + rx(1) + '"/>';
    for (c = 1; c <= C; c++) {
      var vx2 = rx(c) + 2.5, vy2 = G + 22, hot = kind === 'riser' && shape.column === c;
      s += '<path class="xr-valve" data-hot="' + hot + '" d="M' + (vx2 - 6) + ' ' + (vy2 - 4) + 'L' + (vx2 + 6) + ' ' + (vy2 + 4) + 'V' + (vy2 - 4) + 'L' + (vx2 - 6) + ' ' + (vy2 + 4) + 'Z"/>';
      s += '<text class="xr-label' + (hot ? ' hot' : '') + '" x="' + (rx(c) + 12) + '" y="' + (G + 14) + '">стояк ' + c + '</text>';
    }
    s += '<g class="xr-node" data-hot="' + (kind === 'top') + '"><rect x="' + NX + '" y="' + NY + '" width="' + NW + '" height="' + NH + '" rx="4"/>' +
      '<circle class="xr-gauge" cx="' + (NX + 13) + '" cy="' + (NY + NH / 2) + '" r="8"/>' +
      '<line class="xr-needle" x1="' + (NX + 13) + '" y1="' + (NY + NH / 2) + '" x2="' + (NX + (kind === 'top' ? 8 : 18)) + '" y2="' + (NY + NH / 2 - 5) + '"/>' +
      '<text x="' + (NX + 26) + '" y="' + (NY + 16) + '">Тепловой</text><text x="' + (NX + 26) + '" y="' + (NY + 28) + '">узел</text></g>';
    var IY = BB - 4, IX = NX + NW / 2;
    s += '<path class="xr-pipe ' + (inletDead ? 'dead' : 'base') + ' inlet" d="M0 ' + IY + 'H' + IX + 'V' + (NY + NH) + '"/>';
    if (!inletDead) s += '<path class="xr-pipe flow inlet" d="M0 ' + IY + 'H' + IX + 'V' + (NY + NH) + '"/>';
    var vx3 = X0 + 40;
    s += '<path class="xr-valve" data-hot="' + inletDead + '" d="M' + (vx3 - 6) + ' ' + (IY - 5) + 'L' + (vx3 + 6) + ' ' + (IY + 5) + 'V' + (IY - 5) + 'L' + (vx3 - 6) + ' ' + (IY + 5) + 'Z"/>';
    s += '<text class="xr-label' + (kind === 'ctp' ? ' hot' : '') + '" x="4" y="' + (IY - 9) + '">от ' + esc(house.ctp.name) + '</text>';
    s += '<text class="xr-label" x="' + (vx3 + 10) + '" y="' + (IY - 9) + '">ввод' + '</text>';

    /* Прицел ИИ */
    var box = null, tag = '';
    if (shape.type === 'column') { box = [X0 + (shape.column - 1) * CW, Y0, CW, F * FH]; tag = 'ИИ: стояк ' + shape.column; }
    else if (shape.type === 'floors') { box = [X0, Y0, FW, (F - shape.fromFloor + 1) * FH]; tag = 'ИИ: этажи ' + shape.fromFloor + '–' + F; }
    else if (shape.type === 'all') { box = [X0, Y0, FW, F * FH]; tag = kind === 'ctp' ? 'ИИ: весь дом, причина на ' + house.ctp.name : 'ИИ: весь дом, ввод'; }
    if (box) {
      var bx = box[0] - 2, by = box[1] - 2, bw = box[2] + 4, bh = box[3] + 4, k = 12;
      s += '<g class="xr-aim" aria-hidden="true"><rect class="xr-aim-box" x="' + bx + '" y="' + by + '" width="' + bw + '" height="' + bh + '" rx="4"/>' +
        '<path class="xr-aim-corner" d="M' + bx + ' ' + (by + k) + 'V' + by + 'H' + (bx + k) +
        'M' + (bx + bw - k) + ' ' + by + 'H' + (bx + bw) + 'V' + (by + k) +
        'M' + (bx + bw) + ' ' + (by + bh - k) + 'V' + (by + bh) + 'H' + (bx + bw - k) +
        'M' + (bx + k) + ' ' + (by + bh) + 'H' + bx + 'V' + (by + bh - k) + '"/>';
      var tw = Math.round(tag.length * 6.1 + 16);
      s += '<rect class="xr-aim-pill" x="' + bx + '" y="' + (by - 20) + '" width="' + tw + '" height="17" rx="8.5"/>' +
        '<text class="xr-aim-text" x="' + (bx + 8) + '" y="' + (by - 8) + '">' + esc(tag) + '</text></g>';
    }

    /* Сканирующая линия — один раз при смене дома */
    if (o.animate !== false) {
      s += '<g class="xr-scan" aria-hidden="true"><rect x="0" y="-60" width="' + W + '" height="60" fill="url(#xr-scan-g)"/><rect class="xr-scan-line" x="0" y="0" width="' + W + '" height="1.5"/></g>';
    }
    s += '</svg>';
    return { svg: s, firstAlert: firstAlert };
  }

  function legend(kind) {
    return '<ul class="xr-legend" aria-label="Обозначения">' +
      '<li><span class="xsw xsw-ok"></span>Нет жалоб</li>' +
      '<li><span class="xsw xsw-alert"><svg width="10" height="10" viewBox="0 0 24 24" aria-hidden="true"><use href="#xr-snow"/></svg></span>Есть жалоба</li>' +
      '<li><span class="xsw-line flow"></span>Тепло идёт</li>' +
      '<li><span class="xsw-line dead"></span>Тепла нет</li>' +
      (kind ? '<li><span class="xsw xsw-aim"></span>Выделил ИИ</li>' : '') + '</ul>';
  }

  function mount(panel, house, o) {
    o = o || {};
    Z.popover.hide(true);
    var r = svg(house, o);
    var nApt = house.complaints.length, msgs = house.complaints.reduce(function (s, x) { return s + x.count; }, 0);
    var total = house.floors * house.perFloor;

    panel.innerHTML =
      '<div class="house-title"><h1 id="facade-title" tabindex="-1">' + esc(house.address) + '</h1><span class="ctp-tag">' + esc(house.ctp.name) + '</span></div>' +
      '<p class="house-facts">' + (nApt
        ? '<b>' + nApt + ' из ' + total + '</b> квартир с жалобами. ' + Z.pl(msgs, MSG) + ' склеены в ' + Z.pl(nApt, AP) + '.'
        : 'Жалоб нет ни из одной квартиры.') + '</p>' +
      '<div class="xray' + (o.animate === false ? ' no-anim' : '') + '">' +
      '<div class="xr-head"><span>Рентген подъезда</span><span>скан ' + Z.time(new Date().toISOString()) + '</span></div>' +
      r.svg + legend(house.diagnosis.kind) + '</div>';

    var root = Z.$('.xr-svg', panel);
    var apts = Z.$$('.apt', root);
    var byApt = {};
    house.complaints.forEach(function (c) { byApt[c.apt] = c; });
    var start = (r.firstAlert && Z.$('.apt[data-apt="' + r.firstAlert + '"]', root)) || apts[0];
    if (start) start.setAttribute('tabindex', '0');

    function content(g) { var a = +g.getAttribute('data-apt'); return popoverHtml(house, a, byApt[a]); }
    function setRoving(g) { apts.forEach(function (x) { x.setAttribute('tabindex', x === g ? '0' : '-1'); }); }
    function pin(g) {
      if (Z.popover.isPinned() && Z.popover.anchor() === g) { Z.popover.hide(true); return; }
      Z.popover.hide(true);
      Z.popover.show(g, content(g), { pin: true });
      g.setAttribute('aria-expanded', 'true');
    }

    root.addEventListener('mouseover', function (e) {
      var g = e.target.closest('.apt');
      if (!g || (e.relatedTarget && g.contains(e.relatedTarget)) || Z.popover.isPinned()) return;
      Z.popover.show(g, content(g));
    });
    root.addEventListener('mouseout', function (e) {
      var g = e.target.closest('.apt');
      if (!g || (e.relatedTarget && g.contains(e.relatedTarget))) return;
      Z.popover.hide(false);
    });
    root.addEventListener('focusin', function (e) {
      var g = e.target.closest('.apt');
      if (!g) return;
      setRoving(g);
      if (!Z.popover.isPinned()) Z.popover.show(g, content(g));
    });
    root.addEventListener('focusout', function () { Z.popover.hide(false); });
    root.addEventListener('click', function (e) {
      var g = e.target.closest('.apt');
      if (g) pin(g);
    });
    root.addEventListener('keydown', function (e) {
      var g = e.target.closest('.apt');
      if (!g) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pin(g); return; }
      var i = apts.indexOf(g), per = house.perFloor, j = i;
      if (e.key === 'ArrowRight') { if (i % per < per - 1) j = i + 1; }
      else if (e.key === 'ArrowLeft') { if (i % per > 0) j = i - 1; }
      else if (e.key === 'ArrowDown') j = Math.min(apts.length - 1, i + per);
      else if (e.key === 'ArrowUp') j = Math.max(0, i - per);
      else if (e.key === 'Home') j = i - (i % per);
      else if (e.key === 'End') j = i - (i % per) + per - 1;
      else return;
      e.preventDefault();
      Z.popover.hide(true);
      apts[j].focus();
    });
  }

  Z.facade = { mount: mount };
})();
