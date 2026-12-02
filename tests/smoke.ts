// Telegram'ga ulanmasdan bot oqimini sinash (bepul rejim).
import assert from "node:assert";
process.env.TELEGRAM_BOT_TOKEN = "test";
delete process.env.ANTHROPIC_API_KEY;
delete process.env.BLOB_READ_WRITE_TOKEN;

const calls: { method: string; body: any }[] = [];
globalThis.fetch = (async (url: string, init: any) => {
  const method = String(url).split("/").pop()!;
  if (method === "getChat") {
    const id = JSON.parse(init.body).chat_id;
    return new Response(JSON.stringify({ ok: true, result: id === 42 ? { first_name: "Iroda" } : {} }));
  }
  calls.push({ method, body: JSON.parse(init.body) });
  return new Response(JSON.stringify({ ok: true, result: { message_id: 100 } }));
}) as any;

const { handleUpdate } = await import("../lib/bot.js");
const { offlineStory, randomOfflineStory, OFFLINE_COUNT } = await import("../lib/offline.js");
const { renderText, renderStory, rankedCount, stageCount } = await import("../lib/render.js");
const { toStory, generateStory } = await import("../lib/agent.js");

const strip = (s: string) => s.replace(/<[^>]+>/g, "");
const perLevel: Record<string, number> = {};
let words = 0;
for (let i = 0; i < OFFLINE_COUNT; i++) {
  const st = offlineStory(i)!;
  perLevel[st.level] = (perLevel[st.level] ?? 0) + 1;
  words += rankedCount(st.segments);
  // har bir so'z belgilangan bo'lishi kerak
  for (const seg of st.segments)
    if (seg.rank === 0) assert.match(seg.text, /^[\s.,!?:;—«»]*$/, `${st.title}: tarjimasiz qism "${seg.text}"`);
  assert.ok(st.full && st.full.length > 20, `${st.title}: tarjima yo'q`);
  // gaplar soni mos va oxirgi bosqich = to'g'ri inglizcha matn
  assert.equal(new Set(st.segments.map((x) => x.s)).size, st.sentences!.length, `${st.title}: gaplar soni mos emas`);
  assert.equal(strip(renderText(st.segments, 999, 5, st.sentences)), st.full, `${st.title}: oxirgi bosqich noto'g'ri`);
  for (const step of [3, 5, 20]) {
    const n = stageCount(rankedCount(st.segments), step);
    const html = renderStory(st, n, step);
    assert.ok(html.length < 4000, `${st.title}: xabar juda uzun (${html.length})`);
    assert.ok(!/[{}|]/.test(renderText(st.segments, 1, step)));
  }
  if (i % 9 === 0) {
    console.log(`\n=== ${st.level} ${st.title}`);
    for (const s of [1, 3, 5]) console.log(`[${s}]`, strip(renderText(st.segments, s, 5, st.sentences)));
    console.log("[oxiri]", strip(renderText(st.segments, 99, 5, st.sentences)));
  }
}
console.log("\nHikoyalar:", OFFLINE_COUNT, perLevel, "· jami so'zlar:", words);

const seen = new Set<string>();
for (let k = 0; k < perLevel.A2; k++) {
  const st = randomOfflineStory("A2", seen);
  assert.ok(!seen.has(st.id)); assert.equal(st.level, "A2");
  seen.add(st.id);
}

