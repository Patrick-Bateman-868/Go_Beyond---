/* Точка входа: состояние, связка панелей, действия диспетчера. Данные — только через Z.api (js/api.js). */
(function () {
  var Z = window.Z, api = Z.api, esc = Z.esc, icon = Z.icon;
  var ui = { selected: null, lastAnswer: null, fresh: new Set(), animate: true, tab: 'inc' };
  var playing = null, busy = false, lastSelected = null;

  /* ---------- рендер ---------- */
  function renderTop() {
    var S = Z.state, c = S.counts, incN = Object.keys(S.incidents).length;
    Z.$('#kpis').innerHTML =
      '<li><b>' + c.messages + '</b><span>' + Z.plural(c.messages, Z.F.msg) + '</span></li>' +
      '<li aria-hidden="true" class="kpi-arrow">' + icon('chevron', 14) + '</li>' +
      // сообщения без номера квартиры и без телефона — неизвестно, один это житель или разные: отдельный счётчик
      '<li' + (c.households_unnumbered ? ' title="Ещё ' + c.households_unnumbered + ' сообщ. без номера квартиры и телефона: возможно, это те же жители"' : '') + '><b>' + c.households +
      (c.households_unnumbered ? '<small class="kpi-plus">+' + c.households_unnumbered + '?</small>' : '') + '</b><span>' + Z.plural(c.households, Z.F.apt) + '</span></li>' +
      '<li aria-hidden="true" class="kpi-arrow">' + icon('chevron', 14) + '</li>' +
      '<li class="kpi-lead"><b>' + incN + '</b><span>' + Z.plural(incN, Z.F.inc) + '</span></li>' +
      '<li class="kpi-sep" aria-hidden="true"></li>' +
      '<li class="kpi-queue"><b>' + c.queue + '</b><span>в очереди</span></li>' +
      '<li class="kpi-ok"><b>' + (c.absorbed + (c.resolved || 0)) + '</b><span>снято</span></li>';
    var ai = Z.$('#ai');
    if (S.llm.enabled) {
      var p = S.llm.precompute;
      ai.dataset.state = 'on';
      ai.innerHTML = '<span class="ai-dot" aria-hidden="true"></span><span>ИИ<span class="ai-x">: ' + esc(S.llm.label || '') + '</span>' + (p.running ? ', ' + p.done + '/' + p.total : '') + '</span>';
      ai.title = 'Модель ' + S.llm.model;
    } else {
      ai.dataset.state = 'off';
      ai.innerHTML = '<span class="ai-dot" aria-hidden="true"></span><span>Офлайн<span class="ai-x">: правила</span></span>';
      ai.title = S.llm.reason || 'ИИ недоступен';
    }
    var done = S.stream.pos >= S.stream.total;
    var play = Z.$('#btn-play');
    play.innerHTML = playing ? icon('pause', 14) + '<span>Пауза</span>' : icon('play', 14) + '<span>' + (done ? 'Поток закончился' : 'Поток жалоб') + '</span>';
    play.disabled = done && !playing;
    play.setAttribute('aria-pressed', playing ? 'true' : 'false');
    Z.$('#btn-step').disabled = done;
    Z.$('#btn-all').disabled = done;
    Z.$('#tab-inc').innerHTML = 'Инциденты <span class="count">' + incN + '</span>';
    Z.$('#tab-inbox').innerHTML = 'Входящие <span class="count' + (c.queue ? ' count-hot' : '') + '">' + c.queue + '</span>';
  }

  function render() {
    var S = Z.state;
    if (ui.selected && !S.incidents[ui.selected]) ui.selected = null;
    if (!ui.selected) {
      var first = Object.keys(S.incidents).map(function (k) { return S.incidents[k]; }).sort(Z.incSort)[0];
      if (first) ui.selected = first.id;
    }
    ui.animate = ui.selected !== lastSelected;
    lastSelected = ui.selected;
    renderTop();
    Z.feed.renderIncidents(Z.$('#pane-inc'), S, ui);
    Z.feed.renderInbox(Z.$('#inbox'), S, ui);
    Z.stage.render(Z.$('#stage'), S, ui);
    Z.network.render(Z.$('#network'), S, ui);
    Z.network.renderSummary(Z.$('#summary'), S);
    Z.network.renderLog(Z.$('#log'), S);
    if (Z.motion) {
      Z.motion.kpis();
      if (ui.animate) Z.motion.stage(Z.$('#stage'));
    }
  }

  /* ---------- вызов API: новое состояние, отметка свежих сообщений ---------- */
  function call(fn) {
    if (busy) return Promise.resolve(null);
    busy = true;
    var prev = new Set((Z.state ? Z.state.messages : []).map(function (m) { return m.id; }));
    return fn().then(function (d) {
      Z.state = Z.index(d);
      ui.fresh = new Set(d.messages.filter(function (m) { return !prev.has(m.id); }).map(function (m) { return m.id; }));
      render();
      return d;
    }).catch(function (e) {
      Z.toast('Ошибка: ' + e.message);
      return null;
    }).finally(function () { busy = false; });
  }

  function select(id, o) {
    o = o || {};
    if (!Z.state.incidents[id]) return;
    ui.selected = id;
    if (!o.keepAnswer) ui.lastAnswer = null;
    render();
    if (o.focus !== false) {
      var h = Z.$('#inc-title');
      if (h && window.matchMedia('(max-width: 1100px)').matches) Z.$('#stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
      else if (h) h.focus({ preventScroll: true });
    }
  }

  /* ---------- поток жалоб ---------- */
  function step(n) {
    return call(function () { return api.next(n); }).then(function (d) {
      if (d && d.stream.pos >= d.stream.total) stopPlay();
    });
  }
  function stopPlay() { clearInterval(playing); playing = null; if (Z.state) renderTop(); }
  function togglePlay() {
    if (playing) return stopPlay();
    playing = setInterval(function () { step(1); }, 1100);
    renderTop();
    step(1);
  }

  /* ---------- тема ---------- */
  function effectiveTheme() {
    var c = document.documentElement.classList;
    if (c.contains('theme-dark')) return 'dark';
    if (c.contains('theme-light')) return 'light';
    return 'dark'; // пульт по умолчанию тёмный; светлая тема — только по кнопке
  }
  function paintThemeBtn() {
    var dark = effectiveTheme() === 'dark';
    Z.$('#btn-theme').innerHTML = icon(dark ? 'sun' : 'moon', 20);
    Z.$('#btn-theme').setAttribute('aria-label', dark ? 'Включить светлую тему' : 'Включить тёмную тему');
  }
  function toggleTheme() {
    var next = effectiveTheme() === 'dark' ? 'light' : 'dark', c = document.documentElement.classList;
    c.remove('theme-dark', 'theme-light'); c.add('theme-' + next);
    try { localStorage.setItem('zhylu-theme', next); } catch (e) {}
    paintThemeBtn();
  }

  /* ---------- вкладки слева ---------- */
  function setTab(name) {
    ui.tab = name;
    [['inc', '#tab-inc', '#pane-inc'], ['inbox', '#tab-inbox', '#pane-inbox']].forEach(function (t) {
      var on = t[0] === name;
      Z.$(t[1]).setAttribute('aria-selected', on ? 'true' : 'false');
      Z.$(t[1]).tabIndex = on ? 0 : -1;
      Z.$(t[2]).hidden = !on;
    });
  }

  /* ---------- действия ---------- */
  var CB = { cold: 'холодно: дом добавлен в аварию', warm: 'тепло: вероятность аварии на ЦТП пересчитана', no_answer: 'не дозвонились: дом остаётся в списке' };

  function onClick(e) {
    var t = e.target.closest('button');
    if (!t || t.disabled) return;
    var S = Z.state, inc = ui.selected && S.incidents[ui.selected], b = inc && S.ref.byId[inc.building];
    var d = t.dataset;

    if (d.inc) { select(d.inc); return; }
    if (d.kind) {
      var hit = Object.keys(S.incidents).map(function (k) { return S.incidents[k]; }).filter(function (i) { return i.dx.kind === 'heating' && i.dx.best === d.kind; }).sort(Z.incSort)[0];
      if (hit) select(hit.id);
      return;
    }
    if (d.cb) {
      var bb = S.ref.byId[d.cb];
      call(function () { return api.callback(d.cb, d.res); }).then(function (r) {
        if (r) Z.toast(Z.short(bb.label_ru) + ': ' + CB[d.res] + '. ' + bb.ctp + ': ' + Z.pct(r.ctps[bb.ctp].posterior), 4500);
      });
      return;
    }
    if (d.confirmCtp || d.act === 'confirm-ctp') {
      var ctp = d.confirmCtp || b.ctp;
      call(function () { return api.confirmCtp(ctp); }).then(function (r) {
        if (r) Z.toast('Авария ' + ctp + ' подтверждена. Снято с очереди: ' + Z.pl(r.confirmed.absorbed, Z.F.msg) + '. Новые жалобы этой зоны поглощаются сами.', 5200);
      });
      return;
    }
    if (d.resolveCtp || d.act === 'resolve') {
      var useCtp = d.resolveCtp || d.scope === 'ctp';
      var target = d.resolveCtp || (useCtp ? b.ctp : inc.building);
      call(function () { return useCtp ? api.resolveCtp(target) : api.resolveBuilding(target); }).then(function (r) {
        if (r) Z.toast('Ремонт отмечен. Закрыто: ' + Z.pl(r.resolved.closed, Z.F.msg) + '. Если снова напишут, жалоба придёт с меткой «повторно после ремонта».', 5200);
      });
      return;
    }
    if (d.act === 'confirm-b') {
      call(function () { return api.confirmBuilding(inc.building, Z.KINDS[inc.dx.best] ? Z.KINDS[inc.dx.best].label : 'подтверждено'); }).then(function (r) {
        if (r) Z.toast('Инцидент подтверждён. Снято с очереди: ' + Z.pl(r.confirmed.absorbed, Z.F.msg) + '.');
      });
      return;
    }
    if (d.act === 'split') {
      call(function () { return api.split(d.hh); }).then(function (r) { if (r) Z.toast('Жалоба отделена в свой инцидент. Решение записано как разметка.'); });
      return;
    }
    if (d.act === 'keep') { call(function () { return api.keep(d.hh); }); return; }
    if (d.act === 'challenge') {
      var stop = Z.busy(t, 'ИИ проверяет…');
      call(function () { return api.challenge(inc.id); }).then(function (r) { stop(); if (r && r.challenge_result && r.challenge_result.note) Z.toast(r.challenge_result.note); });
      return;
    }
    if (d.quick) { answer(d.quick, t); return; }
    if (d.suggest) {
      // «Похоже на Сатпаева 12, это он?» — подставляем адрес из справочника и уточняем сообщение
      var form = t.closest('form.clarify');
      if (form) { Z.$('input', form).value = d.suggest; form.requestSubmit(); }
      return;
    }
    if (d.act === 'play') { togglePlay(); return; }
  }

  function answer(text, btn) {
    var inc = Z.state.incidents[ui.selected], q = inc && inc.dx.question;
    if (!q) return;
    var stop = Z.busy(btn, Z.state.llm.enabled ? 'ИИ понимает ответ…' : '');
    var id = inc.id;
    call(function () { return api.answer(id, q.id, text); }).then(function (r) {
      stop();
      if (!r) return;
      ui.lastAnswer = Object.assign({}, r.answer_result, { text: text });
      select(id, { keepAnswer: true, focus: false });
    });
  }

  function onSubmit(e) {
    var f = e.target;
    if (f.classList.contains('ask-form')) {
      e.preventDefault();
      var v = Z.$('input', f).value.trim();
      if (!v) { Z.toast('Введите ответ жителя'); Z.$('input', f).focus(); return; }
      answer(v, Z.$('button', f));
    } else if (f.classList.contains('clarify')) {
      e.preventDefault();
      var inp = Z.$('input', f), id = f.dataset.msg;
      if (!inp.value.trim()) { inp.focus(); return; }
      var stop = Z.busy(Z.$('button', f));
      call(function () { return api.clarify(id, inp.value.trim()); }).then(function (r) {
        stop();
        if (!r) return;
        var m = Z.state.msgById[id];
        Z.toast(m.building ? 'Распознано: ' + Z.state.ref.byId[m.building].label_ru + (m.ext && m.ext.apartment ? ', кв. ' + m.ext.apartment : '') : 'Адрес всё ещё не распознан');
      });
    }
  }

  function boot() {
    Z.$('#btn-intake').innerHTML = icon('plus', 18) + '<span class="lbl">Принять жалобу</span>';
    Z.$('#btn-intake').setAttribute('aria-label', 'Принять жалобу');
    Z.$('#btn-chat').innerHTML = icon('chat', 17) + '<span class="lbl">Чат дома</span>';
    Z.$('#btn-chat').setAttribute('aria-label', 'Импорт чата дома');
    Z.$('#btn-quality').innerHTML = icon('gauge', 17) + '<span class="lbl">Качество</span>';
    Z.$('#btn-quality').setAttribute('aria-label', 'Качество');
    Z.$('#btn-reset').innerHTML = icon('reset', 18);
    Z.$('#btn-theme').addEventListener('click', toggleTheme);
    paintThemeBtn();

    Z.$('#btn-play').addEventListener('click', togglePlay);
    Z.$('#btn-step').addEventListener('click', function () { step(1); });
    Z.$('#btn-all').addEventListener('click', function () { stopPlay(); step(20).then(function () { return step(20); }).then(function () { return step(20); }); });
    Z.$('#btn-reset').addEventListener('click', function () {
      stopPlay(); ui.selected = null; ui.lastAnswer = null; lastSelected = null;
      call(function () { return api.reset(); }).then(function (r) { if (r) Z.toast('Демо начато заново'); });
    });
    Z.$('#hide-done').addEventListener('change', function () { Z.feed.renderInbox(Z.$('#inbox'), Z.state, ui); });
    Z.$('#tab-inc').addEventListener('click', function () { setTab('inc'); });
    Z.$('#tab-inbox').addEventListener('click', function () { setTab('inbox'); });
    Z.$('.tabs').addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      var next = ui.tab === 'inc' ? 'inbox' : 'inc';
      setTab(next); Z.$(next === 'inc' ? '#tab-inc' : '#tab-inbox').focus();
    });
    document.addEventListener('click', onClick);
    document.addEventListener('submit', onSubmit);

    Z.dialogs.init({ call: call, select: function (id, o) { select(id, o); } });

    api.state().then(function (d) {
      Z.state = Z.index(d);
      render();
      if (Z.motion) Z.motion.boot();
      // пока идёт фоновая подготовка ИИ — обновляем индикатор
      var poll = setInterval(function () {
        if (!Z.state.llm.enabled || !Z.state.llm.precompute.running) return clearInterval(poll);
        api.state().then(function (s) { Z.state.llm = s.llm; renderTop(); });
      }, 2000);
    }).catch(function (e) {
      if (e && (e.status === 401 || e.status === 403)) {
        Z.$('#stage').innerHTML = '<div class="empty"><h1>Диспетчерская доступна директору</h1><p>Войдите в кабинет директора, и эта страница откроется с данными.</p><p><a class="btn btn-primary" href="/?view=admin&next=dispatcher">Войти как директор</a></p></div>';
        return;
      }
      Z.$('#stage').innerHTML = '<div class="empty"><h1>Нет связи с сервером</h1><p>Запустите сервер: <code>npm start</code> в папке zhylutap, затем обновите страницу.</p></div>';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
