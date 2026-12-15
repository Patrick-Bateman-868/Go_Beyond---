// HTTP-сервер ЖылуТап (без фреймворков): API + статика из /public.
// Запуск: npm start  →  http://localhost:3000
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { compute, QUESTIONS, HYP_RU, matchBuilding } from "./engine.js";
import { extractRules, parseAnswerRules } from "./rules.js";
import { initLLM, llmStatus, extractBatch, parseAnswer, challengeIncident, FAST, SLOW } from "./llm.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, "..");
const DATA = path.join(ROOT, "data");
const PUB = path.join(ROOT, "public");
const PORT = Number(process.env.PORT || 3000);
// по умолчанию сервер доступен только с этого компьютера: на хакатоне общий Wi-Fi, а каждый вызов ИИ стоит денег.
// Открыть для сети: HOST=0.0.0.0 npm start
const HOST = process.env.HOST || "127.0.0.1";
const MAX_BODY = 256 * 1024;
const MAX_CHAT_LINES = 300;

if (!fs.existsSync(path.join(DATA, "stream.json"))) {
  console.error("Нет данных. Сначала: npm run gen");
  process.exit(1);
}
const ref = JSON.parse(fs.readFileSync(path.join(DATA, "buildings.json"), "utf8"));
const STREAM = JSON.parse(fs.readFileSync(path.join(DATA, "stream.json"), "utf8"));
const CHAT_SAMPLE = fs.readFileSync(path.join(DATA, "house_chat_azattyk14.txt"), "utf8");
const CHAT_META = JSON.parse(fs.readFileSync(path.join(DATA, "house_chat_meta.json"), "utf8"));
const B = Object.fromEntries(ref.buildings.map((b) => [b.id, b]));
const STREET = Object.fromEntries(ref.streets.map((s) => [s.id, s]));
const Q = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));

await initLLM();

