// Ядро ЖылуТап: склейка жалоб, фасад-рентген, вероятностная диагностика уровня аварии,
// выбор уточняющего вопроса по приросту информации, анализ ЦТП и «молчащих» домов.
import { findStreet, suggestStreet, streetStem } from "./rules.js";

import { DEFAULT_PARAMS, QUESTIONS as DEFAULT_QUESTIONS } from "./params.js";
export { DEFAULT_PARAMS };

// Гипотезы об уровне аварии
export const HYP = ["APT", "RISER", "ITP", "CTP"];
export const HYP_RU = {
  APT: "Квартира (локально)",
  RISER: "Стояк",
  ITP: "Тепловой узел дома (ИТП)",
  CTP: "ЦТП / магистраль",
};
export const QUESTIONS = DEFAULT_QUESTIONS;


const COLD_SYMPTOMS = new Set(["cold_radiators", "weak_heat", "airlock"]);

// ---------- адреса ----------
export function matchBuilding(ext, ref) {
  if (!ext || !ext.street || !ext.house) return null;
  const st = findStreet(ext.street, ref.streets);
  if (!st) return null;
  return ref.buildings.find((b) => b.street === st.street.id && b.house === String(ext.house).trim()) || null;
}

// ---------- «временный дом»: адрес разобран, а в справочнике такого дома нет ----------
// Жалобы склеиваются по нормализованной улице и номеру дома. Фасад не рисуется (нет паспорта дома),
// ЦТП неизвестна. «Сатпаева 12а» при наличии в справочнике только «Сатпаева 12» станет отдельным временным
// домом: ложная склейка двух домов хуже дубля.
// ключ временного дома: основа улицы без падежного окончания, казахские буквы → русские
// («Жубанова 5» = «Жубановой 5» = «Жұбанов 5»)
export const streetKey = streetStem;
// Улица похожа на улицу из справочника (опечатка: «Сатпеаева», «Сапаева»)? Тогда временный дом НЕ создаём:
// иначе рядом с настоящей аварией появится тихий «призрачный дом». Диспетчер подтверждает подсказку.
export function streetSuggestion(ext, ref) {
  if (!ext || ext.street || !ext.street_raw || !ext.house) return null;
  const s = suggestStreet(ext.street_raw, ref.streets);
  if (!s) return null;
  const house = String(ext.house).trim().toLowerCase();
  const b = ref.buildings.find((x) => x.street === s.id && x.house === house);
  return { street: s.ru, house, building: b ? b.id : null, label: `${s.ru}, ${house}` };
}

export function tempBuildingFor(ext, ref, residentReport = false) {
  if (!ext || !ext.house || !(ext.street || ext.street_raw)) return null;
  if (!residentReport && !["heating", "leak"].includes(ext.category)) return null;
  if (!residentReport && streetSuggestion(ext, ref)) return null;
  const known = ext.street ? findStreet(ext.street, ref.streets) : null;
  const name = known ? known.street.ru : String(ext.street_raw).trim();
  const label = name.charAt(0).toUpperCase() + name.slice(1);
  const house = String(ext.house).trim().toLowerCase();
  return {
    id: `tmp:${known ? known.street.id : streetKey(name)}:${house}`,
    street: known ? known.street.id : null,
    house,
    label_ru: `${known ? "ул. " : ""}${label}, ${house}`,
    label_kz: `${label}, ${house}`,
    ctp: "ЦТП не известна",
    entrances: 0, floors: 0, apts_per_floor: 0, apartments: 0,
    propensity: 0.2,
    temp: true,
    temp_note: known
      ? `Улица ${known.street.ru} есть в справочнике, а дома ${house} нет. Проверьте номер, литеру или корпус.`
      : `Улицы «${label}» нет в справочнике. Жалобы склеены по адресу, паспорта дома нет: схема не строится.`,
  };
}

