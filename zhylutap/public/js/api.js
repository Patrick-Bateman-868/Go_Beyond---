/* ГРАНИЦА С БЭКЕНДОМ ЖылуТап (src/server.js). Единственное место, где фронтенд знает адреса API.
   Почти каждый вызов возвращает полное состояние диспетчерской: сообщения, квартиры, инциденты, ЦТП, журнал. */
(function () {
  var Z = (window.Z = window.Z || {});

  // токен для управления не с компьютера сервера (?token=… в ссылке), хранится только в этой вкладке
  var token = null;
  try {
    var qp = new URLSearchParams(location.search).get('token');
    if (qp) { sessionStorage.setItem('zhylu-token', qp); var url = new URL(location.href); url.searchParams.delete('token'); history.replaceState(null, '', url.pathname + url.search + url.hash); }
    token = sessionStorage.getItem('zhylu-token');
  } catch (e) {}

  function http(path, body) {
    var headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    if (token) headers['X-Zhylutap-Token'] = token;
    return fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) { var err = new Error(d.error || ('API ' + r.status)); err.status = r.status; throw err; }
        return d;
      });
    });
  }

  Z.api = {
    me: () => http('/api/auth/me'),
    register: body => http('/api/auth/register', body),
    login: body => http('/api/auth/login', body),
    logout: () => http('/api/auth/logout', {}),
    residentState: () => http('/api/resident/state'),
    saveProfile: body => http('/api/resident/profile', body),
    report: body => http('/api/resident/complaint', body),
    saveBuilding: body => http('/api/buildings/save', body),
    state: function () { return http('/api/state'); },
    reset: function () { return http('/api/reset', {}); },
    next: function (n) { return http('/api/stream/next', { n: n || 1 }); },
    ingest: function (text) { return http('/api/ingest', { text: text, channel: 'Живой ввод' }); },
    clarify: function (id, text) { return http('/api/message/answer', { id: id, text: text }); },
    answer: function (incident, qid, text) { return http('/api/incident/answer', { incident: incident, qid: qid, text: text }); },
    confirmCtp: function (ctp) { return http('/api/confirm', { type: 'ctp', ctp: ctp }); },
    confirmBuilding: function (b, label) { return http('/api/confirm', { type: 'building', building: b, label: label }); },
    callback: function (b, result) { return http('/api/callback', { building: b, result: result }); },
    resolveCtp: function (ctp) { return http('/api/resolve', { type: 'ctp', ctp: ctp }); },
    resolveBuilding: function (b) { return http('/api/resolve', { type: 'building', building: b }); },
    split: function (hh) { return http('/api/split', { household: hh }); },
    keep: function (hh) { return http('/api/keep', { household: hh }); },
    challenge: function (incident) { return http('/api/challenge', { incident: incident }); },
    chat: function (text, building) { return http('/api/chat/import', { text: text, building: building }); },
    quality: function () { return http('/api/quality'); }
  };

  /* Индексы поверх состояния, чтобы модули не искали линейно */
  Z.index = function (S) {
    S.ref.byId = {};
    S.ref.buildings.forEach(function (b) { S.ref.byId[b.id] = b; });
    S.msgById = {};
    S.messages.forEach(function (m) { S.msgById[m.id] = m; });
    S.hhOfMsg = {};
    Object.keys(S.households).forEach(function (k) {
      S.households[k].messages.forEach(function (id) { S.hhOfMsg[id] = S.households[k]; });
    });
    return S;
  };
})();