// ---- AI javobini qayta ishlash (Gemini/Claude formati) ----
const sample = JSON.stringify({
  title: "🍞 Novvoyxonada",
  sentences: [
    { tr: "This morning I went to the bakery.", words: [
      { src: "Bugun", tr: "today", tier: 1, punct: "" }, { src: "ertalab", tr: "morning", tier: 1, punct: "" },
      { src: "men", tr: "I", tier: 1, punct: "" }, { src: "novvoyxonaga", tr: "bakery-ga", tier: 2, punct: "" },
      { src: "bordim", tr: "went", tier: 2, punct: "." } ] },
    { tr: "The bread was hot and soft.", words: [
      { src: "Non", tr: "the bread", tier: 1, punct: "" }, { src: "issiq", tr: "hot", tier: 1, punct: "" },
      { src: "va", tr: "and", tier: 1, punct: "" }, { src: "yumshoq", tr: "soft", tier: 2, punct: "" },
      { src: "edi", tr: "was", tier: 3, punct: "." } ] },
    { tr: "I bought two loaves.", words: [
      { src: "Men", tr: "I", tier: 1, punct: "" }, { src: "ikkita", tr: "two", tier: 1, punct: "" },
      { src: "non", tr: "loaves", tier: 1, punct: "" }, { src: "oldim", tr: "bought", tier: 2, punct: "!" } ] },
  ],
});
const gen = toStory(sample)!;
assert.ok(gen, "AI javobi qabul qilinmadi");
assert.equal(strip(renderText(gen.segments, 1, 0, gen.sentences)), "Bugun ertalab men novvoyxonaga bordim. Non issiq va yumshoq edi. Men ikkita non oldim!");
assert.equal(strip(renderText(gen.segments, 99, 5, gen.sentences)), gen.full);
console.log("\nAI hikoya [2]:", strip(renderText(gen.segments, 2, 5, gen.sentences)));
assert.equal(toStory("{yaroqsiz json"), null);
assert.equal(toStory(JSON.stringify({ title: "x", sentences: [] })), null);

// Gemini ulanganda: soxta javob bilan to'liq oqim
process.env.GEMINI_API_KEY = "test-key";
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string, init: any) => {
  if (String(url).includes("generativelanguage.googleapis.com")) {
    const body = JSON.parse(init.body);
    assert.equal(body.generationConfig.responseMimeType, "application/json");
    assert.equal(body.generationConfig.responseSchema.type, "OBJECT");
    assert.equal(init.headers["x-goog-api-key"], "test-key");
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: sample }] } }] }));
  }
  return realFetch(url, init);
}) as any;
const viaGemini = await generateStory("A2");
assert.equal(viaGemini?.title, "🍞 Novvoyxonada");
// birinchi model band (503) -> keyingi model javob beradi
const tried: string[] = [];
globalThis.fetch = (async (url: string, init: any) => {
  if (String(url).includes("generativelanguage")) {
    const model = String(url).split("/models/")[1].split(":")[0];
    tried.push(model);
    if (tried.length === 1) return new Response(JSON.stringify({ error: { message: "high demand" } }), { status: 503 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: sample }] } }] }));
  }
  return realFetch(url, init);
}) as any;
assert.equal((await generateStory("A2"))?.title, "🍞 Novvoyxonada");
assert.ok(tried.length >= 2);
assert.equal(new Set(tried).size, tried.length, "bir model ikki marta sinalmasligi kerak");
console.log("\nparallel sinalgan modellar:", tried.join(", "));

// kuchli model band, lite darhol javob beradi -> kutib o'tirmasdan lite olinadi
{
  const t0 = Date.now();
  globalThis.fetch = (async (url: string, init: any) => {
    if (!String(url).includes("generativelanguage")) return realFetch(url, init);
    const lite = String(url).includes("lite");
    if (lite) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: sample }] } }] }));
    return new Response(JSON.stringify({ error: { message: "high demand" } }), { status: 503 });
  }) as any;
  assert.equal((await generateStory("A2"))?.title, "🍞 Novvoyxonada");
  assert.ok(Date.now() - t0 < 2000, "kuchli modellar band bo'lsa lite darhol olinishi kerak");
}