export function aptPosition(b, apt) {
  if (!b || b.temp || !apt || apt < 1 || apt > b.apartments) return null;
  const perEntr = b.floors * b.apts_per_floor;
  const entrance = Math.floor((apt - 1) / perEntr) + 1;
  const within = (apt - 1) % perEntr;
  return { entrance, floor: Math.floor(within / b.apts_per_floor) + 1, col: within % b.apts_per_floor };
}

function stackApartments(b, entrance, col) {
  const out = [];
  for (let f = 1; f <= b.floors; f++) out.push((entrance - 1) * b.floors * b.apts_per_floor + (f - 1) * b.apts_per_floor + col + 1);
  return out;
}

// ---------- байесовские утилиты ----------
function normalize(v) {
  const s = v.reduce((a, b) => a + b, 0) || 1;
  return v.map((x) => x / s);
}
function entropy(p) {
  return -p.reduce((a, x) => a + (x > 0 ? x * Math.log2(x) : 0), 0);
}
function applyAnswer(post, q, ans) {
  if (ans === "yes") return normalize(post.map((p, i) => p * q.p_yes[i]));
  if (ans === "no") return normalize(post.map((p, i) => p * (1 - q.p_yes[i])));
  return post;
}
function toObj(v) {
  return Object.fromEntries(HYP.map((h, i) => [h, v[i]]));
}

