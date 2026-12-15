/* Приём жалобы диспетчером: вставить текст → ИИ достаёт адрес, квартиру, симптом.
   Это же удобно показать на демо: жюри вводит свою жалобу на казахском, окно на схеме загорается. */
(function () {
  var Z = (window.Z = window.Z || {});
  var esc = Z.esc;
  var dlg, ta, out, submit, onAdded, done = null;
  var LANG = { ru: 'русский', kk: 'казахский', mix: 'вперемешку' };

  function reset() {
    done = null;
    out.innerHTML = '';
    submit.textContent = 'Распознать и добавить';
    submit.disabled = false;
  }

  function open() {
    reset();
    ta.value = '';
    dlg.showModal();
    ta.focus();
  }

  function init(cb) {
    onAdded = cb;
    dlg = Z.$('#intake'); ta = Z.$('#intake-text'); out = Z.$('#intake-result'); submit = Z.$('#intake-submit');

    Z.$('#btn-intake').addEventListener('click', open);
    Z.$('#intake-cancel').addEventListener('click', function () { dlg.close(); });
    ta.addEventListener('input', function () { if (done) reset(); });
    Z.$$('[data-example]', dlg).forEach(function (b) {
      b.addEventListener('click', function () { ta.value = b.dataset.example; ta.focus(); if (done) reset(); });
    });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });

    Z.$('#intake-form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (done) { var r = done; dlg.close(); onAdded(r); return; }
      var text = ta.value.trim();
      if (!text) { out.innerHTML = '<div class="res" data-bad="true">Вставьте текст жалобы.</div>'; ta.focus(); return; }
      submit.disabled = true;
      submit.textContent = 'Разбираю…';
      window.api.submitComplaint(text).then(function (r) {
        submit.disabled = false;
        if (!r.ok) {
          submit.textContent = 'Распознать и добавить';
          out.innerHTML = '<div class="res" data-bad="true"><b>Не получилось распознать.</b><br>' + esc(r.reason || 'Неизвестная ошибка') + '</div>';
          return;
        }
        done = r;
        var x = r.extracted || {};
        out.innerHTML = '<div class="res"><b>Добавлено: ' + esc(r.address) + ', кв. ' + r.apt + '</b>' + (r.merged ? ' (склеено с прошлой жалобой этой квартиры)' : '') +
          '<dl><dt>Язык</dt><dd>' + esc(LANG[r.lang] || '—') + '</dd><dt>Симптом</dt><dd>' + esc((x.symptoms || []).join(', ') || '—') + '</dd>' +
          '<dt>Началось</dt><dd>' + esc(x.since || 'не указано') + '</dd></dl></div>';
        submit.textContent = 'Показать на схеме';
      }).catch(function () {
        submit.disabled = false;
        submit.textContent = 'Распознать и добавить';
        out.innerHTML = '<div class="res" data-bad="true"><b>Нет связи с сервером.</b> Жалоба не отправлена, попробуйте ещё раз.</div>';
      });
    });
  }

  Z.intake = { init: init, isOpen: function () { return dlg && dlg.open; } };
})();