// sifat filtri: begona alifbo va tarjimasiz so'zlar rad etiladi
const { qualityProblem } = await import("../lib/agent.js");
assert.equal(qualityProblem(sample, "uz"), null);
assert.match(qualityProblem(sample.replace("This morning", "Сегодня ག་"), "uz") ?? "", /begona/);
const manyEmpty = JSON.parse(sample);
for (const w of manyEmpty.sentences[0].words) w.tr = "";
assert.match(qualityProblem(JSON.stringify(manyEmpty), "uz") ?? "", /tarjimasiz/);
// Gemini xato qaytarsa -> null (bot tayyor hikoyaga o'tadi)
globalThis.fetch = (async (url: string, init: any) =>
  String(url).includes("generativelanguage") ? new Response(JSON.stringify({ error: { message: "quota" } }), { status: 429 }) : realFetch(url, init)) as any;
assert.equal(await generateStory("A2"), null);
globalThis.fetch = realFetch;
delete process.env.GEMINI_API_KEY;

// ================= bot oqimi =================
let n = 1;
const from = { id: 1, first_name: "Iroda" };
const mk = (chatId: number) => ({
  msg: (text: string) => ({ update_id: n++, message: { message_id: n, chat: { id: chatId }, from, text } }),
  cb: (data: string) => ({ update_id: n++, callback_query: { id: "c" + n, data, from, message: { message_id: 100, chat: { id: chatId } } } }),
});
const lastEdit = () => calls.filter((c) => c.method === "editMessageText").at(-1)!;
const lastSend = () => calls.filter((c) => c.method === "sendMessage").at(-1)!;
const buttons = (m: any): string[] => m.body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);

