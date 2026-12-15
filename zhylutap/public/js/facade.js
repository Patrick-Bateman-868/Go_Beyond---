/* «Тепловой рентген» дома. Идея и стиль — «рентген подъезда» из фронтенда команды:
   стеклянный дом на тёмном негатоскопе, перекрытия, стояки с потоком тепла, подвал с тепловым узлом, ввод от ЦТП, прицел ИИ.
   Расширено под реальные дома: любое число подъездов, этажей и квартир на площадке (паспорт дома с бэкенда),
   и палитра тепловизора: тёплая квартира — тусклый янтарь, без тепла — яркий лёд. */
(function () {
  var Z = (window.Z = window.Z || {});
  var esc = Z.esc;
  var SYM = { cold_radiators: 'батареи холодные', weak_heat: 'еле греет', no_hot_water: 'нет горячей воды', hot_water_ok: 'горячая вода есть', airlock: 'воздух в батарее', leak: 'течь', noise: 'шум', top_floors_only: 'верхние этажи' };
  var LANG = { ru: 'Рус', kk: 'Қаз', mixed: 'Қаз + Рус' };
  Z.SYM = SYM;

  function n(v) { return Math.round(v * 10) / 10; }
  function P(x, y) { return n(x) + ',' + n(y); }
  function poly(cls, pts) { return '<polygon class="' + cls + '" points="' + pts.map(function (p) { return P(p[0], p[1]); }).join(' ') + '"/>'; }
  function line(cls, x1, y1, x2, y2) { return '<line class="' + cls + '" x1="' + n(x1) + '" y1="' + n(y1) + '" x2="' + n(x2) + '" y2="' + n(y2) + '"/>'; }

  var DEFS =
    '<defs>' +
    '<linearGradient id="xr-front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--x-glass-hi)"/><stop offset="1" style="stop-color:var(--x-glass-lo)"/></linearGradient>' +
    '<linearGradient id="xr-side" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color:var(--x-side-hi)"/><stop offset="1" style="stop-color:var(--x-side-lo)"/></linearGradient>' +
    '<linearGradient id="xr-roof" x1="0" y1="1" x2="1" y2="0"><stop offset="0" style="stop-color:var(--x-roof-hi)"/><stop offset="1" style="stop-color:var(--x-roof-lo)"/></linearGradient>' +
    '<radialGradient id="xr-warm" cx=".5" cy=".7" r=".8"><stop offset="0" style="stop-color:var(--x-warm-1)"/><stop offset="1" style="stop-color:var(--x-warm-2)"/></radialGradient>' +
    '<radialGradient id="xr-cold" cx=".5" cy=".35" r=".85"><stop offset="0" style="stop-color:var(--x-cold-hi)"/><stop offset="1" style="stop-color:var(--x-cold-lo)"/></radialGradient>' +
    '<radialGradient id="xr-lamp"><stop offset="0" style="stop-color:var(--x-amber);stop-opacity:.7"/><stop offset="1" style="stop-color:var(--x-amber);stop-opacity:0"/></radialGradient>' +
    '<linearGradient id="xr-scan-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--x-cold);stop-opacity:0"/><stop offset="1" style="stop-color:var(--x-cold);stop-opacity:.22"/></linearGradient>' +
    '<pattern id="xr-soil" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" style="stroke:var(--x-line-faint);stroke-width:1.2"/></pattern>' +
    '<pattern id="xr-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" style="stroke:var(--x-muted);stroke-width:1.4;stroke-opacity:.6"/></pattern>' +
    '<symbol id="xr-snow" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M12 3v18M4.6 7.5l14.8 9M19.4 7.5l-14.8 9"/></g></symbol>' +
    '<symbol id="xr-drop" viewBox="0 0 24 24"><path d="M12 3.5c3 4 6 7.3 6 10.5a6 6 0 0 1-12 0c0-3.2 3-6.5 6-10.5z" fill="currentColor"/></symbol>' +
    '</defs>';

  /* Что подсвечивает ИИ и в каком состоянии трубы — из диагноза бэкенда */
  function plan(inc, b) {
    var dx = inc.dx, heating = dx.kind === 'heating', best = heating ? dx.best : null;
    var cold = (dx.cells || []);
    var minColdFloor = cold.length ? Math.min.apply(null, cold.map(function (c) { return c.floor; })) : b.floors;
    var p = { best: best, stack: null, topFrom: null, inletDead: false, nodeHot: false, allOff: false };
    if (best === 'RISER' && dx.stack) p.stack = dx.stack;
    if (best === 'ITP') { p.nodeHot = true; if (dx.top_only) p.topFrom = Math.max(2, minColdFloor); else p.allOff = true; }
    if (best === 'CTP') { p.inletDead = true; p.allOff = true; }
    return p;
  }

  function cellState(h, inc) {
    if (!h) return 'warm';
    if (h.split && !inc.split_from) return 'split';
    if (h.leak) return 'leak';
    if (h.cold) return 'cold';
    if (h.hw === 'gone') return 'hw';
    return 'warm';
  }

  function svg(inc, b, hs, o) {
    var E = b.entrances, F = b.floors, PF = b.apts_per_floor;
    // Какие подъезды рисовать: весь дом или один подъезд крупно (o.only)
    var ents = [];
    for (var ei = 1; ei <= E; ei++) if (!o.only || o.only === ei) ents.push(ei);
    var NE = ents.length;
    var CW = 34, FH = 30, X0 = 30, Y0 = 50, EG = 10, DX = 34, DY = -22;
    var FW = NE * PF * CW + (NE - 1) * EG;
    var XR = X0 + FW, B = Y0 + F * FH, G = B + 12, BB = G + 58, W = XR + DX + 14, H = BB + 8;
    var MY = G + 20, IY = BB - 10;
    function fy(f) { return Y0 + (F - f) * FH; }
    function ex(e) { return X0 + ents.indexOf(e) * (PF * CW + EG); }
    function cx(e, c) { return ex(e) + c * CW; }
    function side(t, y) { return [XR + DX * t, y + DY * t]; }
    var pl = plan(inc, b);
    var stackInView = pl.stack && ents.indexOf(pl.stack.entrance) >= 0;

    var byApt = {};
    hs.forEach(function (h) { if (h.apartment && h.pos) byApt[h.apartment] = h; });

    var s = '<svg class="xr-svg" viewBox="0 0 ' + W + ' ' + H + '" style="--scan-h:' + H + 'px" role="group" aria-label="Тепловой рентген: ' +
      (o.only ? 'подъезд ' + o.only + ' из ' + E : E + ' ' + Z.plural(E, ['подъезд', 'подъезда', 'подъездов'])) + ', ' + F + ' этажей, по ' + PF + ' квартиры на площадке">' + DEFS;

    /* Земля и подвал в разрезе */
    s += '<rect class="xr-soil" x="0" y="' + G + '" width="' + W + '" height="' + (H - G) + '"/>';
    s += poly('xr-base', [[X0, G], [XR, G], [XR, BB], [X0, BB]]);
    s += poly('xr-base-side', [[XR, G], side(1, G), side(1, BB), [XR, BB]]);
    s += line('xr-ground', 0, G, W, G);

    /* Задние грани и боковая грань */
    s += poly('xr-faint', [[X0 + DX, Y0 + DY], [XR + DX, Y0 + DY], [XR + DX, B + DY], [X0 + DX, B + DY]]);
    s += poly('xr-side', [[XR, Y0], side(1, Y0), side(1, G), [XR, G]]);
    for (var f = F; f >= 1; f--) {
      var ty = fy(f);
      if (f < F) s += line('xr-mid', XR, ty + FH, XR + DX, ty + FH + DY);
      s += poly('xr-side-win', [side(.3, ty + 9), side(.7, ty + 9), side(.7, ty + 21), side(.3, ty + 21)]);
    }
    s += poly('xr-plinth', [[X0, B], [XR, B], [XR, G], [X0, G]]);
    s += poly('xr-plinth-side', [[XR, B], side(1, B), side(1, G), [XR, G]]);
    s += poly('xr-front', [[X0, Y0], [XR, Y0], [XR, B], [X0, B]]);

    /* Стояки: тепло идёт — бегущий янтарный пунктир; нет тепла — лёд */
    ents.forEach(function (e) {
      for (var c = 0; c < PF; c++) {
        var x = cx(e, c) + 3.2;
        var dead = pl.stack && pl.stack.entrance === e && pl.stack.col === c;
        if (dead) {
          s += '<path class="xr-pipe dead" d="M' + x + ' ' + MY + 'V' + (Y0 + 4) + '"/>';
        } else if (pl.allOff) {
          s += '<path class="xr-pipe off" d="M' + x + ' ' + MY + 'V' + (Y0 + 4) + '"/>';
        } else if (pl.topFrom) {
          var sp = fy(pl.topFrom) + FH;
          s += '<path class="xr-pipe base" d="M' + x + ' ' + MY + 'V' + sp + '"/><path class="xr-pipe flow" d="M' + x + ' ' + MY + 'V' + sp + '"/>';
          s += '<path class="xr-pipe cold" d="M' + x + ' ' + sp + 'V' + (Y0 + 4) + '"/>';
        } else {
          s += '<path class="xr-pipe base" d="M' + x + ' ' + MY + 'V' + (Y0 + 4) + '"/><path class="xr-pipe flow" d="M' + x + ' ' + MY + 'V' + (Y0 + 4) + '"/>';
        }
      }
    });

    /* Перекрытия, стены подъездов, контур */
    for (f = F - 1; f >= 1; f--) s += line('xr-mid', X0, fy(f), XR, fy(f));
    for (var e, k2 = 1; k2 < NE; k2++) {
      var wx = ex(ents[k2]) - EG / 2;
      s += '<rect class="xr-stair" x="' + (wx - EG / 2 + 1.5) + '" y="' + Y0 + '" width="' + (EG - 3) + '" height="' + (B - Y0) + '"/>';
    }
    s += poly('xr-edge', [[X0, Y0], [XR, Y0], [XR, B], [X0, B]]);
    s += '<polyline class="xr-edge" points="' + P(XR, Y0) + ' ' + P(XR + DX, Y0 + DY) + ' ' + P(XR + DX, G + DY) + '"/>';

    /* Крыша с парапетом и машинными отделениями лифтов */
    s += poly('xr-roof', [[X0, Y0], [XR, Y0], [XR + DX, Y0 + DY], [X0 + DX, Y0 + DY]]);
    s += '<polyline class="xr-mid" points="' + P(X0, Y0 - 4) + ' ' + P(XR, Y0 - 4) + ' ' + P(XR + DX, Y0 + DY - 4) + '"/>';
    ents.forEach(function (e) {
      var mx = ex(e) + (PF * CW) / 2 - 14 + DX * .35, my = Y0 + DY * .35;
      s += poly('xr-box', [[mx, my - 14], [mx + 28, my - 14], [mx + 28, my], [mx, my]]);
      s += poly('xr-box-top', [[mx, my - 14], [mx + 28, my - 14], [mx + 28 + DX * .25, my - 14 + DY * .25], [mx + DX * .25, my - 14 + DY * .25]]);
    });

    /* Квартиры */
    var firstAlert = null, order = 0;
    for (f = F; f >= 1; f--) {
      for (var ek = 0; ek < NE; ek++) {
        e = ents[ek];
        for (var c = 0; c < PF; c++) {
          var apt = (e - 1) * F * PF + (f - 1) * PF + c + 1, h = byApt[apt], st = cellState(h, inc);
          var x0 = cx(e, c), y0 = fy(f);
          if (h && st !== 'warm' && firstAlert === null) firstAlert = apt;
          var fresh = h && h.messages.some(function (id) { return o.fresh.has(id); });
          var label = 'Квартира ' + apt + ', подъезд ' + e + ', ' + f + ' этаж: ' + ({ warm: h ? 'жалоба не про холод' : 'жалоб нет', cold: 'нет тепла', leak: 'течь', hw: 'нет горячей воды', split: 'отделена от инцидента' }[st]) +
            (h ? ', ' + Z.pl(h.messages.length, Z.F.msg) : '');
          s += '<g class="apt" data-apt="' + apt + '" data-state="' + st + '"' + (h ? ' data-hh="' + esc(h.key) + '"' : '') + (fresh ? ' data-fresh="true"' : '') +
            ' role="button" tabindex="-1" aria-label="' + esc(label) + '" style="--i:' + (F - f) + ';--k:' + (order++) + '">' +
            '<rect class="apt-hit" x="' + x0 + '" y="' + y0 + '" width="' + CW + '" height="' + FH + '"/>' +
            '<rect class="apt-cell" x="' + (x0 + 5.5) + '" y="' + (y0 + 3) + '" width="' + (CW - 8) + '" height="' + (FH - 6) + '" rx="2.5"/>' +
            '<path class="apt-mul" d="M' + (x0 + 5.5 + (CW - 8) / 2) + ' ' + (y0 + 3) + 'V' + (y0 + FH - 3) + '"/>';
          if (st !== 'warm') {
            var tx = x0 + 5.5 + (CW - 8) / 2;
            s += '<rect class="apt-tag" x="' + (tx - 11) + '" y="' + (y0 + FH / 2 - 7) + '" width="22" height="13" rx="3"/>' +
              '<text class="apt-n" x="' + tx + '" y="' + (y0 + FH / 2 + 3.4) + '" text-anchor="middle">' + apt + '</text>';
            if (st === 'cold') s += '<use class="apt-ico" href="#xr-snow" x="' + (x0 + CW - 11) + '" y="' + (y0 + 1) + '" width="9" height="9"/>';
            if (st === 'leak') s += '<use class="apt-ico" href="#xr-drop" x="' + (x0 + CW - 11) + '" y="' + (y0 + 1) + '" width="9" height="9"/>';
            if (h && h.vulnerable) s += '<circle class="apt-vuln" cx="' + (x0 + 8) + '" cy="' + (y0 + 5) + '" r="3"/>';
          }
          if (fresh) s += '<rect class="apt-ping" x="' + (x0 + 5.5) + '" y="' + (y0 + 3) + '" width="' + (CW - 8) + '" height="' + (FH - 6) + '" rx="2.5"/>';
          s += '</g>';
        }
      }
      s += '<text class="xr-floor" x="' + (X0 - 8) + '" y="' + (fy(f) + FH / 2 + 4) + '" text-anchor="end">' + f + '</text>';
    }

    /* Подъезды: двери с козырьком и фонарём */
    ents.forEach(function (e) {
      var dxm = ex(e) + (PF * CW) / 2;
      s += '<rect class="xr-door" x="' + (dxm - 7) + '" y="' + (B + 1) + '" width="14" height="' + (G - B - 1) + '"/>';
      s += '<circle cx="' + dxm + '" cy="' + (B - 2) + '" r="10" fill="url(#xr-lamp)"/>';
      s += '<text class="xr-label" x="' + (ex(e) + 4) + '" y="' + (B + 9.5) + '">подъезд ' + e + '</text>';
    });

    /* Подвал: магистраль, задвижки стояков, тепловой узел, ввод от ЦТП */
    // в виде одного подъезда подвал узкий: узел уходит под боковую грань, чтобы не закрывать задвижку стояка
    var NW = o.only ? 66 : 84, NX = o.only ? XR - 22 : XR - 92, NY = G + 10, NH = 30;
    var mainCls = pl.inletDead ? 'broken' : 'base';
    s += '<path class="xr-pipe ' + mainCls + '" d="M' + (X0 + 3) + ' ' + MY + 'H' + NX + '"/>';
    if (!pl.inletDead) s += '<path class="xr-pipe flow" d="M' + NX + ' ' + MY + 'H' + (X0 + 3) + '"/>';
    if (stackInView) {
      var vx = cx(pl.stack.entrance, pl.stack.col) + 3.2;
      s += '<path class="xr-valve" data-hot="true" d="M' + (vx - 5) + ' ' + (MY - 9) + 'L' + (vx + 5) + ' ' + (MY - 3) + 'V' + (MY - 9) + 'L' + (vx - 5) + ' ' + (MY - 3) + 'Z"/>';
      s += o.only
        ? '<text class="xr-label hot" x="' + (vx - 8) + '" y="' + (MY - 5) + '" text-anchor="end">задвижка стояка ' + (pl.stack.col + 1) + '</text>'
        : '<text class="xr-label hot" x="' + (vx + 8) + '" y="' + (MY - 5) + '">задвижка стояка ' + (pl.stack.col + 1) + '</text>';
    }
    s += '<g class="xr-node" data-hot="' + pl.nodeHot + '"><rect x="' + NX + '" y="' + NY + '" width="' + NW + '" height="' + NH + '" rx="4"/>' +
      '<circle class="xr-gauge" cx="' + (NX + 13) + '" cy="' + (NY + NH / 2) + '" r="7.5"/>' +
      '<line class="xr-needle" x1="' + (NX + 13) + '" y1="' + (NY + NH / 2) + '" x2="' + (NX + (pl.nodeHot || pl.inletDead ? 8 : 18)) + '" y2="' + (NY + NH / 2 - 5) + '"/>' +
      (o.only
        ? '<text x="' + (NX + 24) + '" y="' + (NY + 13) + '">Узел</text><text x="' + (NX + 24) + '" y="' + (NY + 24) + '">ИТП</text></g>'
        : '<text x="' + (NX + 26) + '" y="' + (NY + 13) + '">Тепловой</text><text x="' + (NX + 26) + '" y="' + (NY + 24) + '">узел (ИТП)</text></g>');
    var IX = NX + NW / 2;
    s += '<path class="xr-pipe inlet ' + (pl.inletDead ? 'broken' : 'base') + '" d="M0 ' + IY + 'H' + IX + 'V' + (NY + NH) + '"/>';
    if (!pl.inletDead) s += '<path class="xr-pipe flow inlet" d="M0 ' + IY + 'H' + IX + 'V' + (NY + NH) + '"/>';
    s += '<text class="xr-label' + (pl.inletDead ? ' hot' : '') + '" x="4" y="' + (IY - 7) + '">ввод от ' + esc(b.ctp) + '</text>';

    /* Прицел ИИ */
    var box = null, tag = '';
    if (stackInView) {
      box = [cx(pl.stack.entrance, pl.stack.col) + 1, Y0, CW - 2, F * FH];
      tag = 'Причина: стояк ' + (pl.stack.col + 1) + ', подъезд ' + pl.stack.entrance;
    } else if (pl.topFrom) {
      box = [X0, Y0, FW, (F - pl.topFrom + 1) * FH];
      tag = 'Причина: этажи ' + pl.topFrom + '–' + F + ', не хватает давления';
    } else if (pl.best === 'ITP') {
      box = [X0, Y0, FW, F * FH]; tag = 'Причина: весь дом, тепловой узел';
    } else if (pl.best === 'CTP') {
      box = [X0, Y0, FW, F * FH]; tag = 'Причина: весь дом, причина на ' + b.ctp;
    } else if (pl.best === 'APT' && inc.dx.cells && inc.dx.cells.length === 1 && ents.indexOf(inc.dx.cells[0].entrance) >= 0) {
      var one = inc.dx.cells[0];
      box = [cx(one.entrance, one.col) + 3, fy(one.floor) + 1, CW - 4, FH - 2]; tag = 'Причина: квартира ' + one.apt;
    }
    if (box) {
      var bx = box[0] - 2, by = box[1] - 2, bw = box[2] + 4, bh = box[3] + 4, k = Math.min(10, bh / 3);
      var tw = Math.round(tag.length * 5.9 + 16), tx0 = Math.min(Math.max(2, bx), W - tw - 2), tyy = by - 19 < 2 ? by + bh + 4 : by - 19;
      s += '<g class="xr-aim" aria-hidden="true"><rect class="xr-aim-box" x="' + bx + '" y="' + by + '" width="' + bw + '" height="' + bh + '" rx="4"/>' +
        '<path class="xr-aim-corner" d="M' + bx + ' ' + (by + k) + 'V' + by + 'H' + (bx + k) +
        'M' + (bx + bw - k) + ' ' + by + 'H' + (bx + bw) + 'V' + (by + k) +
        'M' + (bx + bw) + ' ' + (by + bh - k) + 'V' + (by + bh) + 'H' + (bx + bw - k) +
        'M' + (bx + k) + ' ' + (by + bh) + 'H' + bx + 'V' + (by + bh - k) + '"/>' +
        '<rect class="xr-aim-pill" x="' + tx0 + '" y="' + tyy + '" width="' + tw + '" height="16" rx="8"/>' +
        '<text class="xr-aim-text" x="' + (tx0 + 8) + '" y="' + (tyy + 11.5) + '">' + esc(tag) + '</text></g>';
    }

    if (o.animate) {
      s += '<g class="xr-scan" aria-hidden="true"><rect x="0" y="-50" width="' + W + '" height="50" fill="url(#xr-scan-g)"/><rect class="xr-scan-line" x="0" y="0" width="' + W + '" height="1.5"/></g>';
    }
    return { svg: s + '</svg>', firstAlert: firstAlert, cols: NE * PF };
  }

  function popoverHtml(b, apt, h, S) {
    var PF = b.apts_per_floor, F = b.floors;
    var e = Math.floor((apt - 1) / (F * PF)) + 1, f = Math.floor(((apt - 1) % (F * PF)) / PF) + 1, c = ((apt - 1) % PF) + 1;
    var where = 'подъезд ' + e + ', ' + f + ' этаж, ' + c + '-я на площадке';
    if (!h) return '<div class="pop-ok"><b>Квартира ' + apt + '</b><br><span>' + where + '. Жалоб нет: тепло, судя по молчанию.</span></div>';
    var msgs = h.messages.map(function (id) { return S.msgById[id]; }).filter(Boolean);
    var last = msgs[msgs.length - 1] || {}, x = last.ext || {};
    var src = { llm: 'ИИ (' + (Z.state.llm.label || 'модель') + ')', dispatcher: 'диспетчер' }[last.ext_source] || 'правила';
    var hw = h.hw === 'gone' ? 'нет' : h.hw === 'ok' ? 'есть' : 'не сказано';
    var links = h.links && h.links.length
      ? '<p class="pop-foot"><b>' + Z.pl(h.messages.length, Z.F.msg) + '</b> склеены в одну квартиру: ' +
        h.links.map(function (l) { return l.why.map(function (w) { return esc(w.field) + ' +' + w.w; }).join(', ') + ' = ' + l.total; }).join('; ') + ' (порог 7).</p>'
      : '<p class="pop-foot">Получено в ' + Z.time(last.ts) + ', ' + esc(last.channel || '') + '.</p>';
    return '<div class="pop-head"><div><div class="pop-title">Квартира ' + apt + '</div><div class="pop-where">' + where + '</div></div>' +
      '<span class="pop-lang">' + (LANG[h.lang] || 'Рус') + '</span></div>' +
      '<blockquote class="pop-quote" lang="' + (h.lang === 'kk' ? 'kk' : 'ru') + '">«' + esc(last.text) + '»</blockquote>' +
      '<dl class="pop-x"><div class="pop-x-title">Что понял ' + esc(src) + '</div>' +
      '<dt>Симптомы</dt><dd>' + esc(h.symptoms.map(function (s) { return SYM[s] || s; }).join(', ') || '—') + '</dd>' +
      '<dt>Началось</dt><dd>' + esc(x.onset || 'не указано') + '</dd>' +
      '<dt>Горячая вода</dt><dd>' + hw + '</dd>' +
      (h.indoor_temp != null ? '<dt>В квартире</dt><dd>+' + h.indoor_temp + ' °C</dd>' : '') +
      (h.vulnerable ? '<dt>Жители</dt><dd class="pop-alert">дети, пожилые или больные</dd>' : '') + '</dl>' + links;
  }

  function legend() {
    return '<ul class="xr-legend" aria-label="Обозначения">' +
      '<li><span class="xsw xsw-warm"></span>Тепло</li>' +
      '<li><span class="xsw xsw-cold"><svg width="9" height="9" viewBox="0 0 24 24" aria-hidden="true"><use href="#xr-snow"/></svg></span>Нет тепла</li>' +
      '<li><span class="xsw xsw-leak"></span>Течь</li>' +
      '<li><span class="xsw xsw-hw"></span>Нет горячей воды</li>' +
      '<li><span class="xsw xsw-vuln"></span>Уязвимые жители</li>' +
      '<li><span class="xsw-line flow"></span>Тепло идёт</li>' +
      '<li><span class="xsw-line dead"></span>Стояк без тепла</li>' +
      '<li><span class="xsw xsw-aim"></span>Вероятная причина</li></ul>';
  }

  function patternText(dx) {
    if (dx.pattern === 'stack') return 'Холодные квартиры стоят друг над другом: это один стояк. Остальные квартиры стояка: ' + dx.stack.apartments.join(', ') + '.';
    if (dx.pattern === 'spread') return 'Холодно в разных стояках' + (dx.top_only ? ', в основном на верхних этажах: не хватает давления' : '') + '. Проблема на уровне всего дома или выше.';
    if (dx.pattern === 'single') return 'Пока холодно в одной квартире. Нужен уточняющий вопрос или жалобы соседей.';
    return 'Номера квартир не указаны: фасад не построить, диагноз по другим признакам.';
  }

  /* Вид рентгена: весь дом или один подъезд крупно. В доме с 4 подъездами по 4 квартиры
     на площадке окна иначе получаются по 18 px и номера не читаются.
     По умолчанию — подъезд, где ИИ нашёл стояк или где все холодные квартиры. Выбор диспетчера запоминается по дому. */
  var chosen = {};
  function defaultView(inc, b) {
    if (b.entrances < 2) return 0;
    var dx = inc.dx || {};
    if (dx.kind === 'heating' && dx.best === 'RISER' && dx.stack) return dx.stack.entrance;
    var es = {};
    (dx.cells || []).forEach(function (c) { es[c.entrance] = 1; });
    var k = Object.keys(es);
    return dx.best !== 'CTP' && dx.best !== 'ITP' && k.length === 1 ? +k[0] : 0;
  }
  function viewSwitch(b, only, cold) {
    if (b.entrances < 2) return '';
    var out = '<div class="xr-view" role="group" aria-label="Что показать на рентгене">';
    out += '<button type="button" class="xr-view-btn" data-view="0" aria-pressed="' + (!only) + '">Весь дом</button>';
    for (var e = 1; e <= b.entrances; e++) {
      out += '<button type="button" class="xr-view-btn" data-view="' + e + '" aria-pressed="' + (only === e) + '"' +
        ' aria-label="Подъезд ' + e + (cold[e] ? ', холодных квартир: ' + cold[e] : '') + '">П' + e +
        (cold[e] ? '<span class="xr-view-n" aria-hidden="true">' + cold[e] + '</span>' : '') + '</button>';
    }
    return out + '</div>';
  }

  /* Дом вне справочника: паспорта нет, рентген не строится — честный список квартир */
  function mountTemp(el, inc, S, b, hs) {
    var items = hs.slice().sort(function (a, c) { return (a.apartment || 9999) - (c.apartment || 9999); }).map(function (h) {
      var st = cellState(h, inc), last = S.msgById[h.messages[h.messages.length - 1]] || {};
      var ru = { warm: 'жалоба не про холод', cold: 'нет тепла', leak: 'течь', hw: 'нет горячей воды', split: 'отделена' }[st];
      return '<li class="xt-row" data-state="' + st + '"><b>' + (h.apartment ? 'кв. ' + h.apartment : 'без номера') + '</b>' +
        '<span class="xt-st">' + esc(ru) + (h.messages.length > 1 ? ', ' + Z.pl(h.messages.length, Z.F.msg) : '') + '</span>' +
        '<q lang="' + (h.lang === 'kk' ? 'kk' : 'ru') + '">' + esc(last.text || '') + '</q></li>';
    }).join('');
    el.innerHTML = '<div class="xray xr-temp">' +
      '<div class="xr-head"><span class="xr-title">' + Z.icon('therm', 14) + 'Дом вне справочника</span><span>паспорта дома нет</span></div>' +
      '<p class="xt-note">' + esc(b.temp_note) + ' Жалобы всё равно склеены в один инцидент по адресу «' + esc(b.label_ru) + '».</p>' +
      '<ul class="xt-list">' + items + '</ul></div>';
  }

  function mount(el, inc, S, o) {
    o = o || {};
    Z.popover.hide(true);
    var b = S.ref.byId[inc.building];
    var hs = Object.keys(S.households).map(function (k) { return S.households[k]; }).filter(function (h) { return h.building === inc.building; });
    if (b.temp) { mountTemp(el, inc, S, b, hs); return; }
    var noApt = hs.filter(function (h) { return !h.apartment; }).length;
    var only = chosen[inc.building] != null ? chosen[inc.building] : defaultView(inc, b);
    if (only > b.entrances) only = 0;
    var coldBy = {};
    hs.forEach(function (h) { if (h.pos && cellState(h, inc) !== 'warm') coldBy[h.pos.entrance] = (coldBy[h.pos.entrance] || 0) + 1; });
    var hidden = only ? hs.filter(function (h) { return h.pos && h.pos.entrance !== only && cellState(h, inc) !== 'warm'; }).length : 0;
    var r = svg(inc, b, hs, { animate: !!o.animate, fresh: o.fresh || new Set(), only: only });

    el.innerHTML =
      '<div class="xray' + (o.animate ? '' : ' no-anim') + '">' +
      '<div class="xr-head"><span class="xr-title">' + Z.icon('therm', 14) + 'Тепловой рентген</span><span title="Этаж и подъезд вычислены по паспорту дома из справочника: подъезды × этажи × квартир на этаже, сквозная нумерация">паспорт дома: ' + b.entrances + ' под. × ' + b.floors + ' эт. × ' + b.apts_per_floor + ' кв. · скан ' + Z.time(S.events.length ? S.events[S.events.length - 1].ts : new Date().toISOString()) + '</span></div>' +
      viewSwitch(b, only, coldBy) +
      '<div class="xr-stage' + (only ? ' is-focus' : '') + '">' + r.svg + '</div>' + legend() + '</div>' +
      '<p class="xr-caption">' + esc(patternText(inc.dx)) + (noApt ? ' Ещё ' + Z.pl(noApt, Z.F.apt) + ' без номера: на фасаде не показаны.' : '') +
      (hidden ? ' В других подъездах ещё ' + Z.pl(hidden, Z.F.apt) + ' с жалобами: выберите «Весь дом».' : '') + '</p>';

    Z.$$('.xr-view-btn', el).forEach(function (btn) {
      btn.addEventListener('click', function () {
        chosen[inc.building] = +btn.getAttribute('data-view');
        mount(el, inc, S, { animate: false, fresh: o.fresh });
        var again = Z.$('.xr-view-btn[data-view="' + chosen[inc.building] + '"]', el);
        if (again) again.focus();
      });
    });

    var root = Z.$('.xr-svg', el), apts = Z.$$('.apt', root), byApt = {};
    hs.forEach(function (h) { if (h.apartment) byApt[h.apartment] = h; });
    var start = (r.firstAlert && Z.$('.apt[data-apt="' + r.firstAlert + '"]', root)) || apts[0];
    if (start) start.setAttribute('tabindex', '0');

    function content(g) { var a = +g.getAttribute('data-apt'); return popoverHtml(b, a, byApt[a], S); }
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
    root.addEventListener('click', function (e) { var g = e.target.closest('.apt'); if (g) pin(g); });
    root.addEventListener('keydown', function (e) {
      var g = e.target.closest('.apt');
      if (!g) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pin(g); return; }
      var i = apts.indexOf(g), row = r.cols, j = i;
      if (e.key === 'ArrowRight') { if (i % row < row - 1) j = i + 1; }
      else if (e.key === 'ArrowLeft') { if (i % row > 0) j = i - 1; }
      else if (e.key === 'ArrowDown') j = Math.min(apts.length - 1, i + row);
      else if (e.key === 'ArrowUp') j = Math.max(0, i - row);
      else if (e.key === 'Home') j = i - (i % row);
      else if (e.key === 'End') j = i - (i % row) + row - 1;
      else return;
      e.preventDefault();
      Z.popover.hide(true);
      apts[j].focus();
    });
  }

  Z.facade = { mount: mount };
})();
