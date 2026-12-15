// ЖылуТап — интерфейс диспетчера (vanilla JS)
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pct = (x) => `${Math.round((x || 0) * 100)}%`;
const time = (iso) => new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Atyrau" });

const HYP = ["APT", "RISER", "ITP", "CTP"];
const SYM_RU = { cold_radiators: "холодно", weak_heat: "слабо греет", no_hot_water: "нет ГВС", hot_water_ok: "ГВС есть", airlock: "воздух в батарее", leak: "течь", noise: "шум", top_floors_only: "верхние этажи" };
const STATUS_RU = { queued: "в очереди", absorbed: "поглощено", needs_address: "нужен адрес", urgent_other: "газ → 104", not_heating: "не отопление", ignored: "не жалоба", resolved: "закрыто ремонтом" };

let S = null; // последнее состояние с сервера
let selected = null; // id инцидента
let playing = null;
let fresh = new Set();
let lastAnswer = null; // анимация до/после
let busy = false;

async function api(path, body) {
  const res = await fetch(path, { method: body === undefined ? "GET" : "POST", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "ошибка");
  return data;
}
function toast(t, ms = 3200) {
  const el = $("#toast");
  el.textContent = t;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), ms);
}
const B = (id) => S.ref.buildings.find((b) => b.id === id);

// ---------------- рендер ----------------
function render() {
  renderTop();
  renderInbox();
  renderIncidents();
  renderCtps();
  renderCenter();
  renderEvents();
}

function renderTop() {
  const c = S.counts;
  const incN = Object.keys(S.incidents).length;
  $("#funnel").innerHTML = `
    <div class="fstep"><div class="n">${c.messages}</div><div class="l">сообщений</div></div><div class="farrow">→</div>
    <div class="fstep"><div class="n">${c.households}</div><div class="l">квартир</div></div><div class="farrow">→</div>
    <div class="fstep"><div class="n">${incN}</div><div class="l">инцидентов</div></div>
    <div class="fsep"></div>
    <div class="fstep queue"><div class="n">${c.queue}</div><div class="l">в очереди</div></div>
    <div class="fstep absorbed"><div class="n">${c.absorbed}</div><div class="l">поглощено</div></div>${c.resolved ? `<div class="fstep absorbed"><div class="n">${c.resolved}</div><div class="l">закрыто</div></div>` : ""}`;
  const pill = $("#aiPill");
  if (S.llm.enabled) {
    const p = S.llm.precompute;
    pill.className = "ai-pill";
    pill.textContent = `ИИ: Claude (${S.llm.model})${p.running ? ` · подготовка ${p.done}/${p.total}` : ""}`;
  } else {
    pill.className = "ai-pill off";
    pill.textContent = "Офлайн: правила (нет ключа ИИ)";
    pill.title = S.llm.reason || "";
  }
  $("#qBadge").textContent = c.queue;
  const done = S.stream.pos >= S.stream.total;
  $("#btnPlay").textContent = playing ? "⏸ Пауза" : done ? "Поток закончился" : "▶ Поток жалоб";
  $("#btnPlay").disabled = done && !playing;
  $("#btnStep").disabled = done;
  $("#btnAll").disabled = done;
}

function extTags(m) {
  const e = m.ext || {};
  const b = m.building ? B(m.building) : null;
  const t = [];
  const src = { llm: ["src-llm", "ИИ"], dispatcher: ["src-llm", "диспетчер"] }[m.ext_source] || ["src-rules", "правила"];
  t.push(`<span class="tag ${src[0]}">${src[1]}</span>`);
  if (e.vulnerable) t.push(`<span class="tag miss">уязвимые жители</span>`);
  if (typeof e.indoor_temp === "number") t.push(`<span class="tag cold">+${e.indoor_temp}°C дома</span>`);
  if (b) t.push(`<span class="tag addr">${esc(b.label_ru)}</span>`);
  else if (e.category === "heating") t.push(`<span class="tag miss">адрес не найден</span>`);
  if (e.apartment) t.push(`<span class="tag">кв. ${e.apartment}</span>`);
  for (const s of e.symptoms || []) t.push(`<span class="tag ${s === "no_hot_water" ? "hw" : s === "leak" ? "leak" : s === "hot_water_ok" ? "" : "cold"}">${esc(SYM_RU[s] || s)}</span>`);
  if (e.category === "leak" && !(e.symptoms || []).includes("leak")) t.push(`<span class="tag leak">течь</span>`);
  if (e.onset) t.push(`<span class="tag">⏱ ${esc(e.onset)}</span>`);
  if (e.lang) t.push(`<span class="tag">${e.lang === "kk" ? "каз" : e.lang === "mixed" ? "каз+рус" : "рус"}</span>`);
  return t.join("");
}