// ---------- главная функция: из сырых сообщений → полное состояние для диспетчера ----------
export function compute(raw, ref, P = DEFAULT_PARAMS) {
  const QS = P.questions || DEFAULT_QUESTIONS;
  const callbacks = raw.callbacks || {};
  const resolutions = raw.resolutions || [];
  const B = Object.fromEntries(ref.buildings.map((b) => [b.id, b]));
  const T = {}; // временные дома этого состояния
  const msgs = raw.messages.map((m) => {
    let b = m.ext ? (m.forceBuilding ? B[m.forceBuilding] : null) || matchBuilding(m.ext, ref) : null;
    if (!b && m.ext) {
      const t = tempBuildingFor(m.ext, ref, !!m.owner);
      if (t) b = T[t.id] ||= B[t.id] = t;
    }
    const out = { ...m, building: b ? b.id : null };
    if (!b && m.ext) {
      const sg = streetSuggestion(m.ext, ref);
      if (sg) out.suggest = sg;
    }
    if (b) {
      const r = [...resolutions].reverse().find((r) => inScope(r, b) && m.ts <= r.ts);
      if (r) out.resolved_by = r.id;
    }
    return out;
  });
  const active = msgs.filter((m) => !m.resolved_by);

  // --- Шаг 1 склейки: сообщения → квартиры (домохозяйства) ---
  const households = {};
  const phoneIndex = {};
  const sorted = [...active].sort((a, b) => (a.apt_first ? -1 : 0) || a.ts.localeCompare(b.ts));
  // сначала сообщения с номером квартиры, потом без — чтобы привязать «безномерные» по телефону
  const withApt = sorted.filter((m) => m.building && m.ext?.apartment);
  const noApt = sorted.filter((m) => m.building && !m.ext?.apartment);
  for (const m of withApt) {
    const key = `${m.building}#${m.ext.apartment}`;
    if (!households[key]) households[key] = { key, building: m.building, apartment: m.ext.apartment, messages: [], phones: new Set(), links: [] };
    const h = households[key];
    if (h.messages.length) {
      const why = [{ field: "адрес", w: 3.0, note: aliasNote(h.messages[0], m) }, { field: "квартира", w: 4.5, note: `кв. ${m.ext.apartment}` }];
      if (m.phone && h.phones.has(m.phone)) why.push({ field: "телефон", w: 6.0, note: "тот же номер" });
      h.links.push({ msg: m.id, why, total: why.reduce((a, x) => a + x.w, 0) });
    }
    h.messages.push(m.id);
    if (m.phone) {
      h.phones.add(m.phone);
      phoneIndex[`${m.building}|${m.phone}`] = key;
    }
  }
  for (const m of noApt) {
    const pk = m.phone ? phoneIndex[`${m.building}|${m.phone}`] : null;
    if (pk) {
      const h = households[pk];
      const why = [{ field: "адрес", w: 3.0, note: "тот же дом" }, { field: "телефон", w: 6.0, note: "тот же номер, квартира не указана" }];
      h.links.push({ msg: m.id, why, total: 9.0 });
      h.messages.push(m.id);
    } else {
      // без номера квартиры: повторы с одного телефона — один житель, а не несколько квартир
      const key = m.phone ? `${m.building}#?tel:${m.phone}` : `${m.building}#?${m.id}`;
      if (households[key]) {
        households[key].links.push({ msg: m.id, why: [{ field: "адрес", w: 3.0, note: "тот же дом" }, { field: "телефон", w: 6.0, note: "тот же номер" }], total: 9.0 });
        households[key].messages.push(m.id);
      } else households[key] = { key, building: m.building, apartment: null, messages: [m.id], phones: new Set(m.phone ? [m.phone] : []), links: [] };
    }
  }
  const M = Object.fromEntries(msgs.map((m) => [m.id, m]));
  for (const h of Object.values(households)) {
    const exts = h.messages.map((id) => M[id].ext);
    h.symptoms = [...new Set(exts.flatMap((e) => e.symptoms || []))];
    h.categories = [...new Set(exts.map((e) => e.category))];
    h.cold = h.symptoms.some((s) => COLD_SYMPTOMS.has(s));
    h.leak = h.categories.includes("leak");
    // «во всём доме холодно»: от председателя ОСИ при обзвоне (диспетчер) или из текста жителя — разный вес
    h.whole_building = h.messages.some((id) => M[id].ext?.whole_building && M[id].ext_source === "dispatcher");
    h.whole_building_text = h.messages.some((id) => M[id].ext?.whole_building && M[id].ext_source !== "dispatcher");
    h.entrance = exts.map((e) => e.entrance).find((x) => x != null) ?? null;
    h.floor = exts.map((e) => e.floor).find((x) => x != null) ?? null;
    h.vulnerable = exts.some((e) => e.vulnerable);
    const temps = exts.map((e) => e.indoor_temp).filter((x) => typeof x === "number");
    h.indoor_temp = temps.length ? Math.min(...temps) : null;
    h.hw = h.symptoms.includes("no_hot_water") ? "gone" : h.symptoms.includes("hot_water_ok") ? "ok" : null;
    h.pos = h.apartment ? aptPosition(B[h.building], h.apartment) : null;
    // ни номера квартиры, ни телефона: неизвестно, тот же это житель или другой — считаем отдельно
    h.unnumbered = !h.apartment && h.phones.size === 0;
    h.phones = [...h.phones];
    h.split = raw.splits.includes(h.key);
    const first = M[h.messages[0]];
    h.first_ts = first.ts;
    h.lang = first.ext.lang;
  }

  // --- Шаг 2 склейки: квартиры → инцидент по дому (отделённые диспетчером — отдельно) ---
  const incidents = {};
  for (const h of Object.values(households)) {
    const relevant = h.categories.some((c) => c === "heating" || c === "leak");
    if (!relevant) continue;
    const id = h.split ? `${h.building}~${h.key}` : h.building;
    if (!incidents[id]) incidents[id] = { id, building: h.building, split_from: h.split ? h.building : null, households: [], messages: [] };
    incidents[id].households.push(h.key);
    incidents[id].messages.push(...h.messages);
  }

  // --- локальная диагностика (без учёта соседних домов) ---
  for (const inc of Object.values(incidents)) {
    inc.reopened = reopenedInfo(inc, B[inc.building], resolutions);
    inc.local = diagnose(inc, households, B[inc.building], raw.answers[inc.id] || {}, null, P, QS);
  }
  // дом «целиком холодный» — кандидат на аварию выше по сети
  const wideByCtp = {};
  for (const inc of Object.values(incidents)) {
    if (inc.split_from || B[inc.building].temp) continue;
    const p = inc.local.posterior;
    const wide = (p.ITP + p.CTP >= P.ctp.wide && inc.local.n_cold >= 1) || callbacks[inc.building] === "cold";
    inc.wide = wide;
    if (wide) (wideByCtp[B[inc.building].ctp] ||= []).push(inc.building);
  }

  // --- анализ ЦТП: жалобы + молчание соседей ---
  const ctps = {};
  const BASE = P.ctp.base;
  const PRIOR_CTP = P.ctp.prior;
  for (const b of ref.buildings) (ctps[b.ctp] ||= { id: b.ctp, buildings: [] }).buildings.push(b.id);
  for (const c of Object.values(ctps)) {
    const wide = new Set(wideByCtp[c.id] || []);
    const complaining = c.buildings.filter((id) => wide.has(id));
    let logLR = 0;
    for (const id of c.buildings) {
      const p = B[id].propensity;
      if (wide.has(id)) logLR += Math.log(p / BASE);
      else if (callbacks[id] === "warm") logLR += Math.log(P.ctp.warm_if_ctp / 1);
      else logLR += Math.log((1 - p) / (1 - BASE));
    }
    const odds = (PRIOR_CTP / (1 - PRIOR_CTP)) * Math.exp(logLR);
    let post = odds / (1 + odds);
    const confirmed = raw.notices.some((n) => n.type === "ctp" && n.ctp === c.id);
    if (confirmed) post = 1;
    c.complaining = complaining;
    c.posterior = complaining.length ? post : 0;
    c.confirmed = confirmed;
    c.silent = c.buildings
      .filter((id) => !wide.has(id) && callbacks[id] !== "warm")
      .map((id) => {
        const p = B[id].propensity;
        const pc = (c.posterior * (1 - p)) / (c.posterior * (1 - p) + (1 - c.posterior) * (1 - BASE));
        const hasAny = Object.values(incidents).some((i) => i.building === id);
        return { building: id, p_cold: pc, propensity: p, has_some_complaints: hasAny, callback: callbacks[id] || null };
      })
      .sort((a, b) => b.p_cold - a.p_cold || a.propensity - b.propensity);
    c.warm = c.buildings.filter((id) => callbacks[id] === "warm");
    c.called_cold = c.buildings.filter((id) => callbacks[id] === "cold");
    c.alert = complaining.length >= P.ctp.min_buildings && c.posterior >= P.ctp.alert;
  }

  // --- финальная диагностика с учётом соседей по ЦТП ---
  for (const inc of Object.values(incidents)) {
    const b = B[inc.building];
    let nb = null;
    if (!b.temp) {
      const nbWide = (wideByCtp[b.ctp] || []).filter((id) => id !== inc.building).length;
      const ctpConfirmed = raw.notices.some((n) => n.type === "ctp" && n.ctp === b.ctp);
      const nbWarm = ctps[b.ctp].warm.length;
      nb = { nbWide, nbWarm, ctpConfirmed, ctp: b.ctp, reopened: inc.reopened };
    }
    inc.dx = diagnose(inc, households, b, raw.answers[inc.id] || {}, nb, P, QS);
    inc.challenge = challengeRules(inc, households, M, raw.kept);
    if (raw.llmChallenges[inc.id] && !raw.kept.includes(raw.llmChallenges[inc.id].household)) inc.challenge_llm = raw.llmChallenges[inc.id];
    inc.confirmed = raw.notices.some((n) => (n.type === "building" && n.building === inc.building && !inc.split_from) || (n.type === "ctp" && n.ctp === b.ctp && !inc.split_from));
    inc.first_ts = inc.messages.map((id) => M[id].ts).sort()[0];
    inc.priority = priorityOf(inc, households);
  }

  // --- уведомления (notice): подтверждённые инциденты «поглощают» новые сообщения ---
  for (const m of msgs) {
    m.status = "queued";
    const cat = m.ext?.category;
    if (cat === "chatter") m.status = "ignored";
    else if (cat === "gas") m.status = "urgent_other";
    else if (cat === "other") m.status = m.ext.review ? "needs_review" : "not_heating";
    else if (!m.building) m.status = "needs_address";
    else if (m.resolved_by) m.status = "resolved";
    if (m.status !== "queued") continue;
    const h = Object.values(households).find((x) => x.messages.includes(m.id));
    if (h && h.split) continue;
    for (const n of raw.notices) {
      const b = B[m.building];
      const inScope = (n.type === "building" && n.building === m.building) || (n.type === "ctp" && n.ctp === b.ctp);
      const isHeat = cat === "heating" && (m.ext.symptoms || []).some((s) => COLD_SYMPTOMS.has(s) || s === "no_hot_water");
      if (inScope && isHeat) {
        m.status = "absorbed";
        m.absorbed_by = n.id;
        break;
      }
    }
  }

  const counts = {
    messages: msgs.length,
    households: Object.values(households).filter((h) => !h.unnumbered && h.categories.some((c) => c === "heating" || c === "leak")).length,
    households_unnumbered: Object.values(households).filter((h) => h.unnumbered && h.categories.some((c) => c === "heating" || c === "leak")).length,
    incidents: Object.keys(incidents).length,
    queue: msgs.filter((m) => !["absorbed", "ignored", "resolved"].includes(m.status)).length,
    resolved: msgs.filter((m) => m.status === "resolved").length,
    absorbed: msgs.filter((m) => m.status === "absorbed").length,
    needs_address: msgs.filter((m) => m.status === "needs_address").length,
    needs_review: msgs.filter((m) => m.status === "needs_review").length,
    temp_buildings: Object.keys(T).length,
  };
  for (const h of Object.values(households)) delete h.phones;
  return { messages: msgs, households, incidents, ctps, counts, notices: raw.notices, resolutions, callbacks, temp_buildings: Object.values(T) };
}

