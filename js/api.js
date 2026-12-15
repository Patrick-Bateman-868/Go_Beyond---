/* ГРАНИЦА С БЭКЕНДОМ. Единственное место, где фронтенд знает, откуда берутся данные.
   Формы ответов описаны в API.md. Все методы возвращают Promise. */
(function () {
  var cfg = window.ZHYLU_CONFIG || {};

  function http(method, path, body) {
    return fetch(cfg.apiBase.replace(/\/$/, '') + path, {
      method: method,
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (!r.ok) throw new Error('API ' + r.status + ' ' + path);
      return r.json();
    });
  }

  var real = {
    getComplexes: function () { return http('GET', '/complexes'); },
    getStats: function (complexId) { return http('GET', '/complexes/' + encodeURIComponent(complexId) + '/stats'); },
    getHouse: function (houseId) { return http('GET', '/houses/' + encodeURIComponent(houseId)); },
    answer: function (houseId, questionId, answerId) {
      return http('POST', '/houses/' + encodeURIComponent(houseId) + '/answers', { questionId: questionId, answerId: answerId });
    },
    submitComplaint: function (text) { return http('POST', '/complaints', { text: text }); }
  };

  window.api = cfg.apiBase ? real : window.mockApi;
  window.api.isMock = !cfg.apiBase;
})();