function renderInbox() {
  const hide = $("#hideAbsorbed").checked;
  const list = [...S.messages].reverse().filter((m) => !(hide && ["absorbed", "ignored", "resolved"].includes(m.status)));
  const hhOf = {};
  for (const h of Object.values(S.households)) for (const id of h.messages) hhOf[id] = h;
  const html = list
    .map((m) => {
      const cls = ["msg", fresh.has(m.id) ? "fresh" : "", m.status === "absorbed" ? "absorbed" : "", m.status === "urgent_other" ? "urgent" : "", m.status === "needs_address" ? "needs" : ""].join(" ");
      const lang = m.ext?.lang;
      const ask =
        m.status === "needs_address"
          ? `<div class="askbox"><div class="q"><b>${lang === "kk" || lang === "mixed" ? "Мекенжайыңызды нақтылаңызшы: көше, үй, пәтер нөмірі." : "Уточните, пожалуйста, адрес: улица, дом, квартира."}</b>Ответ жителя (вводит диспетчер или приходит в чат):</div>
             <div class="row"><input type="text" placeholder="напр. Исатая 22 кв 15" data-addr="${m.id}"><button class="btn small" data-addr-btn="${m.id}">OK</button></div></div>`
          : m.status === "queued" && m.ext?.category === "heating" && !m.ext?.whole_building && hhOf[m.id] && !hhOf[m.id].apartment
          ? `<div class="askbox apt"><div class="q"><b>${lang === "kk" || lang === "mixed" ? "Пәтер нөміріңізді жазыңызшы." : "Уточните, пожалуйста, номер квартиры."}</b> Без него не построить фасад.</div>
             <div class="row"><input type="text" placeholder="напр. кв 15" data-addr="${m.id}"><button class="btn small" data-addr-btn="${m.id}">OK</button></div></div>`
          : "";
      const absorbedNote = m.status === "absorbed" ? `<span class="tag status">в подтверждённой аварии ${esc(m.absorbed_by)}</span>` : m.status === "resolved" ? `<span class="tag status">закрыто: ${esc(m.resolved_by)}</span>` : "";
      const urgent = m.status === "urgent_other" ? `<div class="tags"><span class="tag miss">Запах газа: передать в 104 немедленно</span></div>` : "";
      const sender = m.sender ? `${esc(m.sender)} · ` : "";
      return `<div class="${cls}" data-msg="${m.id}">
        <div class="meta"><span>${m.id} · ${esc(m.channel || "")} · ${time(m.ts)}</span><span>${STATUS_RU[m.status] || ""}</span></div>
        <div class="text">${sender}${esc(m.text)}</div>
        <div class="tags">${extTags(m)}${absorbedNote}</div>${urgent}${ask}</div>`;
    })
    .join("");
  $("#inbox").innerHTML = html || `<p class="hint">Пока пусто. Нажмите «▶ Поток жалоб».</p>`;
}

function incSort(a, b) {
  return (b.priority?.score || 0) - (a.priority?.score || 0) || b.households.length - a.households.length;
}
function prioTags(i) {
  const p = i.priority || { reasons: [] };
  return p.reasons.map((r) => `<span class="ptag">${esc(r)}</span>`).join("");
}
function renderIncidents() {
  const incs = Object.values(S.incidents).sort(incSort);
  $("#incidents").innerHTML =
    incs
      .map((i) => {
        const b = B(i.building);
        const best = i.dx.best;
        return `<div class="inc ${selected === i.id ? "sel" : ""}" data-inc="${i.id}">
        <div class="a"><span>${esc(b.label_ru.replace("ул. ", ""))}${i.split_from ? " · отделено" : ""}</span><span class="lvl ${i.dx.kind === "heating" ? best : "APT"}">${i.dx.kind === "leak" ? "Течь" : i.dx.kind === "hot_water" ? "ГВС" : `${esc(S.hyp_ru[best])} ${pct(i.dx.confidence)}`}</span></div>
        <div class="b">${i.households.length} кв. · ${i.messages.length} сообщ. · ${b.ctp}${i.confirmed ? " · ✓ подтверждено" : ""}${i.dx.question ? " · есть вопрос" : ""}${i.challenge || i.challenge_llm ? " · ⚠ проверить склейку" : ""}</div>
        ${i.priority?.reasons.length ? `<div class="ptags">${prioTags(i)}</div>` : ""}
      </div>`;
      })
      .join("") || `<p class="hint">Инцидентов пока нет.</p>`;
}