function inScope(r, b) {
  return (r.type === "building" && r.building === b.id) || (r.type === "ctp" && r.ctp === b.ctp);
}

// снова пишут после того, как диспетчер отметил «ремонт выполнен»
function reopenedInfo(inc, b, resolutions) {
  const r = [...resolutions].reverse().find((r) => inScope(r, b));
  return r ? { id: r.id, at: r.ts, label: r.label } : null;
}

// приоритет для очереди: уязвимые жители, температура в квартире, масштаб, повтор после ремонта
function priorityOf(inc, households) {
  const hs = inc.households.map((k) => households[k]);
  const vulnerable = hs.filter((h) => h.vulnerable).length;
  const temps = hs.map((h) => h.indoor_temp).filter((x) => typeof x === "number");
  const minTemp = temps.length ? Math.min(...temps) : null;
  const reasons = [];
  let score = Math.min(hs.length, 20);
  if (vulnerable) {
    score += 10 * vulnerable;
    reasons.push(`уязвимые жители: ${vulnerable}`);
  }
  if (minTemp !== null && minTemp <= 16) {
    score += 18 - minTemp;
    reasons.push(`+${minTemp}°C в квартире`);
  }
  if (inc.reopened) {
    score += 15;
    reasons.push("повторно после ремонта");
  }
  if (inc.dx?.best === "CTP" && inc.dx?.kind === "heating") score += 10;
  return { score, vulnerable, min_temp: minTemp, reasons };
}