// ---------- кэш ответов модели (чтобы демо не ждало повторных вызовов) ----------
const CACHE_FILE = path.join(DATA, "llm_cache.json");
// Повреждённый кэш (сервер упал во время записи) не должен мешать запуску: откладываем его в сторону и начинаем заново.
let cache = {};
if (fs.existsSync(CACHE_FILE)) {
  try {
    cache = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
  } catch (e) {
    const bad = `${CACHE_FILE}.broken-${Date.now()}`;
    fs.renameSync(CACHE_FILE, bad);
    console.error(`Кэш ИИ повреждён, отложен в ${path.basename(bad)}; начинаю с пустого.`);
  }
}
// запись через временный файл: при падении посередине старый кэш остаётся целым
const saveCache = () => {
  const tmp = `${CACHE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 1));
  fs.renameSync(tmp, CACHE_FILE);
};

// Ограничение вызовов ИИ: каждый стоит денег, а сервер можно открыть в сеть (HOST=0.0.0.0).
// Сверх лимита запрос разбирается правилами, и это видно в интерфейсе.
const LLM_PER_MIN = Number(process.env.ZHYLUTAP_LLM_PER_MIN || 30);
const llmCalls = [];
function llmBudget() {
  const now = Date.now();
  while (llmCalls.length && now - llmCalls[0] > 60_000) llmCalls.shift();
  if (llmCalls.length >= LLM_PER_MIN) {
    lastErrors.push(`${new Date().toISOString()} лимит ${LLM_PER_MIN} вызовов ИИ в минуту: разобрано правилами`);
    return false;
  }
  llmCalls.push(now);
  return true;
}
// «Локальный» запрос — с этого компьютера и не через прокси. Туннели (ngrok, cloudflared) приходят с 127.0.0.1,
// но добавляют X-Forwarded-For: такой запрос считается удалённым.
const isLocal = (req) =>
  ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req?.socket?.remoteAddress) &&
  !req.headers["x-forwarded-for"] && !req.headers["forwarded"] && !req.headers["x-real-ip"] && !req.headers["cf-connecting-ip"];
// Удалённым клиентам (HOST=0.0.0.0 или туннель) изменения разрешены только с токеном; без токена — только просмотр.
// Токен: ZHYLUTAP_TOKEN или случайный, печатается при запуске.
const TOKEN = process.env.ZHYLUTAP_TOKEN || crypto.randomBytes(6).toString("hex");
const canWrite = (req) => isLocal(req) || req.headers["x-zhylutap-token"] === TOKEN;
const keyOf = (text, def) => crypto.createHash("sha1").update(`${def ? def.streetRu + " " + def.house + "|" : ""}${text}`).digest("hex");

const lastErrors = [];
async function extractMany(texts, def = null, reqOpts = SLOW) {
  const results = new Array(texts.length).fill(null);
  const miss = [];
  texts.forEach((t, i) => {
    const c = cache[keyOf(t, def)];
    if (c) results[i] = { ext: c, source: "llm" };
    else miss.push(i);
  });
  if (miss.length && llmStatus().enabled) {
    for (let s = 0; s < miss.length; s += 15) {
      const part = miss.slice(s, s + 15);
      if (!llmBudget()) break;
      try {
        const got = await extractBatch(part.map((i) => texts[i]), ref.streets, def, reqOpts);
        if (got)
          part.forEach((i, j) => {
            if (got[j]) {
              const { i: _drop, ...ext } = got[j];
              cache[keyOf(texts[i], def)] = ext;
              results[i] = { ext, source: "llm" };
            }
          });
      } catch (e) {
        lastErrors.push(`${new Date().toISOString()} extract: ${e.message}`);
        console.error("LLM extract error:", e.message);
      }
    }
    saveCache();
  }
  texts.forEach((t, i) => {
    if (!results[i]) results[i] = { ext: extractRules(t, { streets: ref.streets, defaultBuilding: def }), source: "rules" };
  });
  return results;
}

// фоновая предобработка демо-потока, чтобы «живой» поток шёл без задержек
const pre = { done: 0, total: STREAM.length, running: false };
async function precompute() {
  if (!llmStatus().enabled) return;
  pre.running = true;
  const texts = STREAM.map((m) => m.text);
  for (let s = 0; s < texts.length; s += 15) {
    await extractMany(texts.slice(s, s + 15));
    pre.done = Math.min(texts.length, s + 15);
  }
  pre.running = false;
}

// ---------- состояние сессии диспетчера ----------
let st;
function reset() {
  st = { messages: [], answers: {}, answerLog: [], splits: [], kept: [], notices: [], resolutions: [], callbacks: {}, llmChallenges: {}, streamPos: 0, liveSeq: 1, seq: 0, events: [] };
}
reset();

function lastTs() {
  const ts = [...st.messages.map((m) => m.ts), ...st.resolutions.map((r) => r.ts)].sort();
  return ts.length ? ts[ts.length - 1] : "2026-12-15T01:00:00+05:00";
}
function addMinutes(iso, n) {
  return new Date(Date.parse(iso) + n * 60000).toISOString();
}

function view(extra = {}) {
  const v = compute(st, ref);
  const msgs = v.messages.map(({ truth, ...m }) => m);
  return {
    llm: { ...llmStatus(), precompute: pre, errors: lastErrors.slice(-3) },
    // временные дома (адрес разобран, а в справочнике дома нет) приходят вместе со справочником
    ref: { buildings: [...ref.buildings, ...v.temp_buildings], streets: ref.streets },
    hyp_ru: HYP_RU,
    stream: { pos: st.streamPos, total: STREAM.length },
    chat_sample: { text: CHAT_SAMPLE, building: CHAT_META.building, label: CHAT_META.label },
    ...v,
    messages: msgs,
    events: st.events.slice(-30),
    ...extra,
  };
}
// дом из справочника или временный дом текущего состояния
function buildingOf(id) {
  return B[id] || compute(st, ref).temp_buildings.find((b) => b.id === id) || null;
}
function event(text) {
  st.events.push({ ts: lastTs(), text });
}

// ---------- API ----------
const routes = {
  "GET /api/state": async () => view(),
  "POST /api/reset": async (body, req) => {
    // сброс демо — только с компьютера, где запущен сервер, даже если сервер открыт в сеть
    if (!isLocal(req)) throw new Error("сброс демо доступен только на компьютере с сервером");
    reset();
    return view();
  },
  "POST /api/stream/next": async (body) => {
    const n = Math.max(1, Math.min(20, Number(body.n || 1)));
    const chunk = STREAM.slice(st.streamPos, st.streamPos + n);
    const ex = await extractMany(chunk.map((m) => m.text));
    chunk.forEach((m, i) => st.messages.push({ ...m, ext: ex[i].ext, ext_source: ex[i].source }));
    st.streamPos += chunk.length;
    return view({ added: chunk.map((m) => m.id) });
  },
  "POST /api/ingest": async (body) => {
    const text = String(body.text || "").trim().slice(0, 1000);
    if (!text) throw new Error("пустое сообщение");
    const [ex] = await extractMany([text], null, FAST);
    const id = `L${String(st.liveSeq++).padStart(3, "0")}`;
    st.messages.push({ id, ts: addMinutes(lastTs(), 1), channel: String(body.channel || "Живой ввод").slice(0, 40), phone: body.phone ? String(body.phone).slice(0, 30) : null, text, ext: ex.ext, ext_source: ex.source });
    event(`Новая жалоба ${id} (${ex.source === "llm" ? "ИИ" : "правила"})`);
    return view({ added: [id], last_extraction: { id, ...ex } });
  },
  "POST /api/message/answer": async (body) => {
    const m = st.messages.find((x) => x.id === body.id);
    if (!m) throw new Error("нет сообщения");
    const combined = `${m.text} ${String(body.text || "").trim()}`;
    const [ex] = await extractMany([combined], null, FAST);
    m.text_original = m.text_original || m.text;
    m.text = combined;
    m.ext = ex.ext;
    m.ext_source = ex.source;
    event(`Уточнён адрес для ${m.id}`);
    return view({ last_extraction: { id: m.id, ...ex } });
  },
  "POST /api/incident/answer": async (body) => {
    const q = Q[body.qid];
    if (!q) throw new Error("нет вопроса");
    const before = compute(st, ref).incidents[body.incident]?.dx?.posterior;
    let parsed = null;
    let source = "rules";
    if (llmStatus().enabled && llmBudget()) {
      try {
        parsed = await parseAnswer(q.ru, String(body.text || ""));
        if (parsed) source = "llm";
      } catch (e) {
        lastErrors.push(`answer: ${e.message}`);
      }
    }
    if (!parsed) parsed = { answer: parseAnswerRules(String(body.text || ""), q), explanation_ru: "разобрано по ключевым словам" };
    (st.answers[body.incident] ||= {})[q.id] = parsed.answer;
    st.answerLog.push({ incident: body.incident, qid: q.id, text: body.text, parsed: parsed.answer, source });
    const after = compute(st, ref).incidents[body.incident]?.dx?.posterior;
    event(`Ответ на «${q.ru}» → ${parsed.answer}`);
    return view({ answer_result: { incident: body.incident, qid: q.id, answer: parsed.answer, explanation: parsed.explanation_ru, source, before, after } });
  },
  "POST /api/answer/clear": async (body) => {
    if (st.answers[body.incident]) delete st.answers[body.incident][body.qid];
    return view();
  },
  "POST /api/confirm": async (body) => {
    const id = `N${++st.seq}`;
    if (body.type === "ctp") st.notices.push({ id, type: "ctp", ctp: body.ctp, label: `Авария ${body.ctp}` });
    else {
      const bb = buildingOf(body.building);
      if (!bb) throw new Error("нет дома");
      st.notices.push({ id, type: "building", building: body.building, label: `${bb.label_ru}: ${String(body.label || "подтверждено").slice(0, 60)}` });
    }
    const absorbed = compute(st, ref).messages.filter((m) => m.absorbed_by === id).length;
    event(`Подтверждено: ${st.notices[st.notices.length - 1].label}. Поглощено сообщений: ${absorbed}`);
    return view({ confirmed: { id, absorbed } });
  },
  // результат звонка председателю ОСИ «молчащего» дома: cold / warm / no_answer / clear
  "POST /api/callback": async (body) => {
    const b = B[body.building];
    if (!b) throw new Error("нет дома");
    const r = body.result;
    if (!["cold", "warm", "no_answer", "clear"].includes(r)) throw new Error("неизвестный результат звонка");
    if (r === "clear") delete st.callbacks[b.id];
    else st.callbacks[b.id] = r;
    if (r === "cold") {
      const id = `K${String(st.liveSeq++).padStart(3, "0")}`;
      const ext = { lang: "ru", category: "heating", street: STREET[b.street].ru, street_raw: null, house: b.house, apartment: null, floor: null, entrance: null, symptoms: ["cold_radiators"], onset: null, summary_ru: "холодно во всём доме (обзвон)", missing: [], whole_building: true, vulnerable: false, indoor_temp: null };
      st.messages.push({ id, ts: addMinutes(lastTs(), 1), channel: "Обзвон ОСИ", phone: null, sender: "Диспетчер", text: `Звонок председателю ОСИ: во всём доме холодно (${b.label_ru})`, ext, ext_source: "dispatcher", forceBuilding: b.id });
    }
    const ru = { cold: "холодно во всём доме", warm: "тепло — дом на другой ветке", no_answer: "не дозвонились", clear: "отметка снята" };
    event(`Обзвон ${b.label_ru}: ${ru[r]}`);
    return view({ callback_result: { building: b.id, result: r } });
  },
  // «ремонт выполнен»: закрывает жалобы до этого момента; новые жалобы из той же зоны — «повторно после ремонта»
  "POST /api/resolve": async (body) => {
    const id = `R${++st.seq}`;
    let r;
    if (body.type === "ctp") {
      if (!ref.buildings.some((b) => b.ctp === body.ctp)) throw new Error("нет такой ЦТП");
      r = { id, type: "ctp", ctp: body.ctp, label: `ремонт ${body.ctp}` };
    } else {
      const b = buildingOf(body.building);
      if (!b) throw new Error("нет дома");
      r = { id, type: "building", building: b.id, label: `ремонт: ${b.label_ru}` };
    }
    r.ts = lastTs();
    st.resolutions.push(r);
    const inScope = (bid) => (r.type === "building" ? bid === r.building : B[bid]?.ctp === r.ctp);
    st.notices = st.notices.filter((n) => !(n.type === "building" ? inScope(n.building) : r.type === "ctp" && n.ctp === r.ctp));
    for (const k of Object.keys(st.answers)) if (inScope(k.split("~")[0])) delete st.answers[k];
    for (const k of Object.keys(st.llmChallenges)) if (inScope(k.split("~")[0])) delete st.llmChallenges[k];
    for (const k of Object.keys(st.callbacks)) if (inScope(k)) delete st.callbacks[k];
    const closed = compute(st, ref).messages.filter((m) => m.resolved_by === id).length;
    event(`Ремонт выполнен (${r.label}). Закрыто сообщений: ${closed}`);
    return view({ resolved: { id, closed } });
  },
  "GET /api/quality": async () => {
    const read = (f) => (fs.existsSync(path.join(DATA, f)) ? JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8")) : null);
    return { diagnosis: read("quality.json"), extraction: read("quality_extract.json") };
  },
  "POST /api/unconfirm": async (body) => {
    st.notices = st.notices.filter((n) => n.id !== body.id);
    return view();
  },
  "POST /api/challenge": async (body) => {
    const v = compute(st, ref);
    const inc = v.incidents[body.incident];
    if (!inc) throw new Error("нет инцидента");
    if (!llmStatus().enabled) return view({ challenge_result: { source: "rules", note: "ИИ недоступен — показан оппонент на правилах" } });
    if (!llmBudget()) return view({ challenge_result: { source: "rules", note: "лимит вызовов ИИ в минуту — показан оппонент на правилах" } });
    const items = inc.households
      .filter((k) => !st.kept.includes(k))
      .map((k) => {
        const h = v.households[k];
        return { key: k, apartment: h.apartment, position: h.pos ? `подъезд ${h.pos.entrance}, этаж ${h.pos.floor}, позиция ${h.pos.col + 1}` : "", texts: h.messages.map((id) => v.messages.find((m) => m.id === id).text) };
      });
    const summary = `${buildingOf(inc.building).label_ru}; диагноз: ${HYP_RU[inc.dx.best]} (${Math.round(inc.dx.confidence * 100)}%); ${inc.dx.action.text}`;
    try {
      const r = await challengeIncident(summary, items);
      if (r && r.found && r.household && v.households[r.household]) {
        // цитата должна быть дословно в сообщениях этой квартиры, иначе показываем исходный текст: модель не может «процитировать» то, чего не было
        const texts = items.find((x) => x.key === r.household)?.texts || [];
        const flat = (s) => String(s || "").toLowerCase().replace(/[«»"'“”]/g, "").replace(/\s+/g, " ").trim();
        const verified = !!r.quote && texts.some((tx) => flat(tx).includes(flat(r.quote)));
        st.llmChallenges[inc.id] = {
          household: r.household,
          apartment: v.households[r.household].apartment,
          quote: verified ? r.quote : texts[0],
          quote_verified: verified,
          reason: r.reason_ru + (verified ? "" : " (цитата ИИ не нашлась в тексте дословно — показано исходное сообщение)"),
          source: "llm",
        };
      } else {
        st.llmChallenges[inc.id] = { none: true, source: "llm", reason: "ИИ-оппонент не нашёл жалоб, которые не вписываются" };
      }
    } catch (e) {
      lastErrors.push(`challenge: ${e.message}`);
      return view({ challenge_result: { source: "rules", note: `ошибка ИИ: ${e.message}` } });
    }
    return view({ challenge_result: st.llmChallenges[inc.id] });
  },
  "POST /api/split": async (body) => {
    if (!st.splits.includes(body.household)) st.splits.push(body.household);
    logLabel("split", body.household);
    event(`Диспетчер отделил ${body.household}`);
    for (const k of Object.keys(st.llmChallenges)) if (st.llmChallenges[k].household === body.household) delete st.llmChallenges[k];
    return view();
  },
  "POST /api/keep": async (body) => {
    if (!st.kept.includes(body.household)) st.kept.push(body.household);
    logLabel("keep", body.household);
    for (const k of Object.keys(st.llmChallenges)) if (st.llmChallenges[k].household === body.household) delete st.llmChallenges[k];
    return view();
  },
  "POST /api/chat/import": async (body) => {
    const bId = body.building || CHAT_META.building;
    const b = B[bId];
    if (!b) throw new Error("выберите дом");
    const lines = parseWhatsApp(String(body.text || "")).slice(-MAX_CHAT_LINES);
    if (!lines.length) throw new Error("не удалось разобрать экспорт чата (ожидается формат «15.12.2026, 07:02 - Имя: текст»)");
    const def = { streetRu: STREET[b.street].ru, house: b.house };
    const texts = lines.map((l) => `Отправитель: ${l.who}. Сообщение: ${l.text}`);
    const ex = await extractMany(texts, def);
    let complaints = 0;
    lines.forEach((l, i) => {
      const id = `C${String(st.liveSeq++).padStart(3, "0")}`;
      const e = { ...ex[i].ext };
      // житель пишет про СОСЕДНИЙ дом: номер квартиры отправителя к тому дому не относится
      const other = matchBuilding(e, ref);
      if (other && other.id !== bId) e.apartment = null;
      if (e.category !== "chatter") complaints++;
      st.messages.push({ id, ts: l.ts, channel: "Чат ОСИ", phone: null, sender: l.who, text: l.text, ext: e, ext_source: ex[i].source, forceBuilding: bId });
    });
    event(`Импорт чата дома ${b.label_ru}: ${lines.length} сообщений, жалоб: ${complaints}`);
    return view({ chat_result: { building: bId, total: lines.length, complaints, chatter: lines.length - complaints, source: ex.some((x) => x.source === "llm") ? "llm" : "rules" } });
  },
};

function parseWhatsApp(text) {
  const out = [];
  const re = /^\[?(\d{1,2})[./](\d{1,2})[./](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::\d{2})?\]?\s*(?:-\s*)?([^:]{1,60}):\s*(.*)$/;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(re);
    if (m) {
      const [, d, mo, y, h, mi, who, msg] = m;
      const yy = y.length === 2 ? `20${y}` : y;
      out.push({ ts: `${yy}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}T${h.padStart(2, "0")}:${mi}:00+05:00`, who: who.trim(), text: msg.trim() });
    } else if (out.length) out[out.length - 1].text += " " + line;
  }
  return out.map((l) => ({ ...l, ts: new Date(l.ts).toISOString() }));
}

function logLabel(action, household) {
  fs.appendFileSync(path.join(DATA, "labels.jsonl"), JSON.stringify({ at: new Date().toISOString(), action, household }) + "\n");
}

// ---------- HTTP ----------
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json; charset=utf-8", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2" };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const key = `${req.method} ${url.pathname}`;
  if (routes[key]) {
    let body = {};
    if (req.method === "POST" && !canWrite(req)) {
      res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "только просмотр: для изменений откройте ссылку с токеном (её печатает сервер при запуске)" }));
      return;
    }
    if (req.method === "POST") {
      const chunks = [];
      let size = 0;
      for await (const c of req) {
        size += c.length;
        if (size > MAX_BODY) {
          res.writeHead(413, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ error: "слишком большой запрос" }));
          return;
        }
        chunks.push(c);
      }
      try {
        body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
      } catch {
        body = {};
      }
    }
    try {
      const out = await routes[key](body, req);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(out));
    } catch (e) {
      res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }
  const file = path.join(PUB, url.pathname === "/" ? "index.html" : path.normalize(url.pathname).replace(/^([/\\])+/, ""));
  if (!file.startsWith(PUB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    res.end("not found");
    return;
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, HOST, () => {
  const s = llmStatus();
  console.log(`ЖылуТап: http://localhost:${PORT}${HOST === "127.0.0.1" ? " (доступен только с этого компьютера)" : ` (слушает ${HOST})`}`);
  console.log(s.enabled ? `ИИ: ${s.model} (Claude API)` : `ИИ выключен: ${s.reason}. Работает офлайн-режим на правилах.`);
  if (HOST !== "127.0.0.1") console.log(`Управление с других устройств: http://<адрес>:${PORT}/?token=${TOKEN} (без токена — только просмотр)`);
  else console.log(`Через туннель (ngrok и т.п.) управление только по ссылке с токеном: /?token=${TOKEN}`);
  precompute().catch((e) => console.error("precompute:", e.message));
});
