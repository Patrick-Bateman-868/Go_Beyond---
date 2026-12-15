// Проверка качества извлечения на синтетическом наборе (у каждого сообщения есть эталон в поле truth).
// npm run eval            — правила (офлайн)
// npm run eval -- --llm   — ИИ (Groq или Claude, нужен ключ)
// добавьте --holdout или --holdout2, чтобы проверить на сообщениях, написанных вручную не по шаблонам
// результат дописывается в data/quality_extract.json (его показывает панель «Качество»)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractRules, mergeWithRules } from "./rules.js";
import { initLLM, llmStatus, extractBatch } from "./llm.js";
import { matchBuilding, compute } from "./engine.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(here, "..", "data");
const ref = JSON.parse(fs.readFileSync(path.join(DATA, "buildings.json"), "utf8"));
// --holdout:  16 сообщений, написанных вручную не по шаблонам генератора (по их ошибкам улучшались правила — это «dev»-набор)
// --holdout2: 20 сообщений, написанных ДО улучшения правил. Был честным тестом, но два его промаха («тоже замерзаем»,
//             «не топят») исправлены по рецензии — теперь это тоже dev-набор.
// --holdout3: честный тест: 20 сообщений от человека, который НЕ писал правила (data/holdout3.json, формат как у holdout2).
// --evil:     «злые» примеры по замечаниям рецензентов (12 и 12а, корпус 12/1, «мкр + дом», латиница, без квартиры,
//             две проблемы в одном сообщении, попытка инъекции). Правила дорабатывались по ним — это тоже dev-набор.
const holdout = process.argv.includes("--evil") ? "evil" : process.argv.includes("--holdout3") ? "holdout3" : process.argv.includes("--holdout2") ? "holdout2" : process.argv.includes("--holdout") ? "holdout" : null;
if (holdout === "holdout3" && !fs.existsSync(path.join(DATA, "holdout3.json"))) {
  console.log(`Нет data/holdout3.json. Это честный тест: 20 сообщений жителей на RU/KZ, которые пишет человек, не писавший правила
и не видевший dev-наборов. Формат — как в data/holdout2.json:
  [{"text": "…", "truth": {"building": "B07", "apartment": 12, "category": "heating", "vulnerable": false}}, …]
building — id дома из data/buildings.json или null, если адреса нет. Набор не правьте после первого прогона.`);
  process.exit(0);
}
const stream = JSON.parse(fs.readFileSync(path.join(DATA, holdout ? `${holdout}.json` : "stream.json"), "utf8"));
const useLLM = process.argv.includes("--llm");

let exts;
if (useLLM) {
  await initLLM();
  if (!llmStatus().enabled) {
    console.error(`ИИ недоступен: ${llmStatus().reason}`);
    process.exit(1);
  }
  exts = [];
  for (let s = 0; s < stream.length; s += 15) {
    const part = await extractBatch(stream.slice(s, s + 15).map((m) => m.text), ref.streets);
    const chunk = stream.slice(s, s + 15);
    exts.push(...chunk.map((m, j) => mergeWithRules(part ? part[j] : null, m.text, { streets: ref.streets })));
  }
} else {
  exts = stream.map((m) => extractRules(m.text, { streets: ref.streets }));
}

let bOk = 0, aOk = 0, aTot = 0, cOk = 0, vTp = 0, vFp = 0, vFn = 0;
const errors = [];
stream.forEach((m, i) => {
  const e = exts[i];
  const b = e ? matchBuilding(e, ref) : null;
  if ((b?.id || null) === m.truth.building) bOk++;
  else errors.push(`дом: «${m.text}» → ${b?.label_ru || "—"}`);
  if (m.truth.apartment) {
    aTot++;
    if (e?.apartment === m.truth.apartment) aOk++;
    else errors.push(`кв: «${m.text}» → ${e?.apartment} (ожидалось ${m.truth.apartment})`);
  }
  const vt = !!m.truth.vulnerable, vp = !!e?.vulnerable;
  if (vt && vp) vTp++;
  else if (vp) {
    vFp++;
    errors.push(`уязвимые: «${m.text}» → ложное срабатывание`);
  } else if (vt) {
    vFn++;
    errors.push(`уязвимые: «${m.text}» → пропущено`);
  }
  if (e?.category === m.truth.category) cOk++;
  else errors.push(`категория: «${m.text}» → ${e?.category} (ожидалось ${m.truth.category})`);
});
// точность дома по языку жалобы (если язык размечен в эталоне)
const byLang = {};
stream.forEach((m, i) => {
  const l = m.truth.lang;
  if (!l) return;
  const b = exts[i] ? matchBuilding(exts[i], ref) : null;
  byLang[l] = byLang[l] || [0, 0];
  byLang[l][1]++;
  if ((b?.id || null) === m.truth.building) byLang[l][0]++;
});