function aliasNote(m1, m2) {
  const s1 = m1.ext?.street_raw || "";
  const s2 = m2.ext?.street_raw || "";
  return s1 && s2 && s1.toLowerCase() !== s2.toLowerCase() ? `«${s1}» = «${s2}»` : "тот же дом";
}

// ---------- диагностика инцидента ----------
function diagnose(inc, households, b, answers, nb, P, QS) {
  const L = P.lik;
  const Q = Object.fromEntries(QS.map((q) => [q.id, q]));
  const hs = inc.households.map((k) => households[k]);
  const coldHs = hs.filter((h) => h.cold);
  const cells = coldHs.filter((h) => h.pos).map((h) => ({ ...h.pos, apt: h.apartment }));
  const evidence = [];
  let post = normalize([...P.prior]);
  const push = (label, lik) => {
    const before = post;
    post = normalize(post.map((p, i) => p * lik[i]));
    evidence.push({ label, lik: toObj(lik), before: toObj(before), after: toObj(post) });
  };

  // 1) узор на фасаде
  const n = cells.length;
  let pattern = "none";
  let stack = null;
  let topOnly = false;
  if (n === 1) {
    pattern = "single";
    push("Холодно в одной квартире", L.single);
  } else if (n >= 2) {
    const cnt = {};
    for (const c of cells) cnt[`${c.entrance}:${c.col}`] = (cnt[`${c.entrance}:${c.col}`] || 0) + 1;
    const [topKey, topCnt] = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    const share = topCnt / n;
    if (share >= 0.75) {
      pattern = "stack";
      const [e, col] = topKey.split(":").map(Number);
      stack = { entrance: e, col, apartments: stackApartments(b, e, col), cold_in_stack: topCnt };
      push(`Холодные квартиры выстроились в вертикальную колонку: подъезд ${e}, ${col + 1}-я квартира на площадке (${topCnt} из ${n})`, n >= 3 ? L.stack_many : L.stack_two);
    } else {
      pattern = "spread";
      const entr = new Set(cells.map((c) => c.entrance)).size;
      topOnly = n >= 3 && cells.every((c) => c.floor >= b.floors - 2);
      push(`Холодно в разных стояках${entr > 1 ? ` и подъездах (${entr})` : ""}: ${n} квартир`, n >= 3 ? L.spread_many : L.spread_two);
      if (topOnly) push("Холодно в основном на верхних этажах — похоже на нехватку давления", L.top_only);
    }
  } else if (coldHs.length) {
    // Номеров квартир нет: узор не построить, но число жалоб и подъезды/этажи из текста — тоже свидетельство.
    // Пять жалоб из одного дома — это не «одна квартира».
    const k = coldHs.length;
    const known = coldHs.filter((h) => h.apartment).length;
    const ents = new Set(coldHs.map((h) => h.entrance).filter((x) => x != null));
    const floors = new Set(coldHs.map((h) => h.floor).filter((x) => x != null));
    if (b.temp && known) {
      // дом вне справочника: номера квартир есть, а паспорта (подъезды × этажи) нет — считаем квартиры
      const lbl = `${known} ${known === 1 ? "квартира" : known < 5 ? "квартиры" : "квартир"} в доме вне справочника — паспорта нет, узор не построить`;
      // без паспорта подъезды и стояки неизвестны: стояк и узел не различить — вес ровнее, уверенность ниже
      push(lbl, known >= 3 ? L.temp_many : known === 2 ? L.unknown_two : L.single);
    } else if (ents.size >= 2) push(`Из текста: холодно в разных подъездах (${[...ents].sort().join(", ")}) — это уровень всего дома`, k >= 3 ? L.spread_many : L.spread_two);
    else if (ents.size === 1 && floors.size >= 2) push(`Из текста: подъезд ${[...ents][0]}, разные этажи (${[...floors].sort((a, b) => a - b).join(", ")}) — стояк или узел`, L.entrance_floors);
    else if (k >= 3) push(`${k} жалоб из дома без номеров квартир — на одну квартиру не похоже`, L.unknown_many);
    else if (k === 2) push("Две жалобы из дома без номеров квартир", L.unknown_two);
    else push("Номер квартиры неизвестен — узор на фасаде не построить", [1, 1, 1, 1]);
  }

  if (hs.some((h) => h.whole_building)) push("Председатель ОСИ по телефону: холодно во всём доме", L.osi_whole_building);
  else if (hs.some((h) => h.whole_building_text)) push("Житель пишет: холодно во всём доме", L.resident_whole_building);

  // 2) симптомы из сообщений = уже известные ответы на вопросы
  const known = { ...answers };
  const autoKnown = {};
  const hwGone = coldHs.filter((h) => h.hw === "gone").length;
  const hwOk = coldHs.filter((h) => h.hw === "ok").length;
  if (!known.q_hw && (hwGone || hwOk)) autoKnown.q_hw = hwGone > hwOk ? "yes" : "no";
  const air = coldHs.filter((h) => h.symptoms.includes("airlock")).length;
  if (!known.q_radiator_top && air && air >= coldHs.length / 3) autoKnown.q_radiator_top = "yes";
  for (const [qid, ans] of Object.entries(autoKnown)) {
    const q = Q[qid];
    push(`Из текста жалоб: «${q.ru}» → ${ans === "yes" ? "да" : "нет"}`, ans === "yes" ? q.p_yes : q.p_yes.map((x) => 1 - x));
  }
  for (const [qid, ans] of Object.entries(answers)) {
    if (ans === "unknown") continue;
    const q = Q[qid];
    push(`Ответ жителя: «${q.ru}» → ${ans === "yes" ? "да" : "нет"}`, ans === "yes" ? q.p_yes : q.p_yes.map((x) => 1 - x));
  }

  // 3) соседние дома на той же ЦТП
  if (nb) {
    if (nb.ctpConfirmed) push(`Диспетчер подтвердил аварию на ${nb.ctp}`, L.ctp_confirmed);
    // каждый следующий холодный сосед — ещё одно свидетельство, но не больше двух: соседи не независимы
    else if (nb.nbWide >= 1) push(`На ${nb.ctp} холодно ещё в ${nb.nbWide} дом(ах) целиком`, L.neighbours_cold.map((x) => x ** Math.min(nb.nbWide, 2)));
    else push(`Соседние дома на ${nb.ctp} не жалуются`, L.neighbours_quiet);
    if (nb.nbWarm && !nb.ctpConfirmed) push(`Обзвон: в ${nb.nbWarm} дом(ах) на ${nb.ctp} тепло — авария на ЦТП маловероятна`, [1, 1, 1, P.ctp.warm_if_ctp ** nb.nbWarm]);
    if (nb.reopened) push(`Снова холодно после «ремонт выполнен» (${nb.reopened.label}) — после запуска системы часто остаётся воздух в стояках`, L.reopened);
  }

  const posterior = toObj(post);
  const best = HYP[post.indexOf(Math.max(...post))];

  // 4) выбор уточняющего вопроса: максимальный ожидаемый прирост информации
  const asked = new Set([...Object.keys(answers), ...Object.keys(autoKnown)]);
  const H0 = entropy(post);
  const cands = QS.filter((q) => !asked.has(q.id)).map((q) => {
    const pYes = post.reduce((a, p, i) => a + p * q.p_yes[i], 0);
    const postYes = applyAnswer(post, q, "yes");
    const postNo = applyAnswer(post, q, "no");
    const eH = pYes * entropy(postYes) + (1 - pYes) * entropy(postNo);
    return { id: q.id, ru: q.ru, kz: q.kz, gain: H0 - eH, p_yes: pYes, if_yes: toObj(postYes), if_no: toObj(postNo) };
  });
  cands.sort((a, b) => b.gain - a.gain);
  const maxP = Math.max(...post);
  const question = cands.length && maxP < P.question.max_confidence && cands[0].gain > P.question.min_gain_bits ? cands[0] : null;

  // инцидент без жалоб на холод: течь или только горячая вода — это другая служба
  let kind = "heating";
  let action = actionText(best, b, stack, topOnly);
  if (!coldHs.length && hs.some((h) => h.leak)) {
    kind = "leak";
    action = { who: "Аварийная сантехника (ОСИ / КСК)", text: "Течь: перекрыть стояк или радиатор, вызвать сантехника. Это не отсутствие тепла — бригада теплосети не нужна." };
  } else if (!coldHs.length && hs.some((h) => h.hw === "gone")) {
    kind = "hot_water";
    action = { who: "Служба ГВС / ОСИ", text: "Батареи тёплые, нет только горячей воды: проверить контур ГВС (водоподогреватель, циркуляция), а не отопление." };
  }
  return {
    kind,
    posterior,
    best,
    confidence: maxP,
    evidence,
    pattern,
    stack,
    top_only: topOnly,
    n_cold: coldHs.length,
    cells,
    // данных мало: квартир без номера больше, чем с номером, или номеров нет совсем
    need_apartments: !b.temp && coldHs.length > 0 && cells.length < coldHs.length / 2,
    temp_building: !!b.temp,
    question: kind === "heating" ? question : null,
    question_alternatives: cands.slice(1, 3),
    action,
  };
}

