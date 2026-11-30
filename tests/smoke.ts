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
  for (const step of [3, 5, 20]) {
    const n = stageCount(rankedCount(st.segments), step);
    const html = renderStory(st, n, step);
    assert.ok(html.length < 4000, `${st.title}: xabar juda uzun (${html.length})`);
    assert.ok(!/[{}|]/.test(renderText(st.segments, 1, step)));
  }
  if (i % 9 === 0) {
    console.log(`\n=== ${st.level} ${st.title}`);
    for (const s of [1, 2, 4]) console.log(`[${s}]`, strip(renderText(st.segments, s, 5)));
    console.log("[oxiri]", strip(renderText(st.segments, 99, 5)));
  }
}
console.log("\nHikoyalar:", OFFLINE_COUNT, perLevel, "· jami so'zlar:", words);

const seen = new Set<string>();
for (let k = 0; k < perLevel.A2; k++) {
  const st = randomOfflineStory("A2", seen);
  assert.ok(!seen.has(st.id)); assert.equal(st.level, "A2");
  seen.add(st.id);
}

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
assert.match(lastEdit().body.text, /To'g'ri inglizcha tarjimasi/);
assert.match(lastEdit().body.text, /tg-spoiler/);
console.log("\nbot (oxirgi) ->\n" + strip(lastEdit().body.text).split("\n").slice(0, 3).join("\n"));

await handleUpdate(cb(data));
await handleUpdate(cb("k:A1"));
assert.match(calls.at(-1)!.body.text, /nechta yangi so'z/);
console.log("\n✅ smoke test o'tdi, Telegram chaqiruvlari:", calls.length);
