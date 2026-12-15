// Симулятор аварий: проверка диагностики «где авария» на тысячах синтетических случаев.
// npm run quality  →  data/quality.json (его показывает панель «Качество» в интерфейсе)
//
// Чем симулятор отличается от движка: жалобы порождает отдельная «физическая» модель
// (какие квартиры остывают при аварии на каждом уровне, сколько жителей пишет, кто забывает номер квартиры,
// кто путает номер, что видно в квартире), а не таблицы вероятностей из params.js.
// Ответы жителей на вопросы берутся из этой же «правды» (с 10% ошибочных ответов).
// Ограничение: симулятор — тоже наша модель мира. Он проверяет логику и устойчивость, а не точность на реальных данных.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compute, HYP } from "./engine.js";
import { DEFAULT_PARAMS, perturbParams } from "./params.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(here, "..", "data");
const ref = JSON.parse(fs.readFileSync(path.join(DATA, "buildings.json"), "utf8"));
const STREET = Object.fromEntries(ref.streets.map((s) => [s.id, s]));
const N_PER_LEVEL = Number(process.env.SIM_N || 300);

let seed = 7;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296), seed / 4294967296);
const pick = (a) => a[Math.floor(rand() * a.length)];
const chance = (p) => rand() < p;

const aptNo = (b, e, f, c) => (e - 1) * b.floors * b.apts_per_floor + (f - 1) * b.apts_per_floor + c + 1;
const allApts = (b) => Array.from({ length: b.apartments }, (_, i) => i + 1);

// ---------- «физика» аварии: какие квартиры холодные ----------
function scenario(level, activity) {
  const b = pick(ref.buildings);
  const truth = { level, ctp: b.ctp, hwGone: false, airlock: false };
  const cold = new Map(); // buildingId -> [квартиры]
  if (level === "APT") {
    cold.set(b.id, [1 + Math.floor(rand() * b.apartments)]);
    truth.airlock = chance(0.55);
  } else if (level === "RISER") {
    const e = 1 + Math.floor(rand() * b.entrances);
    const c = Math.floor(rand() * b.apts_per_floor);
    const from = chance(0.3) ? Math.max(1, b.floors - 3) : 1; // иногда холодно только в верхней части стояка
    const apts = [];
    for (let f = from; f <= b.floors; f++) apts.push(aptNo(b, e, f, c));
    cold.set(b.id, apts);
    truth.airlock = chance(0.4);
  } else if (level === "ITP") {
    const topOnly = chance(0.25);
    cold.set(b.id, allApts(b).filter((a) => !topOnly || Math.floor(((a - 1) % (b.floors * b.apts_per_floor)) / b.apts_per_floor) + 1 >= b.floors - 2));
    truth.hwGone = chance(0.5);
  } else {
    for (const x of ref.buildings.filter((x) => x.ctp === b.ctp)) cold.set(x.id, allApts(x));
    truth.hwGone = chance(0.7);
  }

  // ---------- поведение жителей: кто пишет и что ----------
  const msgs = [];
  let phone = 1;
  const write = (bid, apt, symptomsExtra = []) => {
    const bb = ref.buildings.find((x) => x.id === bid);
    const ph = `sim${phone++}`;
    const reps = chance(0.3) ? 2 : 1;
    for (let r = 0; r < reps; r++) {
      const symptoms = ["cold_radiators", ...symptomsExtra];
      if (chance(0.35)) symptoms.push(truth.hwGone ? "no_hot_water" : "hot_water_ok");
      if (truth.airlock && chance(0.5)) symptoms.push("airlock");
      let apartment = chance(0.2) ? null : apt; // забыли номер квартиры
      if (apartment && chance(0.03)) apartment = 1 + Math.floor(rand() * bb.apartments); // перепутали номер
      msgs.push({ building: bid, phone: ph, ext: { lang: "ru", category: "heating", street: STREET[bb.street].ru, street_raw: null, house: bb.house, apartment, floor: null, entrance: null, symptoms, onset: null, summary_ru: "", missing: [] } });
    }
  };
  for (const [bid, apts] of cold) {
    const bb = ref.buildings.find((x) => x.id === bid);
    const rate = level === "APT" ? 1 : activity.base + activity.k * bb.propensity; // доля холодных квартир, которые напишут
    let writers = apts.filter(() => chance(rate));
    if (bid === b.id && !writers.length) writers = [pick(apts)]; // случай существует, потому что кто-то написал
    for (const a of writers) write(bid, a);
  }
  // перемешиваем порядок жалоб
  const order = msgs.map((m) => ({ m, k: rand() })).sort((x, y) => x.k - y.k).map((x) => x.m);
  // фон обычного зимнего утра: в каждом доме города независимо бывают свои мелкие проблемы
  // (воздух в батарее, закрытый кран): 15% домов — одна квартира, 5% — две квартиры в разных местах
  const noise = [];
  for (const nb of ref.buildings) {
    if (cold.has(nb.id)) continue;
    const k = chance(0.05) ? 2 : chance(0.15 / 0.95) ? 1 : 0;
    for (let i = 0; i < k; i++) noise.push({ building: nb.id, phone: `noise${nb.id}${i}`, ext: { lang: "ru", category: "heating", street: STREET[nb.street].ru, street_raw: null, house: nb.house, apartment: 1 + Math.floor(rand() * nb.apartments), floor: null, entrance: null, symptoms: ["cold_radiators"], onset: null, summary_ru: "", missing: [] } });
  }
  return { truth, focus: order[0].building, msgs: order, noise };
}

