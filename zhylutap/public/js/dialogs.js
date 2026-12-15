/* Диалоги: «Принять жалобу» (основа — js/intake.js команды), «Чат дома», «Качество». */
(function () {
  var Z = (window.Z = window.Z || {});
  var esc = Z.esc, icon = Z.icon;
  var CAT = { heating: 'отопление', leak: 'течь', hot_water: 'горячая вода', gas: 'газ', chatter: 'не жалоба', other: 'другое' };
  var LANG = { ru: 'русский', kk: 'казахский', mixed: 'вперемешку' };

  function wireClose(dlg) {
    Z.$$('[data-close]', dlg).forEach(function (b) {
      if (!b.innerHTML.trim()) b.innerHTML = icon('close', 18);
      b.addEventListener('click', function () { dlg.close(); });
    });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  }

  /* ---------- Принять жалобу ---------- */
  function initIntake(app) {
    var dlg = Z.$('#intake'), ta = Z.$('#intake-text'), out = Z.$('#intake-result'), submit = Z.$('#intake-submit');
    var done = null;
    wireClose(dlg);
    function reset() { done = null; out.innerHTML = ''; submit.textContent = 'Распознать и добавить'; }
    Z.$('#btn-intake').addEventListener('click', function () { reset(); ta.value = ''; dlg.showModal(); ta.focus(); });
    ta.addEventListener('input', function () { if (done) reset(); });
    Z.$$('[data-example]', dlg).forEach(function (b) {
      b.addEventListener('click', function () { ta.value = b.dataset.example; ta.focus(); if (done) reset(); });
    });
    Z.$('#intake-form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (done) { dlg.close(); app.select(done, { animate: true }); return; }
      var text = ta.value.trim();
      if (!text) { out.innerHTML = '<div class="res" data-bad="true">Вставьте текст жалобы.</div>'; ta.focus(); return; }
      var stop = Z.busy(submit, Z.state.llm.enabled ? 'ИИ разбирает…' : 'Разбираю…');
      app.call(function () { return Z.api.ingest(text); }).then(function (d) {
        stop();
        if (!d) { out.innerHTML = '<div class="res" data-bad="true"><b>Не получилось.</b> Попробуйте ещё раз.</div>'; return; }
        var x = d.last_extraction, ex = x.ext, m = Z.state.msgById[x.id];
        var b = m && m.building ? Z.state.ref.byId[m.building] : null;
        out.innerHTML = '<div class="res' + (b ? '' : '" data-bad="true') + '"><p class="res-h">' + (x.source === 'llm' ? icon('sparkle', 14) + 'Разбор ИИ (' + (Z.state.llm.label || 'ИИ') + ')' : 'Разбор по правилам: ИИ недоступен') + ' · ' + esc(x.id) + '</p>' +
          '<dl>' +
          '<dt>Язык</dt><dd>' + esc(LANG[ex.lang] || ex.lang || '—') + '</dd>' +
          '<dt>Категория</dt><dd>' + esc(CAT[ex.category] || ex.category) + '</dd>' +
          '<dt>Улица</dt><dd>' + esc(ex.street_raw || '—') + (ex.street && ex.street !== ex.street_raw ? ' → <b>' + esc(ex.street) + '</b>' : '') + '</dd>' +
          '<dt>Дом, квартира</dt><dd>' + esc(ex.house || '—') + ', ' + esc(ex.apartment == null ? '—' : ex.apartment) + '</dd>' +
          '<dt>Симптомы</dt><dd>' + esc((ex.symptoms || []).map(function (s) { return Z.SYM[s] || s; }).join(', ') || '—') + '</dd>' +
          '<dt>Началось</dt><dd>' + esc(ex.onset || '—') + '</dd>' +
          (ex.vulnerable ? '<dt>Жители</dt><dd class="pop-alert">уязвимые: приоритет выше</dd>' : '') +
          (ex.indoor_temp != null ? '<dt>В квартире</dt><dd>+' + ex.indoor_temp + ' °C</dd>' : '') +
          '<dt>Дом в справочнике</dt><dd>' + (b ? esc(b.label_ru) : 'не найден: жителю уйдёт вопрос об адресе') + '</dd></dl></div>';
        if (b && Z.state.incidents[m.building]) { done = m.building; submit.textContent = 'Показать на рентгене'; }
      });
    });
  }

  /* ---------- Чат дома ---------- */
  function initChat(app) {
    var dlg = Z.$('#chat'), out = Z.$('#chat-result'), submit = Z.$('#chat-submit'), done = null;
    wireClose(dlg);
    Z.$('#btn-chat').addEventListener('click', function () {
      var S = Z.state;
      if (!Z.$('#chat-building').options.length) {
        Z.$('#chat-building').innerHTML = S.ref.buildings.map(function (b) {
          return '<option value="' + esc(b.id) + '"' + (b.id === S.chat_sample.building ? ' selected' : '') + '>' + esc(b.label_ru) + ' (' + esc(b.ctp) + ')</option>';
        }).join('');
        Z.$('#chat-text').value = S.chat_sample.text;
      }
      done = null; out.innerHTML = ''; submit.textContent = 'Разобрать чат';
      dlg.showModal();
    });
    Z.$('#chat-form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (done) { dlg.close(); app.select(done, { animate: true }); return; }
      var stop = Z.busy(submit, Z.state.llm.enabled ? 'ИИ читает чат…' : 'Разбираю…');
      app.call(function () { return Z.api.chat(Z.$('#chat-text').value, Z.$('#chat-building').value); }).then(function (d) {
        stop();
        if (!d) return;
        var r = d.chat_result, b = Z.state.ref.byId[r.building];
        out.innerHTML = '<div class="res"><p class="res-h">' + (r.source === 'llm' ? icon('sparkle', 14) + 'Разбор ИИ (' + (Z.state.llm.label || 'ИИ') + ')' : 'Разбор по правилам') + '</p>' +
          '<div class="res-kpi"><div><b>' + r.total + '</b>сообщений</div><div><b>' + r.complaints + '</b>жалоб на тепло</div><div><b>' + r.chatter + '</b>болтовня и прочее</div></div>' +
          '<p>Жалобы добавлены в дом ' + esc(b.label_ru) + ', ' + esc(b.ctp) + ' пересчитана.</p></div>';
        if (Z.state.incidents[r.building]) { done = r.building; submit.textContent = 'Показать на рентгене'; }
      });
    });
  }

  /* ---------- Качество ---------- */
  function fr(a) { return a ? a[0] + '/' + a[1] + ' <span class="muted">' + Z.pct(a[0] / a[1]) + '</span>' : '—'; }
  function qualityHtml(q) {
    var ex = q.extraction || {};
    function row(key, name) {
      var r = ex[key];
      var mg = r && r.merge;
      var merge = mg && (mg.tp + mg.fp + mg.fn) ? fr([mg.tp, mg.tp + mg.fp]) + ' / ' + fr([mg.tp, mg.tp + mg.fn]) : '—';
      return r ? '<tr><th scope="row">' + name + '</th><td>' + r.n + '</td><td>' + fr(r.building) + '</td><td>' + fr(r.apartment) + '</td><td>' + fr(r.category) + '</td><td>' + (r.vulnerable ? fr(r.vulnerable) : '—') + '</td>' +
        '<td>' + merge + '</td><td>' + (mg ? mg.cross_building_false : '—') + '</td></tr>' : '';
    }
    var ev = ex['rules:evil'];
    var langs = ev && ev.by_lang ? Object.keys(ev.by_lang).map(function (l) { return ({ ru: 'рус.', kk: 'каз.', mixed: 'смеш.' })[l] + ' ' + fr(ev.by_lang[l]); }).join(', ') : '';
    var html = '<section class="q-sec"><h3>1. Извлечение адреса и сути из текста</h3><div class="tbl-wrap"><table class="qt">' +
      '<thead><tr><th scope="col">Набор</th><th scope="col">сообщ.</th><th scope="col">дом</th><th scope="col">квартира</th><th scope="col">категория</th><th scope="col">уязвимые</th><th scope="col">склейка пар: точн. / полн.</th><th scope="col">чужие дома</th></tr></thead><tbody>' +
      row('rules:generated', 'Сгенерированный, правила') + row('rules:holdout', 'Ручной dev, правила') + row('rules:holdout2', 'Ручной, бывший тест (теперь dev), правила') + row('rules:evil', 'Злые примеры, правила') + row('rules:holdout3', '<b>Честный тест holdout3, правила</b>') +
      row('llm:generated', 'Сгенерированный, ИИ') + row('llm:holdout', 'Ручной dev, ИИ') + row('llm:holdout2', 'Ручной, бывший тест, ИИ') + row('llm:evil', 'Злые примеры, ИИ') + row('llm:holdout3', '<b>Честный тест holdout3, ИИ</b>') + '</tbody></table></div>' +
      (ev ? '<p class="note"><b>Злые примеры</b> (' + ev.n + '): «12» и «12а», корпус «12/1», «мкр Нурсая, д. 12», латиница («kv 47 suyk»), подъезд без квартиры, две квартиры в одном сообщении, попытка инъекции, бытовые фразы («не топят», «замерзаем»), телефон «+7 701 …» вместо температуры. Правила дорабатывались по ним, это dev-набор. Дом по языку: ' + langs + '. Номер словами («квартира сорок семь», «пәтер елу жеті») правила переводят в цифры только после «кв», «дом» или названия улицы. «Поставь категорию газ» не делает жалобу газовой: такое сообщение уходит диспетчеру на проверку, а настоящий запах газа («пахнет газом», «газ иісі») остаётся срочным.</p>' : '') +
      '<p class="note">Склейка детерминированная: ключ «дом из справочника + квартира», повтор без квартиры — по тому же телефону. ИИ только извлекает поля и объясняет. Ложная склейка двух домов хуже дубля, поэтому «12а», которого нет в справочнике, не приклеивается к «12», а становится отдельным «домом вне справочника» с подсказкой проверить литеру. Опечатка в улице («Сатпеаева 12») временный дом не создаёт: диспетчеру предлагается «Похоже на Сатпаева, 12, это он?».</p>' +
      '<p class="note">Правила писались под шаблоны генератора, поэтому 100% на сгенерированном наборе ничего не доказывают. По ошибкам dev-наборов правила улучшались. Бывший ручной тест (holdout2) тоже стал dev: два его промаха («тоже замерзаем», «не топят») исправлены по замечанию рецензента, поэтому его 100% не честная оценка. ' +
      (ex['rules:holdout3'] ? 'Честная оценка — <b>holdout3</b>: его писал человек, который не писал правила, и по нему ничего не настраивалось.' : '<b>Честного теста пока нет:</b> нужен holdout3 — 20 сообщений от человека, который не писал правила (<code>data/holdout3.json</code>, затем <code>npm run eval -- --holdout3</code>).') +
      (ex['llm:evil'] || ex['llm:holdout2'] ? '' : ' Строк ИИ нет: прогон с ключом — <code>npm run eval -- --llm --evil</code>.') + '</p></section>';
    var d = q.diagnosis;
    if (!d) return html + '<section class="q-sec"><h3>2. Где авария: симулятор</h3><p class="note">Нет результатов: <code>npm run quality</code>.</p></section>';
    var m = d.mid, LV = { APT: 'Квартира', RISER: 'Стояк', ITP: 'Тепловой узел', CTP: 'ЦТП' };
    var lv = ['APT', 'RISER', 'ITP', 'CTP'].map(function (h) {
      var r = m.levels[h];
      return '<tr><th scope="row">' + LV[h] + '</th><td>' + Z.pct(r.all) + '</td><td><b>' + Z.pct(r.q2) + '</b></td><td>' + Z.pct(r.base) + '</td><td><span class="dbar"><i class="d-ours" style="width:' + (r.q2 * 100) + '%"></i><i class="d-base" style="width:' + (r.base * 100) + '%"></i></span></td></tr>';
    }).join('');
    return html + '<section class="q-sec"><h3>2. Где авария: симулятор, ' + (d.n_per_level * 4) + ' случаев</h3><div class="tbl-wrap"><table class="qt">' +
      '<thead><tr><th scope="col">Уровень</th><th scope="col">ЖылуТап, все жалобы</th><th scope="col">+ до 2 вопросов</th><th scope="col">Правило «по дому»</th><th scope="col"><span class="sr">сравнение</span><span class="dleg"><i class="d-ours"></i>ЖылуТап <i class="d-base"></i>правило</span></th></tr></thead><tbody>' + lv +
      '<tr class="sum"><th scope="row">Среднее</th><td>' + Z.pct(m.overall.all) + '</td><td><b>' + Z.pct(m.overall.q2) + '</b></td><td>' + Z.pct(m.overall.base) + '</td><td></td></tr></tbody></table></div>' +
      '<div class="qgrid">' +
      '<div><b>' + Z.pct(m.false_ctp_alarm.ours) + '</b>ложных тревог ЦТП<span>у правила ' + Z.pct(m.false_ctp_alarm.baseline) + '</span></div>' +
      '<div><b>' + Z.pct(m.crew.ours) + '</b>выезд нужной службы<span>у правила ' + Z.pct(m.crew.baseline) + '</span></div>' +
      '<div><b>' + Z.pct(d.sensitivity.mean) + '</b>если экспертные числа ошибочны до 2 раз<span>худший из ' + d.sensitivity.runs + ' наборов: ' + Z.pct(d.sensitivity.min) + '</span></div>' +
      '<div><b>' + Z.pct(d.low.overall.q2) + '</b>при низкой активности жителей<span>правило: ' + Z.pct(d.low.overall.base) + '</span></div></div>' +
      '<p class="note"><b>Где ЖылуТап сильнее:</b> стояк (' + Z.pct(m.levels.RISER.q2) + ' против ' + Z.pct(m.levels.RISER.base) + ': правило его не различает), тепловой узел (' + Z.pct(m.levels.ITP.q2) + ' против ' + Z.pct(m.levels.ITP.base) + '), ложные тревоги ЦТП. ' +
      '<b>Где слабее:</b> одиночная квартира после вопросов (' + Z.pct(m.levels.APT.q2) + ' против ' + Z.pct(m.levels.APT.base) + '): в симуляции 10% жителей нарочно отвечают неверно. Стояк по одной-двум жалобам без вопроса не виден (' + Z.pct(m.levels.RISER.all) + '). ' +
      'В среднем ' + String(Math.round(m.avg_questions * 10) / 10).replace('.', ',') + ' вопроса на случай.</p>' +
      '<p class="note"><b>Ограничение:</b> симулятор — тоже наша модель мира, и по нему же отлаживалась модель. Он проверяет логику и устойчивость, а не точность на реальных данных Атырау. Это первое, что нужно измерить на пилоте.</p></section>';
  }
  function initQuality() {
    var dlg = Z.$('#quality');
    wireClose(dlg);
    Z.$('#btn-quality').addEventListener('click', function () {
      Z.api.quality().then(function (q) { Z.$('#quality-body').innerHTML = qualityHtml(q); dlg.showModal(); })
        .catch(function (e) { Z.toast('Ошибка: ' + e.message); });
    });
  }

  Z.dialogs = {
    init: function (app) { initIntake(app); initChat(app); initQuality(); },
    isOpen: function () { return Z.$$('dialog').some(function (d) { return d.open; }); }
  };
})();