function renderCtps() {
  const list = Object.values(S.ctps).filter((c) => c.complaining.length || c.confirmed).sort((a, b) => b.posterior - a.posterior);
  $("#ctps").innerHTML =
    list
      .map((c) => {
        const tiles = c.buildings
          .map((id) => {
            const b = B(id);
            const on = c.complaining.includes(id);
            const sil = c.silent.find((s) => s.building === id);
            const warm = c.warm.includes(id);
            const showSil = c.alert && !on && sil;
            const cb = S.callbacks?.[id];
            return `<div class="tile ${on ? "on" : warm ? "warm" : showSil ? "silent" : ""}" title="${esc(b.label_ru)} · активность жителей ${pct(b.propensity)}">${esc(b.label_ru.replace("ул. ", ""))}${warm ? `<span class="pp">тепло ✓</span>` : on && cb === "cold" ? `<span class="pp">по звонку</span>` : showSil ? `<span class="pp">${pct(sil.p_cold)}${cb === "no_answer" ? " · не ответили" : ""}</span>` : ""}</div>`;
          })
          .join("");
        const calls = c.alert
          ? `<div class="calllist"><b>Молчат, но, вероятно, тоже без тепла — обзвонить ОСИ:</b><ol>${c.silent
              .slice(0, 5)
              .map(
                (s) => `<li>${esc(B(s.building).label_ru)} — ${pct(s.p_cold)}${s.propensity < 0.4 ? " (жители редко жалуются)" : ""}${s.callback === "no_answer" ? " · <b>не дозвонились</b>" : ""}<br><span class="w" style="color:var(--ink-3)">${esc(B(s.building).osi_contact)}</span>
                <div class="cb-row">Итог звонка: <button class="mini-btn" data-cb="${s.building}" data-res="cold">холодно</button><button class="mini-btn" data-cb="${s.building}" data-res="warm">тепло</button><button class="mini-btn" data-cb="${s.building}" data-res="no_answer">не ответили</button></div></li>`
              )
              .join("")}</ol><div class="w" style="color:var(--ink-3);font-size:11.5px">«Холодно» добавит дом в аварию, «тепло» — понизит вероятность аварии на ЦТП.</div></div>`
          : "";
        const btn = c.confirmed
          ? `<span class="confirmed-pill">✓ авария подтверждена</span> <button class="btn small" data-resolve-ctp="${c.id}">Ремонт выполнен</button>`
          : c.alert
          ? `<button class="btn small danger" data-confirm-ctp="${c.id}">Подтвердить аварию ${c.id}</button>`
          : "";
        return `<div class="ctp ${c.alert || c.confirmed ? "alert" : ""}">
          <div class="h"><span>${c.id}</span>${btn}</div>
          <div class="p">Дом целиком холодный: ${c.complaining.length} из ${c.buildings.length}. Вероятность аварии на ЦТП: <b>${pct(c.posterior)}</b>${c.alert ? "" : " — пока похоже на отдельные проблемы домов"}</div>
          <div class="tiles">${tiles}</div>${calls}</div>`;
      })
      .join("") || `<p class="hint">Когда сразу в нескольких домах одной ЦТП станет холодно целиком, здесь появится тревога.</p>`;
}

function renderEvents() {
  $("#events").innerHTML = [...S.events].reverse().map((e) => `<div>${time(e.ts)} · ${esc(e.text)}</div>`).join("") || `<div class="hint">—</div>`;
}

// ---------- фасад ----------
function facadeSVG(inc) {
  const b = B(inc.building);
  const hs = Object.values(S.households).filter((h) => h.building === inc.building);
  const cellW = 22, cellH = 18, gapX = 4, gapY = 5, entrGap = 18, padL = 26, padT = 22, padB = 26;
  const entrW = b.apts_per_floor * (cellW + gapX) - gapX;
  const W = padL + b.entrances * entrW + (b.entrances - 1) * entrGap + 10;
  const H = padT + b.floors * (cellH + gapY) - gapY + padB;
  const byApt = {};
  for (const h of hs) if (h.apartment && h.pos) byApt[h.apartment] = h;
  let out = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${Math.round(W * 1.6)}px;max-height:420px" role="img" aria-label="Фасад дома ${esc(b.label_ru)}">`;
  out += `<rect x="${padL - 8}" y="${padT - 12}" width="${W - padL}" height="${H - padT - padB + 22}" rx="6" fill="#f8f6f3" stroke="#e2ddd6"/>`;
  const stack = inc.dx.stack;
  for (let e = 1; e <= b.entrances; e++) {
    const x0 = padL + (e - 1) * (entrW + entrGap);
    out += `<text x="${x0 + entrW / 2}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#8f8a83">подъезд ${e}</text>`;
    for (let f = 1; f <= b.floors; f++) {
      const y = padT + (b.floors - f) * (cellH + gapY);
      if (e === 1) out += `<text x="${padL - 12}" y="${y + 13}" text-anchor="end" font-size="9" fill="#adb5bd">${f}</text>`;
      for (let c = 0; c < b.apts_per_floor; c++) {
        const apt = (e - 1) * b.floors * b.apts_per_floor + (f - 1) * b.apts_per_floor + c + 1;
        const h = byApt[apt];
        let cls = "win";
        let title = `кв. ${apt}`;
        if (h) {
          if (h.split && !inc.split_from) cls += " split";
          else if (h.leak) cls += " leak";
          else if (h.cold) cls += " cold";
          else if (h.hw === "gone") cls += " hw";
          title += `: ${h.symptoms.map((s) => SYM_RU[s] || s).join(", ")} (${h.messages.length} сообщ.)`;
          if (h.messages.some((id) => fresh.has(id))) cls += " pulse";
        }
        const x = x0 + c * (cellW + gapX);
        out += `<rect class="${cls}" x="${x}" y="${y}" width="${cellW}" height="${cellH}" rx="3"><title>${esc(title)}</title></rect>`;
        if (h && !h.split) out += `<text x="${x + cellW / 2}" y="${y + 12.5}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff" pointer-events="none">${apt}</text>`;
      }
    }
    if (stack && stack.entrance === e) {
      const x = x0 + stack.col * (cellW + gapX) - 3;
      out += `<rect x="${x}" y="${padT - 6}" width="${cellW + 6}" height="${b.floors * (cellH + gapY) + 4}" rx="5" fill="none" stroke="#e8590c" stroke-width="2.2" stroke-dasharray="5 3"/>`;
      out += `<text x="${x + (cellW + 6) / 2}" y="${padT - 9}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#e8590c">стояк</text>`;
    }
  }
  out += `</svg>`;
  return out;
}