// ответ жителя на вопрос по «правде» (10% — ошибочный ответ)
function answerFor(qid, t) {
  const truth = {
    q_hw: t.hwGone,
    q_upstairs: t.level !== "APT",
    q_stairwell: t.level === "APT" || t.level === "RISER",
    q_neighbor_house: t.level === "CTP",
    q_radiator_top: t.airlock,
  }[qid];
  const v = chance(0.1) ? !truth : truth;
  return v ? "yes" : "no";
}

function raw(messages, answers = {}) {
  let ts = Date.parse("2026-12-15T01:00:00Z");
  return {
    messages: messages.map((m, i) => ({ id: `S${i}`, ts: new Date((ts += 60000)).toISOString(), channel: "sim", phone: m.phone, text: "", ext: m.ext, ext_source: "sim" })),
    answers, splits: [], kept: [], notices: [], llmChallenges: {}, callbacks: {}, resolutions: [],
  };
}

// простое правило «как сейчас»: группировка по дому, без фасада и без вопросов
function baseline(sc, k) {
  const ms = [...sc.noise, ...sc.msgs.slice(0, k)];
  const aptsBy = {};
  for (const m of ms) (aptsBy[m.building] ||= new Set()).add(m.ext.apartment ?? m.phone);
  const n = aptsBy[sc.focus]?.size || 0;
  const ctp = ref.buildings.find((x) => x.id === sc.focus).ctp;
  const others = Object.entries(aptsBy).filter(([bid, s]) => bid !== sc.focus && s.size >= 2 && ref.buildings.find((x) => x.id === bid).ctp === ctp).length;
  if (others >= 1 && n >= 2) return "CTP";
  if (n >= 3) return "ITP";
  return "APT";
}

// граница ответственности — входные задвижки узла: тепловой узел дома обслуживает ОСИ
const CREW = { APT: "ОСИ", RISER: "ОСИ", ITP: "ОСИ", CTP: "теплосеть" };

function run(P, scenarios, withQuestions) {
  const res = [];
  for (const sc of scenarios) {
    const r = { level: sc.truth.level };
    for (const [name, k] of [["k3", 3], ["k6", 6], ["all", Infinity]]) {
      const v = compute(raw([...sc.noise, ...sc.msgs.slice(0, k)]), ref, P);
      r[name] = v.incidents[sc.focus]?.dx.best || "none";
      if (name === "all") {
        r.false_ctp = sc.truth.level !== "CTP" && Object.values(v.ctps).some((c) => c.alert);
        r.base = baseline(sc, Infinity);
        r.base_false_ctp = sc.truth.level !== "CTP" && r.base === "CTP";
        r.base_k3 = baseline(sc, 3);
        if (withQuestions) {
          // диспетчер задаёт вопросы, которые выбирает система (до двух)
          const answers = {};
          let dx = v.incidents[sc.focus]?.dx;
          for (const step of ["q1", "q2"]) {
            if (dx?.question) answers[dx.question.id] = answerFor(dx.question.id, sc.truth);
            const v2 = compute(raw([...sc.noise, ...sc.msgs], { [sc.focus]: { ...answers } }), ref, P);
            dx = v2.incidents[sc.focus]?.dx;
            r[step] = dx?.best || "none";
            r[`${step}_asked`] = Object.keys(answers).length;
          }
        }
      }
    }
    res.push(r);
  }
  return res;
}

const acc = (rs, key) => rs.filter((r) => r[key] === r.level).length / rs.length;
const crewAcc = (rs, key) => rs.filter((r) => CREW[r[key]] === CREW[r.level]).length / rs.length;
const round = (x) => Math.round(x * 1000) / 1000;

