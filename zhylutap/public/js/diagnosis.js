/* Сцена инцидента: заголовок с приоритетом, тепловой рентген, диагноз ИИ, вопрос жителю, оппонент, «почему», склейка.
   Основа панели диагноза — js/diagnosis.js фронтенда команды (пиктограммы, полоски вероятностей, один умный вопрос). */
(function () {
  var Z = (window.Z = window.Z || {});
  var esc = Z.esc, icon = Z.icon;

  function topH(p) { return Z.HYP.reduce(function (a, h) { return p[h] > p[a] ? h : a; }, Z.HYP[0]); }

  function prioChips(p) {
    if (!p || !p.reasons.length) return '';
    return '<ul class="chips" aria-label="Почему выше в очереди">' + p.reasons.map(function (r) {
      var ic = /уязвим/.test(r) ? 'child' : /°|темп/.test(r) ? 'therm' : /повтор/.test(r) ? 'loop' : /ЦТП/.test(r) ? 'warn' : 'dot';
      return '<li class="chip chip-alert">' + icon(ic, 14) + esc(r) + '</li>';
    }).join('') + '</ul>';
  }

  /* Короткий вывод в шапке: виден сразу, даже когда карточка диагноза ниже рентгена */
  function brief(inc) {
    var dx = inc.dx, heat = dx.kind === 'heating';
    return '<div class="dx-brief">' + Z.pictogram(Z.kindOf(inc)) + '<div><span>Вероятная причина</span><b>' + esc(Z.kindTitle(inc)) + (heat ? ' <em>' + Z.pct(dx.confidence) + '</em>' : '') + '</b>' +
      '<span>' + esc(dx.action.who) + '</span></div></div>';
  }

  function header(inc, S) {
    var b = S.ref.byId[inc.building], dx = inc.dx;
    var ctp = S.ctps[b.ctp];
    var ctpConfirmed = S.notices.some(function (n) { return n.type === 'ctp' && n.ctp === b.ctp; });
    var act;
    if (inc.confirmed) {
      act = '<span class="state-pill">' + icon('check', 14) + 'Подтверждено</span>' +
        '<button type="button" class="btn btn-ghost" data-act="resolve" data-scope="' + (ctpConfirmed ? 'ctp' : 'b') + '">' + icon('wrench', 16) + 'Ремонт выполнен</button>';
    } else if (dx.best === 'CTP' && ctp && ctp.alert) {
      act = '<button type="button" class="btn btn-danger" data-act="confirm-ctp">' + icon('warn', 16) + 'Подтвердить аварию ' + esc(b.ctp) + '</button>';
    } else {
      act = '<button type="button" class="btn btn-primary" data-act="confirm-b">' + icon('check', 16) + 'Подтвердить инцидент</button>';
    }
    var reopened = inc.reopened
      ? '<p class="banner banner-alert">' + icon('loop', 16) + '<span>Снова холодно после «' + esc(inc.reopened.label) + '» (' + Z.time(inc.reopened.at) + '). Повторная жалоба, приоритет повышен.</span></p>'
      : '';
    return '<header class="inc-head">' +
      '<div class="inc-title"><p class="kicker">' + esc(b.ctp) + ', первая жалоба в ' + Z.time(inc.first_ts) + (inc.split_from ? ', отделённая' : '') + '</p>' +
      '<h1 id="inc-title" tabindex="-1">' + esc(b.label_ru) + '</h1>' +
      '<p class="inc-facts"><span lang="kk">' + esc(b.label_kz) + '</span><span><b>' + (function (c) { return c.n ? Z.pl(c.n, Z.F.apt) + (c.u ? ' +' + c.u + ' без номера' : '') : Z.pl(c.u, ['жалоба', 'жалобы', 'жалоб']) + ' без номера квартиры'; })(Z.aptCount(inc, S)) + '</b> из ' + Z.pl(inc.messages.length, Z.F.msg) + '</span></p>' +
      prioChips(inc.priority) + '</div>' +
      '<div class="inc-actions">' + brief(inc) + act + '</div></header>' + reopened;
  }

  function verdict(inc, S, ans) {
    var dx = inc.dx;
    if (dx.kind !== 'heating') {
      return '<section class="card verdict" aria-labelledby="dx-title"><p class="kicker">Вероятная причина</p>' +
        '<h2 class="dx-title" id="dx-title">' + (dx.kind === 'leak' ? 'Течь, не отопление' : 'Нет горячей воды') + '</h2>' +
        '<div class="dispatch"><div class="dispatch-who">' + icon('wrench', 18) + esc(dx.action.who) + '</div><p>' + esc(dx.action.text) + '</p></div></section>';
    }
    var before = ans ? ans.before : null;
    var hyps = Z.HYP.map(function (h) {
      var lead = h === dx.best, K = Z.KINDS[h], p = dx.posterior[h];
      var from = before ? before[h] : p;
      return '<li class="hyp" data-lead="' + lead + '" data-kind="' + h + '">' + Z.pictogram(h === 'ITP' && dx.top_only ? 'TOP' : h) +
        '<span class="hyp-name">' + esc(K.label) + '<small>' + esc(K.hint) + '</small></span>' +
        '<span class="hyp-track" aria-hidden="true"><span class="hyp-bar" style="--p:' + (from * 100).toFixed(1) + '%" data-to="' + (p * 100).toFixed(1) + '"></span>' +
        (before ? '<span class="hyp-ghost" style="left:' + (before[h] * 100).toFixed(1) + '%"></span>' : '') + '</span>' +
        '<span class="hyp-p">' + Z.pct(p) + '</span></li>';
    }).join('');
    return '<section class="card verdict" aria-labelledby="dx-title">' +
      '<div class="dx-row"><div><p class="kicker">Где сломалось: вероятная причина</p><h2 class="dx-title" id="dx-title">' + esc(Z.kindTitle(inc)) + '</h2></div>' +
      '<div class="dx-conf"><b>' + Z.pct(dx.confidence) + '</b>уверенность</div></div>' +
      '<div class="dispatch"><div class="dispatch-who">' + icon('wrench', 18) + esc(dx.action.who) + '</div><p>' + esc(dx.action.text) + '</p></div>' +
      (dx.need_apartments ? '<p class="banner banner-warn">' + icon('warn', 16) + '<span>Мало данных: у большинства жалоб нет номера квартиры. Вывод сделан по числу жалоб и подъездам из текста. Спросите номер квартиры, тогда появится узор на рентгене.</span></p>' : '') +
      '<h3 class="sec-h">Вероятности по уровням сети, от ЦТП до квартиры</h3>' +
      '<ul class="hyps">' + hyps + '</ul>' +
      (before ? '<p class="hint">Пунктир — вероятности до ответа жителя.</p>' : '') + '</section>';
  }

  function question(inc, S, ans) {
    var dx = inc.dx, q = dx.question;
    var done = ans
      ? '<p class="banner banner-ok">' + icon('check', 16) + '<span>Ответ «' + esc(ans.text) + '» понят как <b>' + (ans.answer === 'yes' ? 'да' : ans.answer === 'no' ? 'нет' : 'непонятно') + '</b> (' + (ans.source === 'llm' ? 'ИИ' : 'правила') + (ans.explanation ? ': ' + esc(ans.explanation) : '') + ').</span></p>'
      : '';
    if (!q) {
      var why = dx.kind !== 'heating' ? 'Отделённая жалоба другого типа: передать профильной службе.'
        : 'Уточнять не нужно: уверенность ' + Z.pct(dx.confidence) + (dx.confidence >= 0.85 ? ', вопрос почти ничего не добавит.' : '. Ни один вопрос заметно не сужает версии.');
      return '<section class="card ask" aria-labelledby="ask-title"><h3 class="sec-h" id="ask-title">Вопрос жителю</h3>' + done + '<p class="muted">' + esc(why) + '</p></section>';
    }
    var h0 = S.households[inc.households[0]], kk = h0 && (h0.lang === 'kk' || h0.lang === 'mixed');
    var y = topH(q.if_yes), nn = topH(q.if_no);
    var alts = 1 + (dx.question_alternatives ? dx.question_alternatives.length : 0);
    return '<section class="card ask" aria-labelledby="ask-title">' +
      '<h3 class="sec-h" id="ask-title">' + icon('sparkle', 15) + 'Один вопрос жителю</h3>' + done +
      '<p class="ask-q" lang="' + (kk ? 'kk' : 'ru') + '">' + esc(kk ? q.kz : q.ru) + '</p>' +
      '<p class="ask-alt" lang="' + (kk ? 'ru' : 'kk') + '">' + esc(kk ? q.ru : q.kz) + '</p>' +
      '<p class="ask-why" title="Прирост информации: ' + String(Math.round(q.gain * 100) / 100).replace('.', ',') + ' бит">' + (alts > 1 ? 'Из ' + alts + ' возможных вопросов этот лучше всего отделяет одну причину от другой: ответ сразу покажет, кого отправлять.' : 'Ответ на этот вопрос сразу покажет, кого отправлять.') + '</p>' +
      '<div class="ask-fork"><div><span>Если «да»</span><b>' + esc(Z.KINDS[y].label) + ' ' + Z.pct(q.if_yes[y]) + '</b></div><div><span>Если «нет»</span><b>' + esc(Z.KINDS[nn].label) + ' ' + Z.pct(q.if_no[nn]) + '</b></div></div>' +
      '<form class="ask-form" data-q="' + esc(q.id) + '"><label class="sr" for="ask-text">Ответ жителя своими словами</label>' +
      '<input id="ask-text" type="text" autocomplete="off" placeholder="Ответ жителя своими словами: «иә, жоғарғы қабатта да суық»">' +
      '<button type="submit" class="btn btn-primary">Применить ответ</button></form>' +
      '<div class="ask-quick" role="group" aria-label="Быстрый ответ"><button type="button" class="btn btn-ghost btn-sm" data-quick="да">Да</button><button type="button" class="btn btn-ghost btn-sm" data-quick="нет">Нет</button><button type="button" class="btn btn-ghost btn-sm" data-quick="не знаю">Не знаю</button></div>' +
      '</section>';
  }

  function opponent(inc, S) {
    var ch = inc.challenge_llm && !inc.challenge_llm.none ? inc.challenge_llm : inc.challenge;
    var none = inc.challenge_llm && inc.challenge_llm.none;
    var askAi = S.llm.enabled && !inc.split_from ? '<button type="button" class="btn btn-ghost btn-sm" data-act="challenge">' + icon('sparkle', 14) + 'Спросить ИИ-оппонента</button>' : '';
    if (!ch) {
      return '<section class="card" aria-labelledby="opp-title"><h3 class="sec-h" id="opp-title">Оппонент склейки</h3>' +
        '<p class="muted">' + (none ? esc(inc.challenge_llm.reason) : 'Не нашёл жалоб, которые не вписываются в инцидент.') + '</p>' + askAi + '</section>';
    }
    return '<section class="card opp" aria-labelledby="opp-title"><h3 class="sec-h" id="opp-title">' + icon('split', 15) + 'Оппонент: эта жалоба, похоже, про другое</h3>' +
      '<blockquote class="quote"><span class="quote-who">кв. ' + esc(ch.apartment == null ? '?' : ch.apartment) + ' · ' + (ch.source === 'llm' ? 'ИИ' : 'правила') + '</span>«' + esc(ch.quote) + '»</blockquote>' +
      '<p>' + esc(ch.reason) + '</p>' +
      '<div class="row"><button type="button" class="btn btn-danger btn-sm" data-act="split" data-hh="' + esc(ch.household) + '">' + icon('split', 14) + 'Разделить</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-act="keep" data-hh="' + esc(ch.household) + '">Оставить в инциденте</button>' +
      (S.llm.enabled && ch.source !== 'llm' ? askAi : '') + '</div>' +
      '<p class="hint">Решение диспетчера пишется как разметка для дообучения.</p></section>';
  }

  function evidence(inc) {
    var dx = inc.dx;
    if (!dx.evidence || !dx.evidence.length) return '';
    var steps = dx.evidence.map(function (e) {
      var t = topH(e.after), p = e.after[t];
      return '<li><span class="ev-dot" aria-hidden="true"></span><span class="ev-text">' + esc(e.label) + '</span>' +
        '<span class="ev-after"><span class="ev-bar" aria-hidden="true"><i style="width:' + (p * 100).toFixed(1) + '%"></i></span>' + esc(Z.KINDS[t].label) + ' ' + Z.pct(p) + '</span></li>';
    }).join('');
    return '<section class="card" aria-labelledby="ev-title"><h3 class="sec-h" id="ev-title">Почему такой вывод</h3>' +
      '<p class="hint">Каждый факт сдвигает вероятности. Справа — лидер после этого шага.</p><ol class="chain">' + steps + '</ol></section>';
  }

  function merge(inc, S) {
    var rows = inc.households.map(function (k) { return S.households[k]; }).filter(Boolean)
      .sort(function (a, b) { return (a.apartment || 9999) - (b.apartment || 9999); })
      .map(function (h) {
        var link = h.links.length ? h.links.map(function (l) { return l.why.map(function (w) { return esc(w.field) + ' +' + w.w; }).join(' · ') + ' = <b>' + l.total + '</b>'; }).join('; ') : '';
        return '<li><span class="mg-apt">' + (h.apartment ? 'кв. ' + h.apartment : 'без кв.') + '</span>' +
          '<span class="mg-pos">' + (h.pos ? 'п. ' + h.pos.entrance + ', эт. ' + h.pos.floor : h.whole_building ? 'весь дом (обзвон)' : '—') + '</span>' +
          '<span class="mg-n">' + h.messages.length + '</span>' +
          '<span class="mg-why">' + (link || esc(h.symptoms.map(function (s) { return Z.SYM[s] || s; }).join(', '))) + '</span></li>';
      }).join('');
    return '<section class="card" aria-labelledby="mg-title"><h3 class="sec-h" id="mg-title">Склейка: квартиры в инциденте</h3>' +
      '<p class="hint">Повторы одной квартиры склеиваются, если вес совпадения ≥ 7: адрес +3, квартира +4,5, телефон +6.</p>' +
      '<ul class="merge"><li class="mg-head"><span>Квартира</span><span>Где</span><span>Сообщ.</span><span>Почему склеено</span></li>' + rows + '</ul></section>';
  }

  function render(el, S, ui) {
    var inc = ui.selected && S.incidents[ui.selected];
    if (!inc) {
      var started = S.messages.length > 0;
      el.innerHTML = '<div class="empty">' +
        '<svg class="empty-art" viewBox="0 0 120 96" width="120" height="96" aria-hidden="true">' +
        [0, 1, 2, 3].map(function (r) { return [0, 1, 2, 3, 4].map(function (c) { return '<rect x="' + (10 + c * 21) + '" y="' + (6 + r * 21) + '" width="16" height="16" rx="3" class="' + (c === 2 && r > 0 ? 'e-cold' : 'e-warm') + '"/>'; }).join(''); }).join('') + '</svg>' +
        '<h1>' + (started ? 'Инцидентов пока нет' : 'Диспетчерская ждёт жалоб') + '</h1>' +
        '<p>' + (started ? 'Сообщения разобраны, но ни одно пока не сложилось в инцидент. Проверьте входящие: там может не хватать адреса.'
          : 'Запустите поток: в диспетчерскую начнут приходить синтетические обращения жителей Атырау на русском и казахском. ЖылуТап склеит их по квартирам и домам и найдёт, где авария: в квартире, на стояке, в тепловом узле или на ЦТП.') + '</p>' +
        (started ? '' : '<button type="button" class="btn btn-primary btn-lg" data-act="play">' + icon('play', 16) + 'Запустить поток жалоб</button>') + '</div>';
      return;
    }
    var ans = ui.lastAnswer && ui.lastAnswer.incident === inc.id ? ui.lastAnswer : null;
    el.innerHTML = header(inc, S) +
      '<div class="stage-grid"><div class="xray-wrap" id="xray"></div>' +
      '<div class="dx-col">' + verdict(inc, S, ans) + question(inc, S, ans) + '</div></div>' +
      '<div class="stage-more">' + opponent(inc, S) + evidence(inc) + merge(inc, S) + '</div>';
    Z.facade.mount(Z.$('#xray', el), inc, S, { animate: ui.animate, fresh: ui.fresh });

    // полоски вероятностей едут от «до ответа» к «после»
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        Z.$$('.hyp-bar[data-to]', el).forEach(function (bar) { bar.style.setProperty('--p', bar.dataset.to + '%'); });
      });
    });
  }

  Z.stage = { render: render };
})();