function barsHTML(post, before) {
  const best = HYP.reduce((a, h) => (post[h] > post[a] ? h : a), HYP[0]);
  return `<div class="bars">${HYP.map(
    (h) => `<div class="bar ${h === best ? "best" : ""}"><span>${esc(S.hyp_ru[h])}</span>
      <div class="track"><div class="fill" style="width:${(before ? before[h] : post[h]) * 100}%" data-to="${post[h] * 100}"></div>${before ? `<div class="ghost" style="left:${before[h] * 100}%"></div>` : ""}</div>
      <span class="pct">${pct(post[h])}</span></div>`
  ).join("")}</div>`;
}

function renderCenter() {
  const el = $("#center");
  const inc = selected && S.incidents[selected];
  if (!inc) {
    if (Object.keys(S.incidents).length) {
      selected = Object.values(S.incidents).sort(incSort)[0].id;
      return renderCenter();
    }
    return;
  }
  const b = B(inc.building);
  const dx = inc.dx;
  const ans = lastAnswer && lastAnswer.incident === inc.id ? lastAnswer : null;
  const ctp = S.ctps[b.ctp];
  const ctpConfirmed = S.notices.some((n) => n.type === "ctp" && n.ctp === b.ctp);
  const confirmBtn = inc.confirmed
    ? `<span class="confirmed-pill">✓ подтверждено — новые жалобы этого ${ctpConfirmed ? "ЦТП" : "дома"} будут поглощаться</span> <button class="btn small" ${ctpConfirmed ? `data-resolve-ctp="${b.ctp}"` : `data-resolve-b="${inc.building}"`}>Ремонт выполнен</button>`
    : dx.best === "CTP" && ctp.alert
    ? `<button class="btn ok" data-confirm-ctp="${b.ctp}">✓ Подтвердить: авария ${b.ctp}</button>`
    : `<button class="btn ok" data-confirm-b="${inc.building}" data-label="${esc(S.hyp_ru[dx.best])}">✓ Подтвердить инцидент</button>`;

  // вопрос
  let qHTML;
  if (dx.question) {
    const q = dx.question;
    const lang = Object.values(S.households).find((h) => h.key === inc.households[0])?.lang;
    qHTML = `<div class="question">
      <div class="k" style="font-size:11px;color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em">Уточняющий вопрос жителю · выбран вероятностной моделью по максимуму информации</div>
      <div class="${lang === "kk" || lang === "mixed" ? "qkz" : "qru"}" style="${lang === "kk" || lang === "mixed" ? "font-size:18px;font-weight:800;color:var(--ink)" : ""}">${esc(lang === "kk" || lang === "mixed" ? q.kz : q.ru)}</div>
      <div class="${lang === "kk" || lang === "mixed" ? "qru" : "qkz"}" style="font-size:14px;font-weight:500;color:var(--ink-2)">${esc(lang === "kk" || lang === "mixed" ? q.ru : q.kz)}</div>
      <div class="why">Ответ уберёт ${Math.round(q.gain * 100) / 100} бит неопределённости — больше, чем любой другой вопрос из ${1 + (dx.question_alternatives?.length || 0)} доступных.</div>
      <div class="prev"><div>Если <b>«да»</b> → ${esc(S.hyp_ru[topH(q.if_yes)])} ${pct(q.if_yes[topH(q.if_yes)])}</div><div>Если <b>«нет»</b> → ${esc(S.hyp_ru[topH(q.if_no)])} ${pct(q.if_no[topH(q.if_no)])}</div></div>
      <div class="row"><input type="text" id="answerText" placeholder="Ответ жителя своими словами, напр.: ыстық су бар"><button class="btn primary" data-answer="${q.id}">Применить</button></div>
      <div class="row" style="margin-top:6px"><button class="btn small" data-quick="${q.id}" data-val="да">да</button><button class="btn small" data-quick="${q.id}" data-val="нет">нет</button></div>
    </div>`;
  } else {
    qHTML = dx.kind !== "heating" ? `<div class="no-question">Отделённая жалоба другого типа — передать профильной службе.</div>` : `<div class="no-question">Уточнять не нужно: уверенность ${pct(dx.confidence)}${dx.confidence >= 0.85 ? " — вопрос не добавит информации" : ""}.</div>`;
  }
  const answeredHTML = ans
    ? `<div class="answered">Ответ «${esc(ans.text)}» понят как <b>${ans.answer === "yes" ? "да" : ans.answer === "no" ? "нет" : "непонятно"}</b> (${ans.source === "llm" ? "ИИ" : "правила"}${ans.explanation ? ": " + esc(ans.explanation) : ""}). Пунктир — вероятности до ответа.</div>`
    : "";

  // оппонент
  const ch = inc.challenge_llm && !inc.challenge_llm.none ? inc.challenge_llm : inc.challenge;
  const chNone = inc.challenge_llm && inc.challenge_llm.none;
  const chHTML = ch
    ? `<div class="challenge"><div class="h">⚠ Оппонент (${ch.source === "llm" ? "ИИ" : "правила"}): эта жалоба, похоже, про другую проблему</div>
        <blockquote>кв. ${ch.apartment ?? "?"}: «${esc(ch.quote)}»</blockquote>
        <div class="r">${esc(ch.reason)}</div>
        <div class="row"><button class="btn danger small" data-split="${ch.household}">Разделить</button><button class="btn small" data-keep="${ch.household}">Оставить в инциденте</button>
        ${S.llm.enabled && ch.source !== "llm" ? `<button class="btn small" data-challenge="${inc.id}">Спросить ИИ-оппонента</button>` : ""}</div></div>`
    : `<div class="no-question">${chNone ? esc(inc.challenge_llm.reason) : "Оппонент не нашёл жалоб, которые не вписываются в инцидент."} ${S.llm.enabled && !inc.split_from ? `<button class="mini-btn" data-challenge="${inc.id}">Спросить ИИ-оппонента</button>` : ""}</div>`;

  const hsList = inc.households
    .map((k) => S.households[k])
    .sort((a, b) => (a.apartment || 9999) - (b.apartment || 9999))
    .map((h) => {
      const links = h.links.length ? ` · склеено ещё ${h.links.length}: ${h.links.map((l) => `${l.why.map((w) => `${w.field} +${w.w}`).join(", ")} = ${l.total}`).join("; ")}` : "";
      return `<div class="hh"><b>${h.apartment ? `кв. ${h.apartment}` : "кв. не указана"}</b>${h.pos ? ` <span class="w">(подъезд ${h.pos.entrance}, этаж ${h.pos.floor})</span>` : ""} · ${h.messages.length} сообщ. · ${esc(h.symptoms.map((s) => SYM_RU[s] || s).join(", "))}${h.whole_building ? " · <b>весь дом (обзвон)</b>" : ""}<span class="w">${esc(links)}</span></div>`;
    })
    .join("");

  el.innerHTML = `
  <div class="card">
    <div class="inc-head">
      <div><h2>${esc(b.label_ru)}${inc.split_from ? " · отделённая жалоба" : ""}</h2>
      ${inc.reopened ? `<div class="reopened">↺ Снова холодно после «${esc(inc.reopened.label)}» (${time(inc.reopened.at)}) — повторная жалоба, приоритет повышен</div>` : ""}
      ${inc.priority?.reasons.length ? `<div class="ptags">${prioTags(inc)}</div>` : ""}
      <div class="sub">${esc(b.label_kz)} · ${b.entrances} подъезда × ${b.floors} этажей · ${b.ctp} · ${inc.households.length} квартир · ${inc.messages.length} сообщений · с ${time(inc.first_ts)}</div></div>
      <div>${confirmBtn}</div>
    </div>
    <div class="verdict">
      <div class="vbox"><div class="k">Где авария</div><div class="v">${dx.kind === "leak" ? "Течь, не отопление" : dx.kind === "hot_water" ? "Нет горячей воды (ГВС)" : `${esc(S.hyp_ru[dx.best])} · ${pct(dx.confidence)}`}</div>
        <span class="who">${esc(dx.action.who)}</span><div class="act">${esc(dx.action.text)}</div></div>
      <div class="vbox"><div class="k">Вероятности уровней аварии</div>${dx.kind === "heating" ? barsHTML(dx.posterior, ans ? ans.before : null) : `<div class="act">Жалоб на холод нет — уровень аварии отопления не оценивается.</div>`}</div>
    </div>
  </div>
  <div class="card"><div class="k" style="font-size:11px;color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em;margin-bottom:8px">Фасад-рентген: где холодно</div>
    <div class="facade-wrap">${facadeSVG(inc)}</div>
    <div class="facade-legend"><span><i class="sw" style="background:var(--cold)"></i>холодно</span><span><i class="sw" style="background:var(--hw)"></i>только нет горячей воды</span><span><i class="sw" style="background:var(--leak)"></i>течь</span><span><i class="sw" style="background:#ced4da"></i>отделено</span><span><i class="sw" style="background:var(--window)"></i>жалоб нет</span></div>
    <div style="font-size:12.5px;color:var(--ink-2);margin-top:8px">${patternText(dx, b)}</div>
  </div>
  <div class="grid2">
    <div class="card">${qHTML}${answeredHTML}</div>
    <div class="card">${chHTML}</div>
  </div>
  <div class="grid2">
    <div class="card"><div class="k" style="font-size:11px;color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em">Почему такой вывод</div>
      <ol class="evidence">${dx.evidence.map((e) => `<li>${esc(e.label)} → ${esc(S.hyp_ru[topH(e.after)])} ${pct(e.after[topH(e.after)])}</li>`).join("")}</ol></div>
    <div class="card"><div class="k" style="font-size:11px;color:var(--ink-3);text-transform:uppercase;letter-spacing:.06em">Склейка: квартиры в инциденте</div>${hsList}</div>
  </div>`;

  // анимация столбиков после ответа
  if (ans) {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        el.querySelectorAll(".fill[data-to]").forEach((f) => (f.style.width = `${f.dataset.to}%`));
      })
    );
  }
}
function topH(p) {
  return HYP.reduce((a, h) => (p[h] > p[a] ? h : a), HYP[0]);
}
function patternText(dx, b) {
  if (dx.pattern === "stack") return `Холодные квартиры стоят друг над другом — это один стояк: подъезд ${dx.stack.entrance}, ${dx.stack.col + 1}-я квартира на площадке. Остальные квартиры стояка: ${dx.stack.apartments.join(", ")}.`;
  if (dx.pattern === "spread") return `Холодно в разных стояках${dx.top_only ? ", в основном на верхних этажах" : ""} — проблема на уровне всего дома или выше.`;
  if (dx.pattern === "single") return "Пока холодно в одной квартире. Нужен уточняющий вопрос или жалобы соседей.";
  return "Номера квартир не указаны — фасад не построить, диагноз по другим признакам.";
}

