// Генератор синтетических данных для ЖылуТап.
// Все адреса, номера и сообщения вымышлены (разрешено правилами хакатона:
// «искусственные обращения жителей на русском и казахском, вымышленные адреса,
// повторяющиеся жалобы, сообщения с ошибками и неполной информацией»).
// Скрипт детерминированный (фиксированный seed), его можно перезапустить: npm run gen
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(here, "..", "data");

let seed = 20261215;
function rnd() {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const chance = (p) => rnd() < p;

// ---------- Справочник улиц (ру / каз / латиница) ----------
export const STREETS = [
  { id: "satpaev", ru: "Сатпаева", kz: "Сәтбаев", aliases: ["сатпаева", "сатпаев", "сәтбаев", "сатбаев", "сәтпаев", "satpayev", "satpaeva", "satpaev"] },
  { id: "abay", ru: "Абая", kz: "Абай", aliases: ["абая", "абай", "abay", "abaya"] },
  { id: "makhambet", ru: "Махамбета", kz: "Махамбет", aliases: ["махамбета", "махамбет", "mahambet", "makhambet"] },
  { id: "kurmangazy", ru: "Курмангазы", kz: "Құрманғазы", aliases: ["курмангазы", "құрманғазы", "курмангази", "курмангазы", "kurmangazy", "qurmangazy"] },
  { id: "azattyk", ru: "Азаттык", kz: "Азаттық", aliases: ["азаттык", "азаттық", "азатык", "azattyk", "azattyq"] },
  { id: "baitursynov", ru: "Байтурсынова", kz: "Байтұрсынұлы", aliases: ["байтурсынова", "байтұрсынұлы", "байтурсынулы", "байтурсынов", "baitursynov"] },
  { id: "zhambyl", ru: "Жамбыла", kz: "Жамбыл", aliases: ["жамбыла", "жамбыл", "zhambyl"] },
  { id: "isatay", ru: "Исатая", kz: "Исатай", aliases: ["исатая", "исатай", "isatay"] },
  // микрорайоны: адрес пишут как «мкр Нурсая, 12» или «Нұрсая ш/а, 12 үй», без улицы
  { id: "nursaya", kind: "mkr", ru: "Нурсая", kz: "Нұрсая", aliases: ["нурсая", "нұрсая", "нурсайа", "nursaya", "nursaia"] },
  { id: "avangard", kind: "mkr", ru: "Авангард", kz: "Авангард", aliases: ["авангард", "avangard"] },
];
const S = Object.fromEntries(STREETS.map((s) => [s.id, s]));

// ---------- 44 дома (40 на улицах, 4 в микрорайонах), 6 ЦТП ----------
// [улица, дом, подъездов, этажей, квартир на этаже, ЦТП, активность жителей (доля домов, которые жалуются при аварии)]
const B = [
  ["satpaev", "12", 4, 9, 4, "ЦТП-1", 0.75], ["satpaev", "14", 3, 5, 4, "ЦТП-1", 0.5], ["satpaev", "16", 4, 5, 4, "ЦТП-1", 0.4], ["satpaev", "18", 2, 9, 4, "ЦТП-1", 0.6],
  ["abay", "3", 3, 5, 3, "ЦТП-1", 0.35], ["abay", "5", 4, 5, 4, "ЦТП-1", 0.45], ["abay", "7", 3, 9, 4, "ЦТП-2", 0.7], ["abay", "9", 2, 5, 4, "ЦТП-2", 0.3],
  ["makhambet", "9", 4, 5, 4, "ЦТП-2", 0.5], ["makhambet", "11", 3, 9, 4, "ЦТП-2", 0.55], ["makhambet", "15", 6, 5, 4, "ЦТП-2", 0.4], ["makhambet", "21", 2, 5, 3, "ЦТП-2", 0.3],
  ["zhambyl", "2", 4, 5, 4, "ЦТП-2", 0.45], ["zhambyl", "4", 3, 5, 4, "ЦТП-2", 0.5], ["zhambyl", "6", 4, 9, 4, "ЦТП-4", 0.65], ["zhambyl", "8", 2, 5, 4, "ЦТП-4", 0.35],
  ["kurmangazy", "3", 4, 9, 4, "ЦТП-3", 0.7], ["kurmangazy", "5", 3, 5, 4, "ЦТП-3", 0.6], ["kurmangazy", "7", 4, 5, 4, "ЦТП-3", 0.3], ["kurmangazy", "9", 2, 5, 3, "ЦТП-3", 0.25],
  ["azattyk", "10", 4, 9, 4, "ЦТП-3", 0.65], ["azattyk", "12", 3, 5, 4, "ЦТП-3", 0.35], ["azattyk", "14", 4, 5, 4, "ЦТП-3", 0.3], ["azattyk", "16", 2, 5, 4, "ЦТП-3", 0.4],
  ["baitursynov", "1", 4, 5, 4, "ЦТП-4", 0.5], ["baitursynov", "3", 3, 9, 4, "ЦТП-4", 0.6], ["baitursynov", "5", 4, 5, 3, "ЦТП-4", 0.35], ["baitursynov", "7", 2, 5, 4, "ЦТП-4", 0.45],
  ["isatay", "20", 4, 5, 4, "ЦТП-4", 0.4], ["isatay", "22", 3, 9, 4, "ЦТП-4", 0.55], ["isatay", "24", 4, 5, 4, "ЦТП-5", 0.5], ["isatay", "26", 2, 5, 4, "ЦТП-5", 0.3],
  ["satpaev", "20", 4, 5, 4, "ЦТП-5", 0.45], ["satpaev", "22", 3, 5, 4, "ЦТП-5", 0.4], ["abay", "11", 4, 9, 4, "ЦТП-5", 0.6], ["abay", "13", 2, 5, 3, "ЦТП-5", 0.3],
  ["makhambet", "23", 4, 5, 4, "ЦТП-5", 0.5], ["zhambyl", "10", 3, 5, 4, "ЦТП-5", 0.35], ["kurmangazy", "11", 4, 5, 4, "ЦТП-4", 0.45], ["azattyk", "18", 2, 9, 4, "ЦТП-1", 0.5],
  // дома в микрорайонах (добавлены в конец, чтобы не менять демо-поток)
  ["nursaya", "12", 4, 9, 4, "ЦТП-6", 0.5], ["nursaya", "14", 3, 5, 4, "ЦТП-6", 0.4], ["avangard", "3", 4, 5, 4, "ЦТП-6", 0.45], ["avangard", "5", 2, 9, 4, "ЦТП-6", 0.35],
];

export const buildings = B.map(([street, house, entrances, floors, apf, ctp, propensity], i) => ({
  id: `B${String(i + 1).padStart(2, "0")}`,
  street,
  house,
  label_ru: S[street].kind === "mkr" ? `мкр ${S[street].ru}, ${house}` : `ул. ${S[street].ru}, ${house}`,
  label_kz: S[street].kind === "mkr" ? `${S[street].kz} ш/а, ${house}` : `${S[street].kz} к-сі, ${house}`,
  entrances,
  floors,
  apts_per_floor: apf,
  apartments: entrances * floors * apf,
  ctp,
  propensity,
  osi_contact: `ОСИ «${S[street].ru} ${house}», председатель: +7 000 000 00 ${String(i + 1).padStart(2, "0")} (заглушка)`,
}));
const byAddr = (st, h) => buildings.find((b) => b.street === st && b.house === h);

// номер квартиры по подъезду / этажу / позиции на этаже (нумерация сквозная по подъездам)
function aptAt(b, entrance, floor, col) {
  return (entrance - 1) * b.floors * b.apts_per_floor + (floor - 1) * b.apts_per_floor + col + 1;
}

// ---------- Шаблоны текста ----------
const ONSET_RU = ["с ночи", "со вчерашнего вечера", "с утра", "уже второй день", "с 3 часов ночи", "с самого утра"];
const ONSET_KZ = ["түннен бері", "кеше кештен бері", "таңертеңнен бері", "екі күн болды", "түнгі сағат 3-тен бері"];

function addrRu(b) {
  const s = S[b.street];
  return pick([`ул. ${s.ru} ${b.house}`, `${s.ru}, ${b.house}`, `${s.ru} д${b.house}`, `${s.ru.toLowerCase()} ${b.house}`, `улица ${s.ru}, дом ${b.house}`]);
}
function addrKz(b) {
  const s = S[b.street];
  return pick([`${s.kz} көшесі ${b.house}`, `${s.kz} ${b.house}`, `${s.kz} к-сі, ${b.house} үй`, `${s.kz.toLowerCase()} ${b.house}`]);
}
function addrLat(b) {
  const s = S[b.street];
  return `${s.aliases.find((a) => /^[a-z]/.test(a))} ${b.house}`;
}

function typo(t) {
  if (!chance(0.45)) return t;
  let out = t;
  const ops = [
    (x) => x.replace(/\.$/, ""),
    (x) => x.toLowerCase(),
    (x) => x.replace("батареи", "батреи"),
    (x) => x.replace("холодные", "халодные"),
    (x) => x.replace("отопления", "отаплени"),
    (x) => x.replace("квартира", "кварира"),
    (x) => x.replace(/, /g, " "),
    (x) => x.replace("пожалуйста", "пжл"),
    (x) => x + "!!!",
  ];
  out = pick(ops)(out);
  if (chance(0.3)) out = pick(ops)(out);
  return out;
}

const COLD_RU = [
  (a, k, o) => `${a}, кв ${k}. Батареи холодные ${o}. Сделайте что-нибудь!`,
  (a, k, o) => `Здравствуйте! ${a} кв.${k} — отопления нет ${o}, дети мерзнут`,
  (a, k, o) => `${a} ${k}кв холодно батарея ледяная ${o}`,
  (a, k, o) => `почему опять нет тепла?? ${a}, квартира ${k}`,
  (a, k, o) => `Добрый день. По адресу ${a}, кв. ${k} еле тёплые батареи ${o}`,
  (a, k, o) => `${a}, квартира ${k}. В квартире +14, батареи холодные. Примите меры пожалуйста`,
];
const COLD_KZ = [
  (a, k, o) => `Сәлеметсіз бе! ${a}, ${k}-пәтер. ${o} батарея суық`,
  (a, k, o) => `${a} ${k} пәтер жылу жоқ, балалар тоңып жатыр`,
  (a, k, o) => `үйде суық, ${a}, пәтер ${k}. Не істейміз?`,
  (a, k, o) => `${a}, ${k} пәтер. Батарея мүлдем суық ${o}, көмектесіңіздер`,
];
const COLD_MIX = [
  (a, k, o) => `${a} ${k}кв, батарея салқын, отопления нет ${o}`,
  (a, k, o) => `${a} кв ${k} жылу жоқ!! холодно очень`,
];

const HW_GONE_RU = [" И горячей воды тоже нет.", " горячей воды нет", " и горячая вода пропала"];
const HW_GONE_KZ = [" Ыстық су да жоқ.", " ыстық су жоқ"];
const HW_OK_RU = [" Горячая вода при этом есть.", " горячая вода идёт нормально"];
const HW_OK_KZ = [" Ыстық су бар."];
const AIR_RU = [" Батарея журчит, сверху тёплая, снизу холодная.", " в батарее булькает, верх горячий низ холодный"];
const AIR_KZ = [" Батареяның жоғарғы жағы жылы, асты суық."];

let phoneSeq = 100;
const newPhone = () => `+7 000 555 ${String(phoneSeq++).padStart(4, "0")}`;

function coldMsg(b, apt, opts = {}) {
  const lang = opts.lang || pick(["ru", "ru", "ru", "kk", "kk", "mix"]);
  const noApt = opts.noApt;
  let a, k, o, tpl;
  if (lang === "kk") {
    a = addrKz(b); o = pick(ONSET_KZ); tpl = pick(COLD_KZ);
  } else if (lang === "mix") {
    a = chance(0.5) ? addrKz(b) : addrRu(b); o = pick([...ONSET_RU, ...ONSET_KZ]); tpl = pick(COLD_MIX);
  } else {
    a = chance(0.12) ? addrLat(b) : addrRu(b); o = pick(ONSET_RU); tpl = pick(COLD_RU);
  }
  k = String(apt);
  let text = tpl(a, k, o);
  if (noApt) text = text.replace(new RegExp(`(кв\\.?\\s?${k}|${k}\\s?кв|${k}-?\\s?пәтер|пәтер ${k}|квартира ${k}|, ${k} пәтер|${k} пәтер)`), "").replace(/\s+,/g, ",").replace(/\s{2,}/g, " ");
  if (opts.hw === "gone") text += lang === "kk" ? pick(HW_GONE_KZ) : pick(HW_GONE_RU);
  if (opts.hw === "ok") text += lang === "kk" ? pick(HW_OK_KZ) : pick(HW_OK_RU);
  if (opts.air) text += lang === "kk" ? pick(AIR_KZ) : pick(AIR_RU);
  if (opts.floor) text += lang === "kk" ? ` ${opts.floor}-қабат.` : ` ${opts.floor} этаж.`;
  return typo(text.trim());
}

// ---------- Сценарии ----------
const messages = [];
let t0 = Date.parse("2026-12-15T01:10:00+05:00");
function push(text, meta) {
  messages.push({ text, ...meta });
}
const CH = ["109", "109", "e-Otinish", "WhatsApp", "WhatsApp", "Telegram"];

// A. Стояк: Сатпаева 12, подъезд 2, позиция на этаже №3 (колонка 2) — воздушная пробка / стояк
{
  const b = byAddr("satpaev", "12");
  const floors = [2, 3, 4, 5, 6, 7, 8, 9];
  const used = floors.filter(() => chance(0.85));
  for (const f of used) {
    const apt = aptAt(b, 2, f, 2);
    const phone = newPhone();
    const reps = chance(0.35) ? 2 : 1;
    for (let r = 0; r < reps; r++) {
      push(coldMsg(b, apt, { hw: chance(0.3) ? "ok" : undefined, air: chance(0.25) }), {
        truth: { scenario: "A_riser", building: b.id, apartment: apt, category: "heating" }, phone, channel: pick(CH),
      });
    }
  }
  // злой житель шлёт одно и то же 3 раза (повторы от одной квартиры)
  const angryApt = aptAt(b, 2, 1, 2);
  const ph = newPhone();
  for (let r = 0; r < 3; r++) push(r === 0 ? `Сатпаева 12 кв ${angryApt} ОТОПЛЕНИЯ НЕТ!!! сколько можно` : r === 1 ? `я уже писал!!! ${angryApt} кв Сатпаева 12, холодно` : `ответьте кто-нибудь, Сатпаева 12, холод в квартире`, {
    truth: { scenario: "A_riser", building: b.id, apartment: r === 2 ? null : angryApt, category: "heating" }, phone: ph, channel: "WhatsApp",
  });
  // жалоба без квартиры
  push("Сәтбаев 12 үйде суық, батареялар жылымайды", { truth: { scenario: "A_riser", building: b.id, apartment: null, category: "heating" }, channel: "109" });
  // «чужая» проблема — течь (должен поймать оппонент)
  push(`Сатпаева 12, кв ${aptAt(b, 1, 3, 0)}. С потолка капает, батарея в спальне течёт, вода на полу!`, {
    truth: { scenario: "A_leak", building: b.id, apartment: aptAt(b, 1, 3, 0), category: "leak" }, phone: newPhone(), channel: "109",
  });
  // «чужая» проблема — только горячая вода, батареи тёплые
  push(`ул. Сатпаева 12 кв ${aptAt(b, 3, 6, 1)}, батареи тёплые, но горячей воды нет с утра`, {
    truth: { scenario: "A_hotwater_only", building: b.id, apartment: aptAt(b, 3, 6, 1), category: "heating" }, phone: newPhone(), channel: "e-Otinish",
  });
}

// B. ИТП дома: Абая 7 — холодно по всему дому, больше наверху, нет горячей воды
{
  const b = byAddr("abay", "7");
  const picks = [];
  for (let i = 0; i < 11; i++) {
    const e = 1 + Math.floor(rnd() * b.entrances);
    const f = chance(0.7) ? b.floors - Math.floor(rnd() * 3) : 1 + Math.floor(rnd() * b.floors);
    const c = Math.floor(rnd() * b.apts_per_floor);
    picks.push([e, f, c]);
  }
  for (const [e, f, c] of picks) {
    const apt = aptAt(b, e, f, c);
    push(coldMsg(b, apt, { hw: chance(0.55) ? "gone" : undefined, floor: chance(0.3) ? f : undefined }), {
      truth: { scenario: "B_itp", building: b.id, apartment: apt, category: "heating" }, phone: newPhone(), channel: pick(CH),
    });
  }
}

// C. ЦТП-3 — авария, жалуются только 3 дома из 8 (Курмангазы 3, Курмангазы 5, Азаттык 10)
{
  for (const [st, h, n] of [["kurmangazy", "3", 9], ["kurmangazy", "5", 6], ["azattyk", "10", 8]]) {
    const b = byAddr(st, h);
    for (let i = 0; i < n; i++) {
      const e = 1 + Math.floor(rnd() * b.entrances);
      const f = 1 + Math.floor(rnd() * b.floors);
      const c = Math.floor(rnd() * b.apts_per_floor);
      const apt = aptAt(b, e, f, c);
      const noApt = chance(0.12);
      push(coldMsg(b, apt, { hw: chance(0.6) ? "gone" : undefined, noApt }), {
        truth: { scenario: "C_ctp3", building: b.id, apartment: noApt ? null : apt, category: "heating" }, phone: newPhone(), channel: pick(CH),
      });
    }
  }
}

// D. Шум и другие случаи
{
  const b = byAddr("zhambyl", "4");
  push(`Жамбыла 4, кв 17. Батарея в одной комнате холодная: верх горячий, низ холодный, журчит. Остальные нормальные`, {
    truth: { scenario: "D_airlock_apt", building: b.id, apartment: 17, category: "heating" }, phone: newPhone(), channel: "109",
  });
  push("у нас нет отопления уже второй день помогите пожалуйста", { truth: { scenario: "D_noaddr", building: null, apartment: null, category: "heating" }, phone: newPhone(), channel: "WhatsApp" });
  push("үйде жылу жоқ, балалар тоңып жатыр, қашан қосасыздар?", { truth: { scenario: "D_noaddr", building: null, apartment: null, category: "heating" }, phone: newPhone(), channel: "Telegram" });
  push("холодно в квартире, батареи чуть тёплые. Когда починят?", { truth: { scenario: "D_noaddr", building: null, apartment: null, category: "heating" }, phone: newPhone(), channel: "109" });
  push("Махамбета 9, во 2 подъезде сильно пахнет газом!", { truth: { scenario: "D_gas", building: byAddr("makhambet", "9").id, apartment: null, category: "gas" }, phone: newPhone(), channel: "109" });
  push("Абая 3 лифт не работает третий день", { truth: { scenario: "D_other", building: byAddr("abay", "3").id, apartment: null, category: "other" }, phone: newPhone(), channel: "e-Otinish" });
  const bb = byAddr("baitursynov", "3");
  push(`Байтұрсынұлы 3, ${aptAt(bb, 2, 9, 1)}-пәтер, тоғызыншы қабат. Батарея салқын, ыстық су бар.`, {
    truth: { scenario: "D_single", building: bb.id, apartment: aptAt(bb, 2, 9, 1), category: "heating" }, phone: newPhone(), channel: "WhatsApp",
  });
}

// перемешиваем внутри временной шкалы, но так, чтобы сценарии «разворачивались» постепенно
const order = messages.map((m, i) => ({ m, k: i + rnd() * 18 }));
order.sort((a, b) => a.k - b.k);
const stream = order.map(({ m }, i) => {
  t0 += Math.floor(2 + rnd() * 9) * 60 * 1000;
  return { id: `M${String(i + 1).padStart(3, "0")}`, ts: new Date(t0).toISOString(), channel: m.channel, phone: m.phone || null, text: m.text, truth: m.truth };
});

// ---------- Чат дома (направление 3): Азаттык 14 — «молчащий» дом на ЦТП-3 ----------
const az14 = byAddr("azattyk", "14");
const chat = [
  ["07:02", "Айгуль 12кв", "Доброе утро всем! У кого-нибудь батареи тёплые? у нас ледяные"],
  ["07:05", "Ерлан (47 пәтер)", "Бізде де суық. Түннен бері"],
  ["07:06", "Света 3 подъезд", "у нас тоже холодно 😡 и горячей воды нет"],
  ["07:10", "Марат", "Кто брал ключ от подвала? Верните пожалуйста"],
  ["07:12", "Айгуль 12кв", "Может кто-то звонил в 109?"],
  ["07:13", "Ерлан (47 пәтер)", "Жоқ, ешкім хабарласпады білуімше"],
  ["07:15", "Галина Петровна кв 61", "Я пожилой человек, у меня +15 в квартире, батарея совсем холодная"],
  ["07:20", "Марат", "Ребята, машину с проезда уберите, мусоровоз не может проехать"],
  ["07:22", "Дана 28 кв", "Ыстық су да жоқ, бала суық сумен жуынып жатыр"],
  ["07:30", "Председатель ОСИ", "Собрание по крыше в субботу в 11:00, не забудьте"],
  ["07:31", "Света 3 подъезд", "Какое собрание, у нас дома холодно!"],
  ["07:40", "Нурлан 5кв", "Батарея салқын, 1-қабат"],
  ["07:45", "Айгуль 12кв", "👍"],
  ["08:01", "Кирилл", "Кто-нибудь продаёт детскую коляску?"],
  ["08:05", "Ерлан (47 пәтер)", "Көрші үйде де (Азаттық 12) суық дейді"],
  ["08:10", "Галина Петровна кв 61", "Внучка говорит в Курмангазы тоже нет отопления"],
];
const chatText = chat.map(([t, who, msg]) => `15.12.2026, ${t} - ${who}: ${msg}`).join("\n");

fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(path.join(DATA, "buildings.json"), JSON.stringify({ streets: STREETS, buildings }, null, 1));
fs.writeFileSync(path.join(DATA, "stream.json"), JSON.stringify(stream, null, 1));
fs.writeFileSync(path.join(DATA, "house_chat_azattyk14.txt"), chatText + "\n");
fs.writeFileSync(path.join(DATA, "house_chat_meta.json"), JSON.stringify({ building: az14.id, label: az14.label_ru }, null, 1));
console.log(`buildings: ${buildings.length}, messages: ${stream.length}, chat lines: ${chat.length}`);
const byScen = {};
for (const m of stream) byScen[m.truth.scenario] = (byScen[m.truth.scenario] || 0) + 1;
console.log(byScen);