// ---- 1) o'zbekcha -> inglizcha, AI'siz (tayyor hikoyalar) ----
{
  const { msg, cb } = mk(42);
  await handleUpdate(msg("/start"));
  assert.match(lastSend().body.text, /Salom, Iroda!/, "ism bilan murojaat yo'q");
  assert.deepEqual(buttons(lastSend()), ["g:uz", "g:ru", "g:en"]);
  await handleUpdate(cb("g:uz"));
  assert.deepEqual(buttons(lastEdit()), ["g:", "g:uzru", "g:uzen"]);
  await handleUpdate(cb("g:uzen"));
  assert.deepEqual(buttons(lastEdit()), ["g:en", "g:uzenru".slice(0, 0) + "g:enru", "g:uz", "b:uzen"].filter(Boolean));
  await handleUpdate(cb("b:uzen"));
  assert.deepEqual(buttons(lastEdit()), ["p:uzen", "p:enuz"]);
  await handleUpdate(cb("p:uzen"));
  assert.match(lastEdit().body.text, /Iroda/);
  assert.match(lastEdit().body.text, /Inglizcha tilini qay darajada/);
  await handleUpdate(cb("l:A1"));
  assert.match(lastEdit().body.text, /nechta yangi so'z/);
  await handleUpdate(cb("s:A1:3"));
  let data = buttons(lastEdit())[0];
  assert.match(data, /^n:o\d+:2:A1:3$/);
  console.log("\nbot (uz→en, 1-bosqich) ->\n" + strip(lastEdit().body.text));
  let guard = 0;
  while (data.startsWith("n:") && guard++ < 50) {
    await handleUpdate(cb(data));
    data = buttons(lastEdit())[0];
  }
  assert.match(data, /^w:A1:o\d+:3$/);
  assert.match(lastEdit().body.text, /Barakalla, Iroda!/);
  assert.doesNotMatch(lastEdit().body.text, /Lug'at<\/b>/);
  const openDict = buttons(lastEdit()).find((x) => x.startsWith("d:") && x.endsWith(":1"))!;
  for (const k of buttons(lastEdit())) assert.ok(Buffer.byteLength(k) <= 64, `callback juda uzun: ${k}`);
  await handleUpdate(cb(openDict));
  assert.match(lastEdit().body.text, /📖 <b>Lug'at<\/b>/);
  await handleUpdate(cb(buttons(lastEdit()).find((x) => x.startsWith("d:") && x.endsWith(":0"))!));
  assert.doesNotMatch(lastEdit().body.text, /Lug'at<\/b>/);
  await handleUpdate(cb(data));
  await handleUpdate(cb("k:A1"));
  assert.match(lastSend().body.text, /nechta yangi so'z/);
  await handleUpdate(cb("L"));
  assert.match(lastSend().body.text, /two languages/);
}

// ---- 2) AI ulangan: ruscha -> inglizcha ----
process.env.GEMINI_API_KEY = "test-key";
const baseFetch = globalThis.fetch;
const ruSample = JSON.stringify({
  title: "🍞 В пекарне",
  sentences: [
    { tr: "This morning I went to the bakery.", words: [
      { src: "Сегодня", tr: "today", tier: 1, punct: "" }, { src: "утром", tr: "morning", tier: 1, punct: "" },
      { src: "я", tr: "I", tier: 1, punct: "" }, { src: "пошёл", tr: "went", tier: 2, punct: "" },
      { src: "в", tr: "to", tier: 3, punct: "" }, { src: "пекарню", tr: "the bakery", tier: 2, punct: "." } ] },
    { tr: "The bread was hot.", words: [
      { src: "Хлеб", tr: "the bread", tier: 1, punct: "" }, { src: "был", tr: "was", tier: 3, punct: "" },
      { src: "горячим", tr: "hot", tier: 1, punct: "." } ] },
    { tr: "I bought two loaves and a cake.", words: [
      { src: "Я", tr: "I", tier: 1, punct: "" }, { src: "купил", tr: "bought", tier: 2, punct: "" },
      { src: "два", tr: "two", tier: 1, punct: "" }, { src: "батона", tr: "loaves", tier: 1, punct: "" },
      { src: "и", tr: "and", tier: 1, punct: "" }, { src: "торт", tr: "a cake", tier: 1, punct: "!" } ] },
  ],
});
let lastSystem = "";
globalThis.fetch = (async (url: string, init: any) => {
  if (!String(url).includes("generativelanguage")) return baseFetch(url, init);
  const body = JSON.parse(init.body);
  lastSystem = body.systemInstruction.parts[0].text;
  const ru = lastSystem.includes("stories in Russian");
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: ru ? ruSample : sample }] } }] }));
}) as any;
{
  const { msg, cb } = mk(77);
  await handleUpdate(msg("/start"));
  await handleUpdate(cb("g:ruen"));
  await handleUpdate(cb("b:ruen"));
  await handleUpdate(cb("p:ruen"));
  assert.match(lastEdit().body.text, /Как хорошо вы знаете английский язык/);
  await handleUpdate(cb("l:B1"));
  assert.match(lastEdit().body.text, /Сколько новых слов/);
  await handleUpdate(cb("s:B1:8"));
  assert.match(lastEdit().body.text, /О чём будет история/);
  assert.deepEqual(buttons(lastEdit()), ["r:B1:8", "m:B1:8"]);
  await handleUpdate(cb("m:B1:8"));
  assert.match(lastEdit().body.text, /Напишите тему/);
  await handleUpdate(msg("пекарня"));
  assert.match(lastSystem, /stories in Russian/);
  assert.match(lastSystem, /learning English/);
  const story = lastEdit().body;
  assert.match(story.text, /В пекарне/);
  assert.match(story.text, /слов на английском/);
  assert.ok(buttons(lastEdit())[0].endsWith(":B1:8"));
  console.log("\nbot (ru→en, 1-bosqich) ->\n" + strip(story.text));
  let data = buttons(lastEdit())[0];
  while (data.startsWith("n:")) {
    await handleUpdate(cb(data));
    data = buttons(lastEdit())[0];
  }
  assert.match(strip(lastEdit().body.text), /This morning I went to the bakery\. The bread was hot\. I bought two loaves and a cake\./);
  assert.match(lastEdit().body.text, /Молодец, Iroda!/);
}

