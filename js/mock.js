/* Мок-бэкенд. Нужен, чтобы фронтенд жил без сервера.
   Форма ответов здесь = контракт из API.md. Бэкенд должен вернуть то же самое.
   Правила классификации ниже — только заглушка для демо; настоящая логика (LLM + склейка) на бэкенде. */
(function () {
  var Z = (window.Z = window.Z || {});

  var FLOORS = 10, PER = 3, TOTAL = FLOORS * PER;
  var NOW = Date.now();
  var LET = 'а-яёәіғқңөұүһ';

  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function floorOf(a) { return Math.ceil(a / PER); }
  function colOf(a) { return ((a - 1) % PER) + 1; }
  function aptNo(f, c) { return (f - 1) * PER + c; }
  function iso(ms) { return new Date(ms).toISOString(); }
  function pick(arr, r) { return arr[Math.floor(r() * arr.length)]; }
  function sample(arr, n, r) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a.slice(0, n).sort(function (x, y) { return x - y; });
  }
  function delay(v, ms) { return new Promise(function (res) { setTimeout(function () { res(JSON.parse(JSON.stringify(v))); }, ms == null ? 140 : ms); }); }

  /* ───────── Данные ───────── */
  var COMPLEXES = [
    {
      id: 'satbaev', name: 'ЖК «Сәтбаев Парк»', street: 'Сәтбаев', streetRu: 'Сатбаева',
      aliases: ['сәтбаев', 'сатбаев', 'satbaev'],
      ctps: [{ id: 'ctp-2', name: 'ЦТП-2', houses: [10, 12, 14, 16] }, { id: 'ctp-3', name: 'ЦТП-3', houses: [18, 20, 22] }]
    },
    {
      id: 'jailau', name: 'ЖК «Жайлау»', street: 'Жайлау', streetRu: 'Жайлау',
      aliases: ['жайлау', 'джайлау', 'jailau', 'zhailau'],
      ctps: [{ id: 'ctp-7', name: 'ЦТП-7', houses: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }]
    }
  ];

  var TPL = {
    ru: [
      '{r} {h}, кв {a}, батареи холодные с вечера',
      'Добрый день! {r} {h} кв.{a} — батарея не греет уже вторые сутки',
      'кв {a} {r} {h} холодно радиатор еле тёплый, дети мерзнут',
      '{r} {h}, квартира {a}. Батарея ледяная, гор вода есть',
      'здравсвуйте, {a} кв дом {h} {r}, отопления нет с ночи',
      '{r} {h} кв{a} не греют батареи вообще, помогите'
    ],
    kk: [
      '{s} {h}, {a}-пәтер, кеше түннен бері батарея суық',
      '{h} үй {a} пәтер, жылу жоқ, радиатор мұздай',
      '{s} {h}-үй, {a}-пәтер батарея жылымайды, ыстық су бар',
      'Сәлем, {a} патер {h} уй батареялар суық болып тур',
      '{s} {h}, {a} пәтер: түнде бері жылу жоқ, балалар тоңып жатыр'
    ],
    mix: [
      '{s} {h} {a} пәтер, батарея холодная',
      '{h} дом, {a}-кв, жылу жоқ с утра',
      'кв {a} {s} {h}, радиатор суық, горячая вода есть'
    ]
  };

  function detectLang(t) {
    var kk = /[әіғқңөұүһӘІҒҚҢӨҰҮҺ]/.test(t) || /(патер|\bуй\b)/i.test(t);
    var ru = /(холод|квартир|\bкв\b|\bдом\b|\bнет\b|тёпл|тепл|греет|греют|горяч|гор вод|отоплен|\bвода\b|ночи|вечера|утра|здравс|помогите|добрый|мерзн|ледян)/i.test(t);
    if (kk && ru) return 'mix';
    return kk ? 'kk' : 'ru';
  }

  /* Что «понял» ИИ. На бэкенде это LLM-разбор; здесь — правила на регулярках. */
  function extract(text) {
    var sy = [];
    if (/еле тёпл|еле тепл/i.test(text)) sy.push('радиатор едва тёплый');
    if (/ледян|мұздай|суық|холодн|не гре(ю|е)т|жылымайды|жылу жоқ|отоплен\S* нет|нет отоплен/i.test(text)) sy.push('батарея холодная');
    if (/тоңып|мерзн/i.test(text)) sy.push('в квартире холодно');
    if (!sy.length) sy.push('нет отопления');
    var hot = null;
    if (/(гор\.?\s*вода|горяч\S* вода|ыстық су)\s*(есть|бар)/i.test(text)) hot = true;
    if (/(горяч\S* воды?\s*нет|ыстық су жоқ)/i.test(text)) hot = false;
    var since = null;
    if (/с вечера/i.test(text)) since = 'с вечера';
    else if (/түннен|с ночи|түнде/i.test(text)) since = 'с ночи';
    else if (/с утра|таңертеңнен/i.test(text)) since = 'с утра';
    else if (/вторые сутки|второй день/i.test(text)) since = 'больше суток';
    else if (/кеше/i.test(text)) since = 'со вчерашнего дня';
    return { symptoms: sy, hotWater: hot, since: since };
  }

  var DB = { houses: {} };
  COMPLEXES.forEach(function (cx) {
    cx.ctps.forEach(function (ctp) {
      ctp.houses.forEach(function (n) {
        var id = cx.id + '-' + n;
        DB.houses[id] = { id: id, complexId: cx.id, number: n, address: cx.street + ' ' + n, ctpId: ctp.id, ctpName: ctp.name, complaints: {}, answers: {} };
      });
    });
  });

  function range(a, b) { var o = []; for (var i = a; i <= b; i++) o.push(i); return o; }
  var ALL = range(1, TOTAL);
  var SPEC = {
    'satbaev-12': function () { return range(3, 9).map(function (f) { return aptNo(f, 2); }); },
    'satbaev-14': function () { var a = []; for (var f = 8; f <= 10; f++) for (var c = 1; c <= 3; c++) if (aptNo(f, c) !== 26) a.push(aptNo(f, c)); return a; },
    'satbaev-18': function () { return [14]; },
    'satbaev-20': function (r) { return sample(ALL, 24, r); },
    'jailau-2': function (r) { return sample(ALL, 22, r); },
    'jailau-3': function (r) { return sample(range(10, TOTAL), 19, r); },
    'jailau-5': function (r) { return sample(ALL, 25, r); }
  };

  function buildComplaint(h, apt, msgs) {
    msgs.sort(function (a, b) { return b.ms - a.ms; });
    var syms = [], hot = null, since = null;
    msgs.forEach(function (m) {
      var e = extract(m.text);
      e.symptoms.forEach(function (s) { if (syms.indexOf(s) < 0) syms.push(s); });
      if (e.hotWater !== null) hot = e.hotWater;
      if (e.since && !since) since = e.since;
    });
    return {
      id: 'c-' + h.id + '-' + apt, apt: apt, floor: floorOf(apt), col: colOf(apt), count: msgs.length,
      text: msgs[0].text, lang: detectLang(msgs[0].text),
      receivedAt: iso(msgs[0].ms), firstAt: iso(msgs[msgs.length - 1].ms),
      messages: msgs.map(function (m) { return { text: m.text, lang: detectLang(m.text), at: iso(m.ms) }; }),
      extracted: { address: h.address + ', кв. ' + apt, symptoms: syms, since: since, hotWater: hot }
    };
  }
  function genMessage(cx, h, apt, r) {
    var lr = r(), lang = lr < 0.5 ? 'ru' : lr < 0.8 ? 'kk' : 'mix';
    var text = pick(TPL[lang], r).replace('{s}', cx.street).replace('{r}', cx.streetRu).replace('{h}', h.number).replace('{a}', apt);
    return { text: text, ms: NOW - (15 + Math.pow(r(), 1.7) * 800) * 60000 };
  }
  COMPLEXES.forEach(function (cx) {
    cx.ctps.forEach(function (ctp) {
      ctp.houses.forEach(function (n) {
        var h = DB.houses[cx.id + '-' + n];
        var spec = SPEC[h.id];
        if (!spec) return;
        var r = rng(hash(h.id));
        spec(r).forEach(function (apt) {
          var v = r(), k = v < 0.55 ? 1 : v < 0.85 ? 2 : 3, msgs = [];
          for (var i = 0; i < k; i++) msgs.push(genMessage(cx, h, apt, r));
          h.complaints[apt] = buildComplaint(h, apt, msgs);
        });
      });
    });
  });

  /* ───────── Классификация (заглушка) ───────── */
  function list(h) { return Object.keys(h.complaints).map(function (k) { return h.complaints[k]; }); }
  function baseKind(h) {
    var cs = list(h), n = cs.length;
    if (!n) return null;
    if (n / TOTAL >= 0.55) return 'house';
    if (n <= 2) return 'apartment';
    var cols = [0, 0, 0, 0];
    cs.forEach(function (c) { cols[c.col]++; });
    var maxCol = Math.max(cols[1], cols[2], cols[3]);
    if (maxCol >= 3 && maxCol >= Math.ceil(n * 0.7)) return 'riser';
    var minFloor = Math.min.apply(null, cs.map(function (c) { return c.floor; }));
    if (minFloor >= Math.ceil(FLOORS * 0.6)) return 'top';
    return 'apartment';
  }
  function classify(cx) {
    var kinds = {}, incidents = [];
    cx.ctps.forEach(function (ctp) {
      var hs = ctp.houses.map(function (n) { return DB.houses[cx.id + '-' + n]; });
      var flagged = hs.filter(function (h) { return baseKind(h) === 'house' || list(h).length / TOTAL >= 0.4; });
      var isCtp = flagged.length >= 3;
      hs.forEach(function (h) { kinds[h.id] = isCtp && flagged.indexOf(h) >= 0 ? 'ctp' : baseKind(h); });
      if (isCtp) incidents.push({
        ctpId: ctp.id, ctpName: ctp.name, total: hs.length,
        complaining: flagged.map(function (h) { return h.number; }),
        silent: hs.filter(function (h) { return !list(h).length; }).map(function (h) { return h.number; })
      });
    });
    return { kinds: kinds, ctpIncidents: incidents };
  }

  var PRIOR = {
    riser: { ctp: .02, house: .05, top: .06, riser: .78, apartment: .09 },
    top: { ctp: .05, house: .13, top: .74, riser: .06, apartment: .02 },
    apartment: { ctp: .01, house: .03, top: .04, riser: .10, apartment: .82 },
    house: { ctp: .24, house: .62, top: .08, riser: .04, apartment: .02 },
    ctp: { ctp: .71, house: .21, top: .05, riser: .02, apartment: .01 }
  };
  /* P(ответ | гипотеза верна) */
  var LIK = {
    hotwater: { yes: { ctp: .85, house: .5, top: .12, riser: .06, apartment: .04 } },
    pressure: { weak: { ctp: .5, house: .45, top: .65, riser: .08, apartment: .05 } }
  };
  function likelihood(qid, aid, kind) {
    if (aid === 'unknown') return 1;
    var yesKey = qid === 'hotwater' ? 'yes' : 'weak';
    var p = LIK[qid][yesKey][kind];
    return aid === yesKey ? p : 1 - p;
  }
  var QUESTIONS = [
    { id: 'hotwater', text: 'Горячая вода из крана тоже пропала?', kk: 'Крандағы ыстық су да жоғалды ма?',
      answers: [{ id: 'yes', label: 'Горячей воды нет', kk: 'Ыстық су жоқ' }, { id: 'no', label: 'Горячая вода есть', kk: 'Ыстық су бар' }, { id: 'unknown', label: 'Не знаю' }] },
    { id: 'pressure', text: 'Напор воды в кране обычный?', kk: 'Крандағы су қысымы қалыпты ма?',
      answers: [{ id: 'weak', label: 'Напор слабый', kk: 'Қысым әлсіз' }, { id: 'normal', label: 'Напор обычный', kk: 'Қысым қалыпты' }, { id: 'unknown', label: 'Не знаю' }] }
  ];

  var AP = ['квартира', 'квартиры', 'квартир'], MSG = ['сообщение', 'сообщения', 'сообщений'];

  function shapeFor(cs, kind) {
    if (kind === 'riser') {
      var cols = [0, 0, 0, 0];
      cs.forEach(function (c) { cols[c.col]++; });
      var best = cols[1] >= cols[2] && cols[1] >= cols[3] ? 1 : cols[2] >= cols[3] ? 2 : 3;
      return { type: 'column', column: best };
    }
    if (kind === 'top') {
      var fs = cs.map(function (c) { return c.floor; }).sort(function (a, b) { return a - b; });
      return { type: 'floors', fromFloor: fs[Math.floor(fs.length * 0.1)] };
    }
    if (kind === 'house' || kind === 'ctp') return { type: 'all' };
    return { type: 'cells' };
  }

  function evidenceFor(h, kind, cs, ctpInc) {
    var n = cs.length, ev = [], msgs = cs.reduce(function (s, c) { return s + c.count; }, 0);
    if (kind === 'riser') {
      var col = shapeFor(cs, 'riser').column, inCol = cs.filter(function (c) { return c.col === col; });
      var fl = inCol.map(function (c) { return c.floor; });
      ev.push(Z.pl(inCol.length, AP) + ' в одной колонке: стояк ' + col + ', этажи ' + Math.min.apply(null, fl) + '–' + Math.max.apply(null, fl));
      ev.push(n - inCol.length === 0 ? 'В соседних колонках жалоб нет: проблема вертикальная' : 'В соседних колонках жалоб почти нет (' + (n - inCol.length) + ')');
    } else if (kind === 'top') {
      var mn = Math.min.apply(null, cs.map(function (c) { return c.floor; }));
      ev.push('Жалобы только с этажей ' + mn + '–' + FLOORS + ', ниже тихо');
      ev.push('Верхние этажи первыми теряют давление, если не в порядке тепловой узел');
    } else if (kind === 'house') {
      ev.push('Жалуются ' + n + ' из ' + TOTAL + ' квартир, на разных этажах и во всех колонках');
      ev.push('Узор не похож на один стояк: вероятнее, проблема на вводе в дом');
    } else if (kind === 'ctp' && ctpInc) {
      ev.push('Жалуются ' + ctpInc.complaining.length + ' из ' + ctpInc.total + ' домов на ' + ctpInc.ctpName + ': ' + ctpInc.complaining.join(', '));
      ev.push('Молчат ' + ctpInc.silent.length + ' — это повод обзвонить, а не считать их исправными');
    } else {
      ev.push(Z.pl(n, AP) + ' жалуются, но колонки и этажа в узоре нет');
      ev.push('Соседи сверху и снизу не жалуются: похоже на проблему внутри квартиры');
    }
    var hw = cs.filter(function (c) { return c.extracted.hotWater === true; }).length;
    if (hw) ev.push('В ' + hw + ' ' + Z.plural(hw, ['жалобе', 'жалобах', 'жалобах']) + ' жители пишут, что горячая вода есть: значит, не работает только отопление');
    ev.push(msgs + ' ' + Z.plural(msgs, MSG) + ' склеены в ' + Z.pl(n, AP));
    return ev;
  }

  var DISPATCH = {
    apartment: function (cs) { return { who: 'Сантехник дома', action: 'Проверить радиатор и вентили в ' + (cs.length > 1 ? 'квартирах ' + cs.map(function (c) { return c.apt; }).join(', ') : 'квартире ' + cs[0].apt) }; },
    riser: function (cs) { return { who: 'Сантехник дома', action: 'Проверить стояк ' + shapeFor(cs, 'riser').column + ': воздушная пробка или закрытый вентиль в подвале' }; },
    top: function () { return { who: 'Сантехник дома', action: 'Спуститься в подвал и проверить давление на тепловом узле' }; },
    house: function () { return { who: 'Бригада теплосети', action: 'Проверить ввод в дом и задвижки на границе сетей' }; },
    ctp: function (cs, inc) { return { who: 'Бригада теплосети', action: 'Выехать на ' + inc.ctpName + (inc.silent.length ? '. Параллельно обзвонить молчащие дома: ' + inc.silent.join(', ') : '') }; }
  };
  var SUMMARY = {
    apartment: 'Жалобы разрозненные: проблема, скорее всего, внутри отдельных квартир.',
    riser: 'Холодные батареи выстроились по вертикали: тепло не доходит по одному стояку.',
    top: 'Холодно только наверху: на тепловом узле, вероятно, не хватает давления.',
    house: 'Холодно по всему дому: вероятнее всего, проблема на вводе.',
    ctp: 'Жалобы идут из нескольких домов сразу: сломалось выше по сети, на ЦТП.'
  };

  function diagnose(h, kinds, ctpIncidents) {
    var cs = list(h), k0 = kinds[h.id];
    var inc = null;
    ctpIncidents.forEach(function (i) { if (i.ctpId === h.ctpId) inc = i; });
    if (!k0) {
      var hint = null;
      if (inc) hint = 'На ' + inc.ctpName + ' жалуются дома ' + inc.complaining.join(', ') + '. Здесь тихо: обзвоните жителей, прежде чем считать дом исправным.';
      return { kind: null, confidence: 0, hypotheses: [], shape: { type: 'none' }, summary: 'На этот дом жалоб нет.', evidence: [], dispatch: null, question: null, hint: hint, startedAt: null };
    }
    var post = {}, sum = 0;
    Z.KIND_ORDER.forEach(function (k) {
      var p = PRIOR[k0][k];
      Object.keys(h.answers).forEach(function (q) { p *= likelihood(q, h.answers[q], k); });
      post[k] = p; sum += p;
    });
    var hyps = Z.KIND_ORDER.map(function (k) { return { kind: k, p: post[k] / sum }; });
    var lead = hyps.slice().sort(function (a, b) { return b.p - a.p; });
    var kind = lead[0].kind;
    var q = null;
    for (var i = 0; i < QUESTIONS.length; i++) {
      if (!h.answers[QUESTIONS[i].id]) {
        q = JSON.parse(JSON.stringify(QUESTIONS[i]));
        q.why = 'Ответ сильнее всего разделяет «' + Z.KINDS[lead[0].kind].label + '» и «' + Z.KINDS[lead[1].kind].label + '».';
        break;
      }
    }
    var first = cs.map(function (c) { return c.firstAt; }).sort()[0];
    var useInc = inc || { ctpId: h.ctpId, ctpName: h.ctpName, total: 0, complaining: [h.number], silent: [] };
    return {
      kind: kind, confidence: lead[0].p, hypotheses: hyps, shape: shapeFor(cs, kind), summary: SUMMARY[kind],
      evidence: evidenceFor(h, kind, cs, inc), dispatch: DISPATCH[kind](cs, useInc), question: q, hint: null, startedAt: first
    };
  }

  function houseDto(h) {
    var cx = byId(h.complexId), c = classify(cx);
    return {
      id: h.id, complexId: h.complexId, number: h.number, address: h.address, floors: FLOORS, perFloor: PER,
      ctp: { id: h.ctpId, name: h.ctpName }, complaints: list(h), diagnosis: diagnose(h, c.kinds, c.ctpIncidents)
    };
  }
  function byId(id) { return COMPLEXES.filter(function (c) { return c.id === id; })[0]; }

  /* ───────── Публичное API мока (те же методы, что у настоящего клиента) ───────── */
  var mock = {
    getComplexes: function () {
      return delay(COMPLEXES.map(function (cx) {
        var c = classify(cx);
        return {
          id: cx.id, name: cx.name,
          ctps: cx.ctps.map(function (ctp) {
            return { id: ctp.id, name: ctp.name, alert: c.ctpIncidents.some(function (i) { return i.ctpId === ctp.id; }), houseNumbers: ctp.houses };
          }),
          houses: cx.ctps.reduce(function (acc, ctp) {
            return acc.concat(ctp.houses.map(function (n) {
              var h = DB.houses[cx.id + '-' + n], cs = list(h);
              var inc = c.ctpIncidents.filter(function (i) { return i.ctpId === ctp.id; })[0];
              return {
                id: h.id, number: n, ctpId: ctp.id, apartments: cs.length,
                messages: cs.reduce(function (s, x) { return s + x.count; }, 0),
                kind: c.kinds[h.id] || null, silentOnAlertedCtp: !!inc && !cs.length
              };
            }));
          }, [])
        };
      }), 80);
    },

    getStats: function (complexId) {
      var cx = byId(complexId), c = classify(cx);
      var hs = [];
      cx.ctps.forEach(function (ctp) { ctp.houses.forEach(function (n) { hs.push(DB.houses[cx.id + '-' + n]); }); });
      var apartments = 0, messages = 0, byKind = { ctp: 0, house: 0, top: 0, riser: 0, apartment: 0 };
      var langs = { ru: 0, kk: 0, mix: 0 };
      var end = new Date(); end.setMinutes(0, 0, 0); end = end.getTime() + 3600000;
      var hourly = [];
      for (var i = 0; i < 24; i++) hourly.push({ t: iso(end - (24 - i) * 3600000), n: 0 });
      hs.forEach(function (h) {
        var cs = list(h);
        apartments += cs.length;
        cs.forEach(function (cm) {
          messages += cm.count;
          cm.messages.forEach(function (m) {
            langs[m.lang]++;
            var idx = 23 - Math.floor((end - new Date(m.at).getTime()) / 3600000);
            if (idx >= 0 && idx < 24) hourly[idx].n++;
          });
        });
        var k = c.kinds[h.id];
        if (k && k !== 'ctp') byKind[k]++;
      });
      byKind.ctp = c.ctpIncidents.length;
      var incidents = byKind.ctp + byKind.house + byKind.top + byKind.riser + byKind.apartment;
      return delay({
        complexId: cx.id, messages: messages, apartments: apartments, incidents: incidents,
        houses: hs.length, housesWithComplaints: hs.filter(function (h) { return list(h).length; }).length,
        byKind: byKind, hourly: hourly, langs: langs,
        ctpAlerts: c.ctpIncidents
      }, 100);
    },

    getHouse: function (id) {
      var h = DB.houses[id];
      if (!h) return Promise.reject(new Error('house not found'));
      return delay(houseDto(h));
    },

    answer: function (houseId, questionId, answerId) {
      var h = DB.houses[houseId];
      h.answers[questionId] = answerId;
      return delay(houseDto(h), 220);
    },

    submitComplaint: function (text) {
      text = String(text || '').trim();
      if (!text) return delay({ ok: false, reason: 'Пустое сообщение.' }, 200);
      var low = text.toLowerCase();
      var cx = COMPLEXES.filter(function (c) { return c.aliases.some(function (a) { return low.indexOf(a) >= 0; }); })[0];
      if (!cx) return delay({ ok: false, reason: 'Не нашёл улицу или ЖК. Укажите, например, «Сәтбаев 12» или «Жайлау 9».' }, 400);
      var houseNo = null, m;
      var al = cx.aliases.join('|');
      m = new RegExp('(?:' + al + ')[' + LET + ']*[\\s,.]*(\\d{1,3})', 'i').exec(text);
      if (m) houseNo = +m[1];
      if (houseNo == null) { m = /(?:дом|үй|уй)[-\s.]*(\d{1,3})/i.exec(text) || /(\d{1,3})[-\s]*(?:дом|үй|уй)/i.exec(text); if (m) houseNo = +m[1]; }
      var apt = null;
      m = new RegExp('(\\d{1,3})\\s*[-–]?\\s*(?:пәтер|патер|кв|квартир)', 'i').exec(text) || new RegExp('(?:кв\\.?|квартир[аы]?|пәтер|патер)\\s*№?\\s*(\\d{1,3})', 'i').exec(text);
      if (m) apt = +m[1];
      var h = houseNo != null ? DB.houses[cx.id + '-' + houseNo] : null;
      if (!h) return delay({ ok: false, reason: 'Не понял номер дома. В ' + cx.name + ' нет дома «' + (houseNo == null ? '?' : houseNo) + '».' }, 400);
      if (!apt || apt < 1 || apt > TOTAL) return delay({ ok: false, reason: 'Не понял номер квартиры (в доме квартиры с 1 по ' + TOTAL + ').' }, 400);
      var msg = { text: text, ms: Date.now() };
      var existing = h.complaints[apt];
      var msgs = existing ? existing.messages.map(function (x) { return { text: x.text, ms: new Date(x.at).getTime() }; }) : [];
      msgs.push(msg);
      h.complaints[apt] = buildComplaint(h, apt, msgs);
      var e = h.complaints[apt].extracted;
      return delay({ ok: true, houseId: h.id, address: h.address, apt: apt, merged: !!existing, lang: detectLang(text), extracted: { symptoms: e.symptoms, since: e.since, hotWater: e.hotWater } }, 500);
    }
  };

  window.mockApi = mock;
})();