// ---------------- действия ----------------
async function run(fn, label) {
  if (busy) return;
  busy = true;
  try {
    const prev = new Set((S?.messages || []).map((m) => m.id));
    const data = await fn();
    fresh = new Set(data.messages.filter((m) => !prev.has(m.id)).map((m) => m.id));
    S = data;
    render();
    return data;
  } catch (e) {
    toast(`Ошибка: ${e.message}`);
  } finally {
    busy = false;
  }
}

async function step(n = 1) {
  const d = await run(() => api("/api/stream/next", { n }));
  if (d && d.stream.pos >= d.stream.total) stopPlay();
}
function stopPlay() {
  clearInterval(playing);
  playing = null;
  if (S) renderTop();
}
$("#btnPlay").onclick = () => {
  if (playing) return stopPlay();
  playing = setInterval(() => step(1), 1100);
  renderTop();
};
$("#btnStep").onclick = () => step(1);
$("#btnAll").onclick = () => step(20).then(() => step(20)).then(() => step(20));
$("#btnReset").onclick = () => {
  stopPlay();
  selected = null;
  lastAnswer = null;
  run(() => api("/api/reset", {}));
};
$("#hideAbsorbed").onchange = () => renderInbox();

document.querySelectorAll(".tab").forEach((t) =>
  t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
    document.querySelectorAll(".tabpane").forEach((p) => p.classList.toggle("hidden", p.id !== `tab-${t.dataset.tab}`));
  })
);
document.querySelectorAll("[data-ex]").forEach((b) => (b.onclick = () => ($("#newText").value = b.dataset.ex)));

