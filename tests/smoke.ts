// Telegram'ga ulanmasdan bot oqimini sinash (bepul rejim).
import assert from "node:assert";
process.env.TELEGRAM_BOT_TOKEN = "test";
delete process.env.ANTHROPIC_API_KEY;
delete process.env.BLOB_READ_WRITE_TOKEN;

const calls: { method: string; body: any }[] = [];
globalThis.fetch = (async (url: string, init: any) => {
  const method = String(url).split("/").pop()!;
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
    { en: "This morning I went to the bakery.", words: [
      { uz: "Bugun", en: "today", tier: 1, punct: "" }, { uz: "ertalab", en: "morning", tier: 1, punct: "" },
      { uz: "men", en: "I", tier: 1, punct: "" }, { uz: "novvoyxonaga", en: "bakery-ga", tier: 2, punct: "" },
      { uz: "bordim", en: "went", tier: 2, punct: "." } ] },
    { en: "The bread was hot and soft.", words: [
      { uz: "Non", en: "the bread", tier: 1, punct: "" }, { uz: "issiq", en: "hot", tier: 1, punct: "" },
      { uz: "va", en: "and", tier: 1, punct: "" }, { uz: "yumshoq", en: "soft", tier: 2, punct: "" },
      { uz: "edi", en: "was", tier: 3, punct: "." } ] },
    { en: "I bought two loaves.", words: [
      { uz: "Men", en: "I", tier: 1, punct: "" }, { uz: "ikkita", en: "two", tier: 1, punct: "" },
      { uz: "non", en: "loaves", tier: 1, punct: "" }, { uz: "oldim", en: "bought", tier: 2, punct: "!" } ] },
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
assert.equal(tried.length, 2);
assert.notEqual(tried[0], tried[1]);
console.log("\n503 dan keyin sinalgan modellar:", tried.join(" -> "));
// Gemini xato qaytarsa -> null (bot tayyor hikoyaga o'tadi)
globalThis.fetch = (async (url: string, init: any) =>
  String(url).includes("generativelanguage") ? new Response(JSON.stringify({ error: { message: "quota" } }), { status: 429 }) : realFetch(url, init)) as any;
assert.equal(await generateStory("A2"), null);
globalThis.fetch = realFetch;
delete process.env.GEMINI_API_KEY;

const chat = { id: 42 };
let n = 1;
const msg = (text: string) => ({ update_id: n++, message: { message_id: n, chat, text } });
const cb = (data: string) => ({ update_id: n++, callback_query: { id: "c" + n, data, message: { message_id: 100, chat } } });
const lastEdit = () => calls.filter((c) => c.method === "editMessageText").at(-1)!;

await handleUpdate(msg("/start"));
assert.ok(calls.at(-1)!.body.reply_markup.inline_keyboard.length >= 5);
await handleUpdate(cb("l:A1"));
assert.match(lastEdit().body.text, /nechta yangi so'z/);
await handleUpdate(cb("s:A1:3"));
let data = lastEdit().body.reply_markup.inline_keyboard[0][0].callback_data;
assert.match(data, /^n:o\d+:2:A1:3$/);
console.log("\nbot (1-bosqich) ->\n" + strip(lastEdit().body.text));
let guard = 0;
while (data.startsWith("n:") && guard++ < 50) {
  await handleUpdate(cb(data));
  data = lastEdit().body.reply_markup.inline_keyboard[0][0].callback_data;
}
assert.match(data, /^w:A1:o\d+:3$/, "oxirida faqat 'Yangi hikoya' qoladi");
assert.match(lastEdit().body.text, /Butun hikoyani inglizcha o'qidingiz/);
assert.doesNotMatch(lastEdit().body.text, /Lug'at/, "lug'at yopiq bo'lishi kerak");
// lug'at tugmasi: ochish va yopish
const kb = (): string[] => lastEdit().body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data as string);
const openDict = kb().find((x) => x.startsWith("d:") && x.endsWith(":1"))!;
assert.ok(openDict, "Lug'at tugmasi yo'q");
for (const k of kb()) assert.ok(Buffer.byteLength(k) <= 64, `callback juda uzun: ${k}`);
await handleUpdate(cb(openDict));
assert.match(lastEdit().body.text, /📖 <b>Lug'at<\/b>/);
assert.doesNotMatch(lastEdit().body.text, /tg-spoiler/);
console.log("\nlug'at ochilganda ->\n" + strip(lastEdit().body.text).split("📖")[1]?.split("\n").slice(0, 6).join("\n"));
const closeDict = kb().find((x) => x.startsWith("d:") && x.endsWith(":0"))!;
await handleUpdate(cb(closeDict));
assert.doesNotMatch(lastEdit().body.text, /Lug'at<\/b>/);
data = kb()[0];
console.log("\nbot (oxirgi) ->\n" + strip(lastEdit().body.text).split("\n").slice(0, 3).join("\n"));

await handleUpdate(cb(data));
await handleUpdate(cb("k:A1"));


assert.match(calls.at(-1)!.body.text, /nechta yangi so'z/);

// AI band bo'lganda mavzu so'ralsa: halol xabar va qayta urinish tugmasi
process.env.GEMINI_API_KEY = "test-key";
const savedFetch = globalThis.fetch;
globalThis.fetch = (async (url: string, init: any) =>
  String(url).includes("generativelanguage")
    ? new Response(JSON.stringify({ error: { message: "high demand" } }), { status: 503 })
    : savedFetch(url, init)) as any;
const t0 = Date.now();
await handleUpdate(msg("bozorda"));
const busy = lastEdit().body;
assert.match(busy.text, /AI hozir juda band/);
assert.match(busy.text, /bozorda/);
const retry = busy.reply_markup.inline_keyboard[0][0].callback_data;
assert.match(retry, /^t:A1:3$/);
console.log(`\nAI band holati (${Date.now() - t0} ms) ->\n` + strip(busy.text));
// keyin AI javob beradi -> o'sha mavzuda hikoya
globalThis.fetch = (async (url: string, init: any) =>
  String(url).includes("generativelanguage")
    ? new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: sample }] } }] }))
    : savedFetch(url, init)) as any;