function actionText(best, b, stack, topOnly) {
  if (best === "APT") return { who: "Сантехник ОСИ", text: "Похоже на проблему внутри квартиры: воздух в радиаторе или закрытый кран. Бригада теплосети не нужна." };
  if (best === "RISER")
    return {
      who: "Сантехник ОСИ",
      text: stack
        ? `Стояк: подъезд ${stack.entrance}, ${stack.col + 1}-я квартира на площадке (кв. ${stack.apartments.join(", ")}). Стравить воздух в верхней точке, проверить задвижку стояка в подвале.`
        : "Проверить стояк: стравить воздух, проверить задвижку в подвале.",
    };
  // Граница ответственности — входные задвижки узла управления: тепловой узел и всё, что внутри дома, — зона ОСИ/КСК.
  // Теплосеть нужна, только если давления нет уже до входных задвижек.
  if (best === "ITP")
    return {
      who: "ОСИ / КСК, затем теплосеть при необходимости",
      text: `Тепловой узел дома (ИТП / элеватор в подвале) — зона ОСИ.${topOnly ? " Холодно в основном наверху: проверить перепад давления на вводе и элеватор, стравить воздух." : " Проверить узел: задвижки, фильтры, элеватор."} Если давления нет уже до входных задвижек — это сторона теплосети, вызвать её бригаду.`,
    };
  return { who: "Аварийная бригада теплосети", text: `Вероятна авария на ${b.ctp} или магистрали. Выезд на ${b.ctp}; обзвонить молчащие дома этой ЦТП.` };
}