$("#btnIngest").onclick = async () => {
  const text = $("#newText").value.trim();
  if (!text) return;
  $("#btnIngest").innerHTML = `<span class="spinner"></span> ИИ разбирает…`;
  const d = await run(() => api("/api/ingest", { text, channel: "Живой ввод" }));
  $("#btnIngest").textContent = "Отправить в диспетчерскую";
  if (!d) return;
  const x = d.last_extraction;
  const m = d.messages.find((mm) => mm.id === x.id);
  const e = x.ext;
  $("#extraction").innerHTML = `<div class="extract-card"><div class="h">${x.source === "llm" ? "Разбор ИИ (Claude)" : "Разбор по правилам (ИИ недоступен)"} · ${x.id}</div><table>
    <tr><td>Язык</td><td>${esc(e.lang)}</td></tr>
    <tr><td>Категория</td><td>${esc(e.category)}</td></tr>
    <tr><td>Улица (как написано)</td><td>${esc(e.street_raw || "—")}</td></tr>
    <tr><td>Улица (справочник)</td><td>${esc(e.street || "—")}</td></tr>
    <tr><td>Дом / квартира</td><td>${esc(e.house || "—")} / ${esc(e.apartment ?? "—")}</td></tr>
    <tr><td>Этаж / подъезд</td><td>${esc(e.floor ?? "—")} / ${esc(e.entrance ?? "—")}</td></tr>
    <tr><td>Симптомы</td><td>${esc((e.symptoms || []).map((s) => SYM_RU[s] || s).join(", ") || "—")}</td></tr>
    <tr><td>Когда началось</td><td>${esc(e.onset || "—")}</td></tr>
    <tr><td>Не хватает</td><td>${esc((e.missing || []).join(", ") || "—")}</td></tr>
    <tr><td>Найден дом</td><td>${m.building ? esc(B(m.building).label_ru) : "нет — житель получит вопрос об адресе"}</td></tr></table></div>`;
  if (m.building && d.incidents[m.building]) {
    selected = m.building;
    lastAnswer = null;
    renderCenter();
    renderIncidents();
  }
};

$("#btnChat").onclick = async () => {
  $("#btnChat").innerHTML = `<span class="spinner"></span> ИИ читает чат…`;
  const d = await run(() => api("/api/chat/import", { text: $("#chatText").value, building: $("#chatBuilding").value }));
  $("#btnChat").textContent = "Импортировать чат";
  if (!d) return;
  const r = d.chat_result;
  $("#chatResult").innerHTML = `<div class="extract-card"><div class="h">${r.source === "llm" ? "Разбор ИИ (Claude)" : "Разбор по правилам"}</div>
    Сообщений в чате: <b>${r.total}</b> · жалоб на тепло: <b>${r.complaints}</b> · болтовня/прочее: ${r.chatter}.<br>Жалобы добавлены в инцидент дома ${esc(B(r.building).label_ru)}; ЦТП пересчитана.</div>`;
  if (d.incidents[r.building]) {
    selected = r.building;
    renderCenter();
    renderIncidents();
  }
};

