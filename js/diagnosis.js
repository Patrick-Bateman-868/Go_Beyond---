/* Панель диагноза: что сломалось, кого отправлять, вероятности, один умный вопрос. */
(function () {
  var Z = (window.Z = window.Z || {});
  var esc = Z.esc, icon = Z.icon;

  var ACC = { 'Сантехник дома': 'сантехника дома', 'Бригада теплосети': 'бригаду теплосети' };
  var sent = {};        // houseId|kind → время отправки заявки (только на клиенте, пока нет эндпоинта)
  var prevP = {};       // houseId → {kind: p}, чтобы полоски плавно ехали после ответа на вопрос

  function title(house, d) {
    var base = Z.KINDS[d.kind].label;
    if (d.kind === 'riser' && d.shape && d.shape.column) return base + ' ' + d.shape.column;
    if (d.kind === 'ctp') return house.ctp.name;
    return base;
  }

  function render(el, house, handlers) {
    var d = house.diagnosis;
    if (!d.kind) {
      el.innerHTML = '<h2 id="diag-title" class="diag-result" style="font-size:24px;line-height:1.2;font-weight:700;margin-bottom:16px">Диагноз</h2>' +
        '<div class="quiet"><b>На этот дом жалоб нет.</b> Схема зелёная, ИИ нечего классифицировать.' +
        (d.hint ? '<p class="quiet-hint">' + esc(d.hint) + '</p>' : '') + '</div>';
      return;
    }

    var key = house.id + '|' + d.kind;
    var who = d.dispatch ? d.dispatch.who : '';
    var dispatch = d.dispatch
      ? '<div class="dispatch"><div class="dispatch-who">' + icon('wrench', 18) + esc(who) + '</div>' +
        '<p class="dispatch-do">' + esc(d.dispatch.action) + '.</p>' +
        (sent[key]
          ? '<p class="dispatch-do">' + icon('check', 16) + ' Заявка отправлена в ' + sent[key] + '</p>'
          : '<button type="button" class="btn btn-primary" data-act="dispatch">Вызвать ' + esc(ACC[who] || who.toLowerCase()) + '</button>') + '</div>'
      : '';

    var prev = prevP[house.id] || {};
    var hyps = d.hypotheses.map(function (h) {
      var lead = h.kind === d.kind, K = Z.KINDS[h.kind];
      var from = prev[h.kind] != null ? prev[h.kind] : 0;
      return '<li class="hyp" data-lead="' + lead + '" data-kind="' + h.kind + '">' + Z.pictogram(h.kind) +
        '<span class="hyp-name">' + esc(K.label) + (lead ? '<small>' + esc(K.hint) + '</small>' : '') + '</span>' +
        '<span class="hyp-track" aria-hidden="true"><span class="hyp-bar" style="--p:' + (from * 100).toFixed(1) + '%"></span></span>' +
        '<span class="hyp-p">' + Z.pct(h.p) + '</span></li>';
    }).join('');

    var q = d.question, ask;
    if (q) {
      ask = '<div class="ask"><p class="ask-q">' + esc(q.text) + '</p>' + (q.kk ? '<p class="ask-kk" lang="kk">' + esc(q.kk) + '</p>' : '') +
        '<p class="ask-why">' + esc(q.why || '') + '</p><div class="ask-answers">' +
        q.answers.map(function (a) {
          return '<button type="button" class="btn btn-ghost" data-q="' + esc(q.id) + '" data-a="' + esc(a.id) + '"' + (a.kk ? ' lang="ru"' : '') + '>' +
            '<span>' + esc(a.label) + (a.kk ? '<small lang="kk" style="display:block;font-weight:400;font-size:12px;color:var(--muted)">' + esc(a.kk) + '</small>' : '') + '</span></button>';
        }).join('') + '</div></div>';
    } else {
      ask = '<p class="ask-done">Уточняющих вопросов больше нет: ответы жителей учтены в вероятностях.</p>';
    }

    el.innerHTML =
      '<div class="diag-head"><p class="diag-kicker">Диагноз ИИ</p>' +
      '<div class="diag-result"><h2 id="diag-title">' + esc(title(house, d)) + '</h2>' +
      '<div class="diag-conf"><b>' + Z.pct(d.confidence) + '</b>уверенность</div></div>' +
      '<p class="diag-long">' + esc(d.summary) + '</p></div>' +
      dispatch +
      '<div class="diag-sec"><h3>Где именно, по версиям ИИ</h3><ul class="hyps" aria-label="Вероятности по уровням сети, от ЦТП до квартиры">' + hyps + '</ul></div>' +
      '<div class="diag-sec"><h3>Один вопрос жителю</h3>' + ask + '</div>' +
      (d.evidence && d.evidence.length
        ? '<div class="diag-sec"><h3>Почему так решили</h3><ul class="evidence">' +
          d.evidence.map(function (t) { return '<li>' + icon('check', 16) + '<span>' + esc(t) + '</span></li>'; }).join('') + '</ul></div>'
        : '');

    // Плавный подъезд полосок: сначала старое значение, потом новое.
    var cur = {};
    d.hypotheses.forEach(function (h) { cur[h.kind] = h.p; });
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        Z.$$('.hyp', el).forEach(function (li) { Z.$('.hyp-bar', li).style.setProperty('--p', (cur[li.dataset.kind] * 100).toFixed(1) + '%'); });
      });
    });
    prevP[house.id] = cur;

    el.onclick = function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.act === 'dispatch') {
        sent[key] = Z.time(new Date().toISOString());
        render(el, house, handlers);
        Z.toast('Заявка отправлена: ' + (ACC[who] || who.toLowerCase()) + ', ' + house.address);
      } else if (b.dataset.q) {
        Z.$$('.ask-answers .btn', el).forEach(function (x) { x.disabled = true; });
        handlers.onAnswer(b.dataset.q, b.dataset.a);
      }
    };
  }

  Z.diagnosis = { render: render };
})();