// ---------- ИИ-оппонент (версия на правилах): какая жалоба не вписывается в инцидент ----------
function challengeRules(inc, households, M, kept) {
  if (inc.split_from) return null;
  const hs = inc.households.map((k) => households[k]).filter((h) => !kept.includes(h.key));
  let best = null;
  for (const h of hs) {
    let score = 0;
    let reason = "";
    if (h.leak) {
      score = 3;
      reason = "Это течь, а не отсутствие тепла: нужна аварийная сантехника, а не бригада по отоплению.";
    } else if (!h.cold && h.hw === "gone") {
      score = 2.5;
      reason = "Батареи тёплые, пропала только горячая вода — это система ГВС, не отопление.";
    } else if (h.cold && inc.dx?.stack && h.pos && (h.pos.entrance !== inc.dx.stack.entrance || h.pos.col !== inc.dx.stack.col) && inc.dx.best === "RISER") {
      score = 1.5;
      reason = `Квартира в другом стояке (подъезд ${h.pos.entrance}), а инцидент — про стояк подъезда ${inc.dx.stack.entrance}.`;
    }
    if (score > (best?.score || 0)) best = { household: h.key, apartment: h.apartment, score, reason, quote: M[h.messages[0]].text, source: "rules" };
  }
  return best && best.score >= 1.5 ? best : null;
}