document.addEventListener("click", async (ev) => {
  const t = ev.target.closest("[data-inc],[data-confirm-ctp],[data-confirm-b],[data-answer],[data-quick],[data-split],[data-keep],[data-challenge],[data-addr-btn],[data-cb],[data-resolve-ctp],[data-resolve-b]");
  if (!t) return;
  if (t.dataset.inc) {
    selected = t.dataset.inc;
    lastAnswer = null;
    renderCenter();
    renderIncidents();
  } else if (t.dataset.confirmCtp) {
    const d = await run(() => api("/api/confirm", { type: "ctp", ctp: t.dataset.confirmCtp }));
    if (d) toast(`Авария ${t.dataset.confirmCtp} подтверждена. Из очереди убрано сообщений: ${d.confirmed.absorbed}. Новые жалобы этой зоны будут поглощаться автоматически.`, 5000);
  } else if (t.dataset.cb) {
    const d = await run(() => api("/api/callback", { building: t.dataset.cb, result: t.dataset.res }));
    if (d) {
      const ctp = B(t.dataset.cb).ctp;
      toast(`${B(t.dataset.cb).label_ru}: ${{ cold: "холодно — дом добавлен в аварию", warm: "тепло — вероятность аварии на ЦТП пересчитана", no_answer: "не дозвонились — дом остаётся в списке" }[t.dataset.res]}. ${ctp}: ${pct(d.ctps[ctp].posterior)}`, 4500);
    }
  } else if (t.dataset.resolveCtp || t.dataset.resolveB) {
    const body = t.dataset.resolveCtp ? { type: "ctp", ctp: t.dataset.resolveCtp } : { type: "building", building: t.dataset.resolveB };
    const d = await run(() => api("/api/resolve", body));
    if (d) toast(`Ремонт отмечен. Закрыто сообщений: ${d.resolved.closed}. Если жители снова напишут — жалоба придёт как «повторно после ремонта».`, 5000);
  } else if (t.dataset.confirmB) {
    const d = await run(() => api("/api/confirm", { type: "building", building: t.dataset.confirmB, label: t.dataset.label }));
    if (d) toast(`Подтверждено. Из очереди убрано сообщений: ${d.confirmed.absorbed}.`);
  } else if (t.dataset.answer || t.dataset.quick) {
    const qid = t.dataset.answer || t.dataset.quick;
    const text = t.dataset.quick ? t.dataset.val : $("#answerText").value.trim();
    if (!text) return toast("Введите ответ жителя");
    const inc = selected;
    t.innerHTML = `<span class="spinner"></span>`;
    const d = await run(() => api("/api/incident/answer", { incident: inc, qid, text }));
    if (d) {
      lastAnswer = { ...d.answer_result, text };
      renderCenter();
    }
  } else if (t.dataset.split) {
    await run(() => api("/api/split", { household: t.dataset.split }));
    toast("Жалоба отделена в отдельный инцидент. Решение записано как разметка для дообучения.");
  } else if (t.dataset.keep) {
    await run(() => api("/api/keep", { household: t.dataset.keep }));
  } else if (t.dataset.challenge) {
    t.innerHTML = `<span class="spinner" style="border-color:#e8590c;border-right-color:transparent"></span> ИИ проверяет…`;
    const d = await run(() => api("/api/challenge", { incident: t.dataset.challenge }));
    if (d && d.challenge_result?.note) toast(d.challenge_result.note);
  } else if (t.dataset.addrBtn) {
    const inp = document.querySelector(`[data-addr="${t.dataset.addrBtn}"]`);
    if (!inp.value.trim()) return;
    t.innerHTML = `<span class="spinner" style="border-color:#e8590c;border-right-color:transparent"></span>`;
    const d = await run(() => api("/api/message/answer", { id: t.dataset.addrBtn, text: inp.value.trim() }));
    if (d) {
      const m = d.messages.find((mm) => mm.id === t.dataset.addrBtn);
      toast(m.building ? `Распознано: ${B(m.building).label_ru}${m.ext?.apartment ? `, кв. ${m.ext.apartment}` : ""}` : "Адрес всё ещё не распознан");
    }
  }
});