// ---- 3) o'zbekcha -> ruscha: AI band bo'lsa — tayyor hikoya taklif qilinmaydi ----
{
  const { msg, cb } = mk(88);
  await handleUpdate(msg("/start"));
  await handleUpdate(cb("p:uzru"));
  assert.match(lastEdit().body.text, /Ruscha tilini qay darajada/);
  await handleUpdate(cb("l:A2"));
  globalThis.fetch = (async (url: string, init: any) =>
    String(url).includes("generativelanguage")
      ? new Response(JSON.stringify({ error: { message: "high demand" } }), { status: 503 })
      : baseFetch(url, init)) as any;
  await handleUpdate(cb("s:A2:5"));
  await handleUpdate(cb("r:A2:5"));
  assert.match(lastEdit().body.text, /AI hozir juda band/);
  assert.deepEqual(buttons(lastEdit()), ["r:A2:5"], "uz→ru uchun tayyor hikoya tugmasi bo'lmasligi kerak");
}

// ---- 4) to'xtatish ----
{
  const { msg } = mk(99);
  await handleUpdate(msg("/start"));
  await handleUpdate(mk(99).cb("p:uzen"));
  let aborted = false;
  globalThis.fetch = (async (url: string, init: any) => {
    if (!String(url).includes("generativelanguage")) return baseFetch(url, init);
    return new Promise((_, reject) => init.signal.addEventListener("abort", () => { aborted = true; reject(new Error("aborted")); }));
  }) as any;
  const pending = handleUpdate(msg("futbol"));
  await new Promise((r) => setTimeout(r, 50));
  const waiting = lastSend().body;
  assert.match(waiting.text, /yozilmoqda/);
  assert.equal(waiting.reply_markup.inline_keyboard[0][0].text, "⏹ To'xtatish");
  const before = calls.length;
  await handleUpdate(mk(99).cb(waiting.reply_markup.inline_keyboard[0][0].callback_data));
  await pending;
  assert.ok(aborted);
  const after = calls.slice(before).filter((c) => c.method === "editMessageText");
  assert.equal(after.length, 1);
  assert.match(after[0].body.text, /To'xtatildi/);
}
globalThis.fetch = baseFetch;
delete process.env.GEMINI_API_KEY;

// ---- 5) kunlik eslatma ----
{
  const { runReminders } = await import("../lib/remind.js");
  const { markActive } = await import("../lib/store.js");
  // 42, 77, 88, 99 bugun faol. "Ertaga" soat 20:00 da hech kim kirmagan -> hammasiga eslatma
  const tomorrow = Date.now() + 86400_000;
  const before = calls.length;
  const res = await runReminders(tomorrow);
  const sent = calls.slice(before).filter((c) => c.method === "sendMessage");
  assert.equal(res.sent, 4, JSON.stringify(res));
  const ru = sent.find((c) => c.body.chat_id === 77)!;
  assert.match(ru.body.text, /[Сс]егодня вы ещё не занимались/);
  const uz = sent.find((c) => c.body.chat_id === 42)!;
  assert.match(uz.body.text, /👋 <b>Iroda<\/b>, bugun hali shug'ullanmadingiz/);
  assert.match(ru.body.text, /^👋 Сегодня вы ещё не занимались/, "ism yo'q bo'lsa ham chiroyli chiqishi kerak");
  assert.equal(uz.body.reply_markup.inline_keyboard[0][0].callback_data, "r:A1:3");
  console.log("\neslatma (uz) ->\n" + strip(uz.body.text));
  // o'sha kuni qayta chaqirilsa — yubormaydi
  assert.equal((await runReminders(tomorrow)).already, true);
  // bugun faol bo'lganlarga eslatma bormaydi
  await markActive(42);
  const today = await runReminders(Date.now());
  assert.equal(today.sent, 0);
}

console.log("\n✅ smoke test o'tdi, Telegram chaqiruvlari:", calls.length);
