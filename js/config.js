/* Настройки фронтенда.
   apiBase = null  → работают мок-данные из js/mock.js (бэкенд не нужен).
   apiBase = '/api' или 'http://localhost:8000/api' → фронтенд ходит на настоящий бэкенд.
   Можно переопределить без правок кода: ?api=http://localhost:8000/api */
(function () {
  var fromQuery = new URLSearchParams(location.search).get('api');
  window.ZHYLU_CONFIG = {
    apiBase: fromQuery || null,
    pollMs: 20000
  };
})();