// ---------------- окно «Качество» ----------------
const LV = { APT: "квартира", RISER: "стояк", ITP: "ИТП дома", CTP: "ЦТП" };
function fr(a) {
  return a ? `${a[0]}/${a[1]} <span class="w">(${pct(a[0] / a[1])})</span>` : "—";
}
async function showQuality() {
  const q = await api("/api/quality");
  const ex = q.extraction || {};
  const row = (key, name) => {
    const r = ex[key];
    return r ? `<tr><td>${name}</td><td>${r.n}</td><td>${fr(r.building)}</td><td>${fr(r.apartment)}</td><td>${fr(r.category)}</td><td>${r.vulnerable ? fr(r.vulnerable) : "—"}</td></tr>` : "";
  };
  const exHTML = `<h3>1. Извлечение адреса и сути из текста</h3>
    <table class="qt"><tr><th>Набор</th><th>сообщ.</th><th>дом</th><th>квартира</th><th>категория</th><th>уязвимые</th></tr>
    ${row("rules:generated", "Сгенерированный (правила)")}${row("rules:holdout", "Ручной dev (правила)")}${row("rules:holdout2", "<b>Ручной тест (правила)</b>")}
    ${row("llm:generated", "Сгенерированный (ИИ)")}${row("llm:holdout", "Ручной dev (ИИ)")}${row("llm:holdout2", "<b>Ручной тест (ИИ)</b>")}</table>
    <p class="note">Правила писались под шаблоны генератора, поэтому 100% на сгенерированном наборе ничего не доказывают. По ошибкам dev-набора правила улучшались. <b>Ручной тест</b> написан до улучшений и для настройки не использовался. ${ex["llm:holdout2"] ? "" : "Строк ИИ нет: прогон с ключом — <code>npm run eval -- --llm --holdout2</code>."}</p>`;
  const d = q.diagnosis;
  let dxHTML = `<h3>2. Где авария — симулятор</h3><p class="note">Нет результатов: <code>npm run quality</code>.</p>`;
  if (d) {
    const m = d.mid;
    const lv = (r) => ["APT", "RISER", "ITP", "CTP"].map((h) => `<tr><td>${LV[h]}</td><td>${pct(r.levels[h].all)}</td><td><b>${pct(r.levels[h].q2)}</b></td><td>${pct(r.levels[h].base)}</td></tr>`).join("");
    dxHTML = `<h3>2. Где авария — симулятор, ${d.n_per_level * 4} случаев</h3>
      <table class="qt"><tr><th>Уровень</th><th>ЖылуТап, все жалобы</th><th>+ до 2 вопросов</th><th>Правило «по дому»</th></tr>${lv(m)}
      <tr class="sum"><td>Среднее</td><td>${pct(m.overall.all)}</td><td><b>${pct(m.overall.q2)}</b></td><td>${pct(m.overall.base)}</td></tr></table>
      <div class="qgrid">
        <div><div class="big">${pct(m.false_ctp_alarm.ours)}</div>ложных тревог ЦТП у ЖылуТап<br><span class="w">у правила ${pct(m.false_ctp_alarm.baseline)}</span></div>
        <div><div class="big">${pct(m.crew.ours)}</div>выезд нужной службы (ОСИ или теплосеть)<br><span class="w">у правила ${pct(m.crew.baseline)}</span></div>
        <div><div class="big">${pct(d.sensitivity.mean)}</div>точность, если каждое экспертное число ошибочно до 2 раз<br><span class="w">худший из ${d.sensitivity.runs} наборов: ${pct(d.sensitivity.min)}</span></div>
        <div><div class="big">${pct(d.low.overall.q2)}</div>при низкой активности жителей<br><span class="w">правило: ${pct(d.low.overall.base)}</span></div>
      </div>
      <p class="note">Активность жителей: ${esc(d.activity.mid)}. «Правило по дому» — как сортируют жалобы без фасада: ≥3 квартиры в доме → тепловой узел, жалобы в соседнем доме той же ЦТП → ЦТП.
      <b>Где ЖылуТап сильнее:</b> стояк (${pct(m.levels.RISER.q2)} против ${pct(m.levels.RISER.base)} — правило его не различает), тепловой узел (${pct(m.levels.ITP.q2)} против ${pct(m.levels.ITP.base)}), ложные тревоги ЦТП (${pct(m.false_ctp_alarm.ours)} против ${pct(m.false_ctp_alarm.baseline)}).
      <b>Где слабее:</b> одиночная квартира после вопросов (${pct(m.levels.APT.q2)} против ${pct(m.levels.APT.base)}): в симуляции 10% жителей нарочно отвечают неверно, и вопрос иногда сбивает верный вывод. Стояк по одной-двум жалобам без вопросов не виден (${pct(m.levels.RISER.all)}) — его выдаёт вопрос про соседей сверху и снизу.
      В среднем ${String(Math.round(m.avg_questions * 10) / 10).replace(".", ",")} вопроса на случай.</p>
      <p class="note"><b>Ограничение:</b> симулятор — тоже наша модель мира (какие квартиры остывают, кто пишет), и по нему же отлаживалась модель. Он проверяет логику и устойчивость, а не точность на реальных данных Атырау. Это первое, что нужно измерить на пилоте.</p>`;
  }
  $("#modalBody").innerHTML = exHTML + dxHTML;
  $("#modal").classList.remove("hidden");
}
$("#btnQuality").onclick = () => showQuality().catch((e) => toast(`Ошибка: ${e.message}`));
$("#modalClose").onclick = () => $("#modal").classList.add("hidden");
$("#modal").onclick = (e) => {
  if (e.target.id === "modal") $("#modal").classList.add("hidden");
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") $("#modal").classList.add("hidden");
});

// ---------------- старт ----------------
(async () => {
  S = await api("/api/state");
  $("#chatBuilding").innerHTML = S.ref.buildings.map((b) => `<option value="${b.id}" ${b.id === S.chat_sample.building ? "selected" : ""}>${esc(b.label_ru)} (${b.ctp})</option>`).join("");
  $("#chatText").value = S.chat_sample.text;
  render();
  // пока идёт фоновая подготовка ИИ — обновляем индикатор
  const poll = setInterval(async () => {
    if (!S.llm.enabled || !S.llm.precompute.running) return clearInterval(poll);
    const d = await api("/api/state");
    S.llm = d.llm;
    renderTop();
  }, 2000);
})();