// активность жителей: доля холодных квартир, которые напишут = base + k × «активность дома» (0,25…0,75)
const ACTIVITY = {
  low: { base: 0.03, k: 0.12, ru: "низкая (≈4–12% квартир пишут)" },
  mid: { base: 0.08, k: 0.3, ru: "средняя (≈15–30% квартир пишут)" },
};
const keys = ["k3", "k6", "all", "q1", "q2", "base_k3", "base"];
function evaluate(activity, P = DEFAULT_PARAMS, withQuestions = true) {
  const scenarios = [];
  for (const level of HYP) for (let i = 0; i < N_PER_LEVEL; i++) scenarios.push(scenario(level, activity));
  const main = run(P, scenarios, withQuestions);
  const levels = {};
  for (const h of HYP) {
    const rs = main.filter((r) => r.level === h);
    levels[h] = Object.fromEntries(keys.map((k) => [k, round(acc(rs, k))]));
  }
  const overall = Object.fromEntries(keys.map((k) => [k, round(HYP.reduce((a, h) => a + levels[h][k], 0) / HYP.length)]));
  const nonCtp = main.filter((r) => r.level !== "CTP");
  return {
    scenarios,
    levels,
    overall,
    crew: { ours: round(crewAcc(main, "q2")), ours_no_questions: round(crewAcc(main, "all")), baseline: round(crewAcc(main, "base")) },
    false_ctp_alarm: { ours: round(nonCtp.filter((r) => r.false_ctp).length / nonCtp.length), baseline: round(nonCtp.filter((r) => r.base_false_ctp).length / nonCtp.length) },
    avg_questions: round(main.reduce((a, r) => a + (r.q2_asked || 0), 0) / main.length),
  };
}
const results = { mid: evaluate(ACTIVITY.mid), low: evaluate(ACTIVITY.low) };
const { levels, overall, crew } = results.mid;
const scenarios = results.mid.scenarios;

// устойчивость к ошибкам экспертных чисел: каждый параметр × случайный множитель от 0,5 до 2 (точность после вопросов)
const sens = [];
const sub = scenarios.filter((_, i) => i % 3 === 0);
const SENS_RUNS = Number(process.env.SIM_SENS || 50);
for (let i = 0; i < SENS_RUNS; i++) {
  const P = perturbParams(rand, 2);
  const rs = run(P, sub, true);
  sens.push(HYP.reduce((a, h) => a + acc(rs.filter((r) => r.level === h), "q2"), 0) / HYP.length);
}
const sensitivity = { runs: sens.length, factor: 2, scenarios: sub.length, mean: round(sens.reduce((a, x) => a + x, 0) / sens.length), min: round(Math.min(...sens)), max: round(Math.max(...sens)) };

const strip = ({ scenarios, ...r }) => r;
const out = {
  at: new Date().toISOString(),
  n_per_level: N_PER_LEVEL,
  activity: { mid: ACTIVITY.mid.ru, low: ACTIVITY.low.ru },
  mid: strip(results.mid),
  low: strip(results.low),
  sensitivity,
};
fs.writeFileSync(path.join(DATA, "quality.json"), JSON.stringify(out, null, 1));

const p = (x) => `${Math.round(x * 100)}%`.padStart(5);
const RU = { APT: "квартира", RISER: "стояк", ITP: "ИТП дома", CTP: "ЦТП" };
for (const [k, r] of Object.entries(results)) {
  console.log(`\n=== Активность жителей: ${ACTIVITY[k].ru}; ${N_PER_LEVEL} случаев на уровень ===`);
  console.log("уровень    3 жалобы  6 жалоб  все  +1 вопрос  +2 вопроса | правило «по дому»: 3 жалобы / все");
  for (const h of [...HYP, "среднее"]) {
    const l = h === "среднее" ? r.overall : r.levels[h];
    console.log(`${(RU[h] || h).padEnd(9)} ${p(l.k3)}    ${p(l.k6)}  ${p(l.all)}   ${p(l.q1)}     ${p(l.q2)}   |  ${p(l.base_k3)} / ${p(l.base)}`);
  }
  console.log(`Нужная служба (ОСИ или теплосеть): ЖылуТап ${p(r.crew.ours)} (без вопросов ${p(r.crew.ours_no_questions)}), правило ${p(r.crew.baseline)}`);
  console.log(`Ложная тревога ЦТП: ЖылуТап ${p(r.false_ctp_alarm.ours)}, правило ${p(r.false_ctp_alarm.baseline)} · вопросов в среднем: ${r.avg_questions}`);
}
console.log(`\nУстойчивость (средняя активность): ${sensitivity.runs} наборов параметров, каждое число искажено до 2 раз → точность после вопросов в среднем ${p(sensitivity.mean)} (мин ${p(sensitivity.min)}, макс ${p(sensitivity.max)}), при исходных ${p(overall.q2)}`);
