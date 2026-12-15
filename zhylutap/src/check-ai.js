// Проверка, что ИИ-режим работает с настоящим ключом: 3 сообщения + разбор ответа жителя.
// npm run check-ai   (нужен ant auth login или ANTHROPIC_API_KEY; стоит несколько центов)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initLLM, llmStatus, extractBatch, parseAnswer } from "./llm.js";

const ref = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "buildings.json"), "utf8"));
await initLLM();
const s = llmStatus();
if (!s.enabled) {
  console.error(`ИИ недоступен: ${s.reason}`);
  process.exit(1);
}
console.log(`Модель: ${s.model}`);
const t0 = Date.now();
const texts = ["сәтбаев 12, 59 пәтер, батарея суық түннен бері", "Курмангазы 5/17 холодрыга, горячки тоже нет, дома ребёнок", "Кто брал ключ от подвала?"];
const out = await extractBatch(texts, ref.streets);
if (!out) {
  console.error("Модель не вернула ответ (отказ или ошибка формата)");
  process.exit(1);
}
texts.forEach((t, i) => console.log(`«${t}»\n  →`, JSON.stringify(out[i])));
const a = await parseAnswer("Горячая вода из крана тоже пропала?", "ыстық су бар");
console.log("Ответ «ыстық су бар» на «Горячая вода тоже пропала?» →", JSON.stringify(a), "(ожидается no)");
console.log(`Готово за ${((Date.now() - t0) / 1000).toFixed(1)} с`);