// качество склейки: пары сообщений «одна квартира» и ложные склейки разных домов (через тот же движок, что в интерфейсе)
const raw = {
  messages: stream.map((m, i) => ({ id: m.id || `X${i}`, ts: m.ts || new Date(Date.UTC(2026, 11, 15, 0, i)).toISOString(), phone: m.phone || null, text: m.text, ext: exts[i] || null })),
  answers: {}, splits: [], kept: [], notices: [], resolutions: [], callbacks: {}, llmChallenges: {},
};
const v = compute(raw, ref);
const hhOf = {};
for (const h of Object.values(v.households)) for (const id of h.messages) hhOf[id] = h.key;
const rel = stream.map((m, i) => ({ m, id: raw.messages[i].id })).filter((x) => x.m.truth.category === "heating" || x.m.truth.category === "leak");
// эталон «одна квартира»: дом + квартира; повтор того же жителя без номера (тот же телефон) — та же квартира
const aptByPhone = {};
for (const m of stream) if (m.phone && m.truth.building && m.truth.apartment) aptByPhone[`${m.truth.building}|${m.phone}`] = m.truth.apartment;
const th = rel.map((x, i) => {
  const apt = x.m.truth.apartment || (x.m.phone ? aptByPhone[`${x.m.truth.building}|${x.m.phone}`] : null);
  return x.m.truth.building && apt ? `${x.m.truth.building}#${apt}` : `solo${i}`;
});
const ph = rel.map((x, i) => hhOf[x.id] || `none${i}`);
const pb = rel.map((x, i) => v.messages.find((mm) => mm.id === x.id)?.building || `none${i}`);
let tp = 0, fp = 0, fn = 0, crossFalse = 0;
for (let i = 0; i < rel.length; i++)
  for (let j = i + 1; j < rel.length; j++) {
    const ts = th[i] === th[j], ps = ph[i] === ph[j];
    if (ts && ps) tp++;
    else if (ps) fp++;
    else if (ts) fn++;
    if (pb[i] === pb[j] && rel[i].m.truth.building !== rel[j].m.truth.building) crossFalse++;
  }

const p = (a, b) => `${a}/${b} (${Math.round((100 * a) / b)}%)`;
console.log(`Режим: ${useLLM ? `ИИ ${llmStatus().label} (${llmStatus().model})` : "правила"} · набор: ${holdout === "evil" ? "злые примеры (evil)" : holdout === "holdout2" ? "ручной тест (holdout2)" : holdout ? "ручной dev (holdout)" : "сгенерированный"} · сообщений: ${stream.length}`);
console.log(`Дом определён верно:       ${p(bOk, stream.length)}`);
console.log(`Квартира извлечена верно:  ${p(aOk, aTot)}`);
console.log(`Категория верна:           ${p(cOk, stream.length)}`);
if (vTp + vFn) console.log(`Уязвимые жители найдены:   ${p(vTp, vTp + vFn)} · ложных срабатываний: ${vFp}`);
if (Object.keys(byLang).length) console.log(`Дом по языку жалобы:       ${Object.entries(byLang).map(([l, [a, b]]) => `${l} ${p(a, b)}`).join(" · ")}`);
console.log(`Склейка «одна квартира»:   точность пар ${tp + fp ? p(tp, tp + fp) : "—"} · полнота ${tp + fn ? p(tp, tp + fn) : "—"} · ложных склеек разных домов: ${crossFalse}`);
const qf = path.join(DATA, "quality_extract.json");
const q = fs.existsSync(qf) ? JSON.parse(fs.readFileSync(qf, "utf8")) : {};
q[`${useLLM ? "llm" : "rules"}:${holdout || "generated"}`] = {
  at: new Date().toISOString(),
  mode: useLLM ? `ИИ ${llmStatus().label} (${llmStatus().model})` : "правила",
  set: holdout || "generated",
  n: stream.length,
  building: [bOk, stream.length],
  apartment: [aOk, aTot],
  category: [cOk, stream.length],
  vulnerable: vTp + vFn ? [vTp, vTp + vFn, vFp] : null,
  by_lang: Object.keys(byLang).length ? byLang : null,
  merge: { tp, fp, fn, cross_building_false: crossFalse },
};
fs.writeFileSync(qf, JSON.stringify(q, null, 1));
if (errors.length) console.log("\nОшибки:\n- " + errors.join("\n- "));
console.log(holdout === "evil" ? "\nЗлые примеры: по ним дорабатывались правила (это dev-набор). Ошибки выше — честный список того, что правила не умеют." : holdout === "holdout3" ? "\nholdout3 — честный тест: его писал не автор правил, и по нему ничего не настраивалось." : holdout === "holdout2" ? "\nholdout2 был тестом, но его промахи исправлены по рецензии — теперь это dev-набор. Честная проверка: --holdout3." : holdout ? "\nПо ошибкам этого набора улучшались правила — это dev-набор, а не честный тест (честный: --holdout3)." : "\nПравила писались под шаблоны генератора, поэтому 100% здесь ничего не доказывают. Честная проверка: --holdout3.");