await handleUpdate(cb(retry));
assert.match(lastEdit().body.text, /Novvoyxonada/);
globalThis.fetch = savedFetch;
delete process.env.GEMINI_API_KEY;
// ---- AI ulangan: start -> daraja -> so'z soni -> mavzu so'rash ----
process.env.GEMINI_API_KEY = "test-key";
const baseFetch = globalThis.fetch;
const geminiOk = (async (url: string, init: any) =>
  String(url).includes("generativelanguage")
    ? new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: sample }] } }] }))
    : baseFetch(url, init)) as any;
globalThis.fetch = geminiOk;
const chat2 = { id: 77 };
const msg2 = (text: string) => ({ update_id: n++, message: { message_id: n, chat: chat2, text } });
const cb2 = (data: string) => ({ update_id: n++, callback_query: { id: "c" + n, data, message: { message_id: 100, chat: chat2 } } });
await handleUpdate(msg2("/start"));
await handleUpdate(cb2("l:B1"));
await handleUpdate(cb2("s:B1:8"));
assert.match(lastEdit().body.text, /qaysi mavzuda/);
const topicBtns = lastEdit().body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
assert.deepEqual(topicBtns, ["r:B1:8", "m:B1:8"]);
console.log("\nmavzu savoli ->\n" + strip(lastEdit().body.text));
await handleUpdate(cb2("m:B1:8"));
assert.match(lastEdit().body.text, /Mavzuni yozib yuboring/);
await handleUpdate(msg2("novvoyxona"));
assert.match(lastEdit().body.text, /Novvoyxonada/);
assert.match(lastEdit().body.text, /B1/);
assert.ok(lastEdit().body.reply_markup.inline_keyboard[0][0].callback_data.endsWith(":B1:8"), "so'z soni saqlanmadi");
await handleUpdate(cb2("r:B1:8"));
assert.match(lastEdit().body.text, /Novvoyxonada/);

// ---- yozilayotganda "To'xtatish" ----
let aborted = false;
globalThis.fetch = (async (url: string, init: any) => {
  if (!String(url).includes("generativelanguage")) return baseFetch(url, init);
  // sekin AI: to'xtatilguncha kutadi
  return new Promise((_, reject) => {
    init.signal.addEventListener("abort", () => { aborted = true; reject(new Error("aborted")); });
  });
}) as any;
const pending = handleUpdate(msg2("futbol"));
await new Promise((r) => setTimeout(r, 50));
const waitingMsg = calls.filter((c) => c.method === "sendMessage").at(-1)!.body;
assert.match(waitingMsg.text, /yozilmoqda/);
const stopBtn = waitingMsg.reply_markup.inline_keyboard[0][0];
assert.equal(stopBtn.text, "⏹ To'xtatish");
const before = calls.length;
await handleUpdate(cb2(stopBtn.callback_data));
await pending;
assert.ok(aborted, "AI so'rovi uzilmadi");
const after = calls.slice(before).filter((c) => c.method === "editMessageText");
assert.equal(after.length, 1, "to'xtatilgandan keyin hikoya yuborilmasligi kerak");
assert.match(after[0].body.text, /To'xtatildi/);
console.log("\nto'xtatish ->\n" + strip(after[0].body.text));
globalThis.fetch = baseFetch;
delete process.env.GEMINI_API_KEY;

console.log("\n✅ smoke test o'tdi, Telegram chaqiruvlari:", calls.length);
