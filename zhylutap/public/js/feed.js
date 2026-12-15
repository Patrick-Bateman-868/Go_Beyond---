/* Левая колонка: список инцидентов по приоритету и входящие сообщения с тем, что из них достал ИИ. */
(function () {
  var Z = (window.Z = window.Z || {});
  var esc = Z.esc, icon = Z.icon;
  var STATUS = { queued: 'в очереди', absorbed: 'в аварии', needs_address: 'нужен адрес', urgent_other: 'газ → 104', not_heating: 'не отопление', ignored: 'не жалоба', resolved: 'закрыто ремонтом', needs_review: 'проверить вручную' };
  var LANG = { ru: 'рус', kk: 'қаз', mixed: 'қаз+рус' };

  Z.incSort = function (a, b) {
    return (b.priority ? b.priority.score : 0) - (a.priority ? a.priority.score : 0) || b.households.length - a.households.length;
  };

  function incRow(inc, S, sel) {
    var b = S.ref.byId[inc.building], dx = inc.dx, heat = dx.kind === 'heating';
    var label = heat ? Z.KINDS[dx.best].label : dx.kind === 'leak' ? 'Течь' : 'ГВС';
    var p = inc.priority || { reasons: [] };
    var flags = [];
    if (p.vulnerable) flags.push('<span class="flag flag-alert" title="Уязвимые жители">' + icon('child', 13) + '<span class="sr">уязвимые жители</span></span>');
    if (p.min_temp != null) flags.push('<span class="flag flag-cold">+' + p.min_temp + '°</span>');
    if (inc.reopened) flags.push('<span class="flag flag-alert" title="Повторно после ремонта">' + icon('loop', 13) + '<span class="sr">повторно после ремонта</span></span>');
    if (inc.confirmed) flags.push('<span class="flag flag-ok">' + icon('check', 13) + 'подтверждено</span>');
    else if (dx.question) flags.push('<span class="flag">' + icon('sparkle', 13) + 'вопрос</span>');
    if ((inc.challenge || (inc.challenge_llm && !inc.challenge_llm.none)) && !inc.confirmed) flags.push('<span class="flag flag-warn">' + icon('split', 13) + 'склейка?</span>');
    return '<li><button type="button" class="inc" data-inc="' + esc(inc.id) + '" aria-current="' + (sel ? 'true' : 'false') + '">' +
      Z.pictogram(Z.kindOf(inc)) +
      '<span class="inc-main"><span class="inc-name">' + esc(Z.short(b.label_ru)) + (inc.split_from ? ' <small>отделено</small>' : '') + '</span>' +
      '<span class="inc-sub">' + Z.aptCount(inc, S).text + ', ' + inc.messages.length + ' сообщ., ' + esc(b.ctp) + '</span>' +
      (flags.length ? '<span class="flags">' + flags.join('') + '</span>' : '') + '</span>' +
      '<span class="inc-dx" data-kind="' + (heat ? dx.best : 'OTHER') + '"><b>' + esc(label) + '</b>' + (heat ? '<span>' + Z.pct(dx.confidence) + '</span><i class="conf" style="--w:' + (dx.confidence * 100).toFixed(0) + '%"></i>' : '') + '</span>' +
      '</button></li>';
  }

  function renderIncidents(el, S, ui) {
    var list = Object.keys(S.incidents).map(function (k) { return S.incidents[k]; }).sort(Z.incSort);
    if (!list.length) {
      el.innerHTML = '<p class="rail-empty">' + (S.messages.length ? 'Инцидентов нет: сообщения ждут адреса или это не отопление.' : 'Инцидентов пока нет. Запустите поток жалоб.') + '</p>';
      return;
    }
    el.innerHTML = '<p class="rail-note">Сначала самые срочные: уязвимые жители, температура в квартире, повтор после ремонта, масштаб.</p>' +
      '<ul class="inc-list">' + list.map(function (i) { return incRow(i, S, i.id === ui.selected); }).join('') + '</ul>';
  }

  function tags(m, S) {
    var e = m.ext || {}, b = m.building ? S.ref.byId[m.building] : null, t = [];
    var src = { llm: ['t-ai', 'ИИ'], dispatcher: ['t-ai', 'диспетчер'] }[m.ext_source] || ['t-rules', 'правила'];
    t.push('<span class="tag ' + src[0] + '">' + src[1] + '</span>');
    if (e.vulnerable) t.push('<span class="tag t-alert">' + icon('child', 12) + 'уязвимые</span>');
    if (typeof e.indoor_temp === 'number') t.push('<span class="tag t-cold">+' + e.indoor_temp + ' °C дома</span>');
    if (b) t.push('<span class="tag t-addr">' + esc(Z.short(b.label_ru)) + (e.apartment ? ', кв. ' + e.apartment : '') + '</span>');
    if (b && b.temp) t.push('<span class="tag t-warn" title="' + esc(b.temp_note) + '">дом вне справочника</span>');
    else if (e.category === 'heating') t.push('<span class="tag t-alert">адрес не найден</span>');
    (e.symptoms || []).forEach(function (s) {
      if (s === 'hot_water_ok') return;
      t.push('<span class="tag ' + (s === 'leak' ? 't-leak' : s === 'no_hot_water' ? 't-hw' : 't-cold') + '">' + esc(Z.SYM[s] || s) + '</span>');
    });
    if (e.onset) t.push('<span class="tag">' + esc(e.onset) + '</span>');
    if (e.lang) t.push('<span class="tag">' + (LANG[e.lang] || esc(e.lang)) + '</span>');
    return t.join('');
  }

  function askBox(m, S) {
    var e = m.ext || {}, kk = e.lang === 'kk' || e.lang === 'mixed';
    var hh = S.hhOfMsg[m.id];
    var q = null;
    var sg = m.status === 'needs_address' && m.suggest ? m.suggest : null;
    if (sg)
      q = kk ? '«' + (e.street_raw || '') + ' ' + e.house + '» мекенжайы «' + sg.label + '» сияқты. Осы ма?' : 'Похоже на «' + sg.label + '»' + (sg.building ? '' : ' (такого дома нет в справочнике)') + '. Это он?';
    else if (m.status === 'needs_address' && e && e.street && e.house)
      q = kk ? e.street + ' ' + e.house + ' үйі анықтамалықта жоқ. Үй нөмірін, литерін немесе корпусын нақтылаңызшы.' : 'Дома «' + e.street + ' ' + e.house + '» нет в справочнике. Уточните номер дома, литеру или корпус.';
    else if (m.status === 'needs_address') q = kk ? 'Мекенжайыңызды нақтылаңызшы: көше, үй, пәтер нөмірі.' : 'Уточните, пожалуйста, адрес: улица, дом, квартира.';
    else if (m.status === 'needs_review') q = 'Правила не поняли, про что это сообщение. Если про отопление, допишите со слов жителя, что случилось.';
    else if (m.status === 'queued' && m.ext && m.ext.category === 'heating' && !m.ext.whole_building && hh && !hh.apartment) q = kk ? 'Пәтер нөміріңізді жазыңызшы.' : 'Уточните, пожалуйста, номер квартиры.';
    if (!q) return '';
    return '<form class="clarify" data-msg="' + esc(m.id) + '"><p><b>' + esc(q) + '</b> Ответ жителя вводит диспетчер или он приходит в чат.</p>' +
      '<div class="row"><label class="sr" for="cl-' + esc(m.id) + '">Ответ жителя</label><input id="cl-' + esc(m.id) + '" type="text" autocomplete="off" placeholder="' + (m.status === 'needs_address' ? 'напр. Исатая 22 кв 15' : m.status === 'needs_review' ? 'напр. батареи холодные' : 'напр. кв 15') + '">' +
      '<button type="submit" class="btn btn-primary btn-sm">Уточнить</button>' +
      (sg ? '<button type="button" class="btn btn-ghost btn-sm" data-suggest="' + esc(sg.street + ' ' + sg.house) + '">Да, ' + esc(sg.label) + '</button>' : '') + '</div></form>';
  }

  function renderInbox(el, S, ui) {
    var hide = Z.$('#hide-done').checked;
    var list = S.messages.slice().reverse().filter(function (m) { return !(hide && ['absorbed', 'ignored', 'resolved'].indexOf(m.status) >= 0); });
    if (!list.length) { el.innerHTML = '<p class="rail-empty">Пока пусто. Нажмите «Поток жалоб».</p>'; return; }
    el.innerHTML = '<ul class="msgs">' + list.map(function (m) {
      var note = m.status === 'absorbed' ? '<span class="tag t-ok">' + icon('check', 12) + 'в подтверждённой аварии</span>' : m.status === 'resolved' ? '<span class="tag t-ok">закрыто ремонтом</span>' : '';
      return '<li class="msg" data-status="' + m.status + '"' + (ui.fresh.has(m.id) ? ' data-fresh="true"' : '') + '>' +
        '<div class="msg-meta"><span>' + esc(m.id) + ' · ' + esc(m.channel || '') + ' · ' + Z.time(m.ts) + '</span><span class="st st-' + m.status + '">' + esc(STATUS[m.status] || '') + '</span></div>' +
        '<p class="msg-text">' + (m.sender ? '<b>' + esc(m.sender) + ':</b> ' : '') + esc(m.text) + '</p>' +
        (m.status === 'urgent_other' ? '<p class="banner banner-alert">' + icon('gas', 15) + '<span>Запах газа: передать в 104 немедленно.</span></p>' : '') +
        '<div class="tags">' + tags(m, S) + note + '</div>' + askBox(m, S) + '</li>';
    }).join('') + '</ul>';
  }

  Z.feed = { renderIncidents: renderIncidents, renderInbox: renderInbox };
})();
