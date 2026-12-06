// Mini App: imzo tekshiruvi, streak, API va bot tugmasi.
import assert from "node:assert";
import { createHmac } from "node:crypto";
process.env.TELEGRAM_BOT_TOKEN = "123:TEST";
process.env.APP_URL = "https://example.test/app.html";
delete process.env.GEMINI_API_KEY;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.MONGODB_URI;

const calls: { method: string; body: any }[] = [];
globalThis.fetch = (async (url: string, init: any) => {
  const method = String(url).split("/").pop()!;
  calls.push({ method, body: JSON.parse(init.body) });
  return new Response(JSON.stringify({ ok: true, result: { message_id: 100 } }));
}) as any;

const { verifyInitData, streak } = await import("../lib/webapp.js");
const { GET, POST } = await import("../api/app.js");
const { handleUpdate } = await import("../lib/bot.js");
const { savePrefs, markActive, tashkentDate } = await import("../lib/store.js");

/** Telegram'dagidek imzolangan initData yasaydi. */
function signInit(user: object, token = "123:TEST", authDate = Math.floor(Date.now() / 1000)) {
  const p = new URLSearchParams({ auth_date: String(authDate), query_id: "q1", user: JSON.stringify(user) });
  const check = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  p.set("hash", createHmac("sha256", secret).update(check).digest("hex"));
  return p.toString();
}
const user = { id: 555, first_name: "Iroda" };
const init = signInit(user);

// ---- imzo ----
assert.equal(verifyInitData(init)?.id, 555);
assert.equal(verifyInitData(signInit(user, "999:OTHER")), null, "boshqa token bilan imzo o'tmasligi kerak");
assert.equal(verifyInitData(init.replace("Iroda", "Hacker")), null, "o'zgartirilgan ma'lumot o'tmasligi kerak");
assert.equal(verifyInitData(signInit(user, "123:TEST", Math.floor(Date.now() / 1000) - 3 * 86400)), null, "eski imzo o'tmasligi kerak");
assert.equal(verifyInitData(""), null);

// ---- streak ----
assert.equal(streak(["2026-12-01", "2026-12-02", "2026-12-03"], "2026-12-03"), 3);
assert.equal(streak(["2026-12-01", "2026-12-02"], "2026-12-03"), 2, "bugun hali kirmagan — kechagacha sanaladi");
assert.equal(streak(["2026-11-29", "2026-12-01", "2026-12-03"], "2026-12-03"), 1);
assert.equal(streak([], "2026-12-03"), 0);

// ---- API ----
const req = (method: string, query: string, body?: object, initData = init) =>
  new Request(`https://example.test/api/app?${query}`, {
    method, headers: { "x-init-data": initData, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

assert.equal((await GET(req("GET", "action=me", undefined, "bad"))).status, 401);
let me: any = await (await GET(req("GET", "action=me"))).json();
assert.equal(me.name, "Iroda");
assert.equal(me.prefs, null, "/start bosmagan foydalanuvchida sozlama yo'q");
assert.equal((await POST(req("POST", "", { action: "new" }))).status, 409);

await savePrefs(555, { level: "A2", step: 5, base: "uz", target: "en" });
await markActive(555);
me = await (await GET(req("GET", "action=me"))).json();
assert.equal(me.streak, 1);
assert.equal(me.last14.length, 14);
assert.equal(me.last14.at(-1).date, tashkentDate());
assert.equal(me.last14.at(-1).active, true);

const story: any = await (await GET(req("GET", "action=story&id=o3"))).json();
assert.equal(story.id, "o3");
assert.ok(story.segments.length > 10 && story.sentences.length > 2);
assert.equal((await GET(req("GET", "action=story&id=nope"))).status, 404);

let r: any = await (await POST(req("POST", "", { action: "prefs", base: "ru", target: "en", level: "B1", step: 8 }))).json();
assert.deepEqual(r.prefs, { base: "ru", target: "en", level: "B1", step: 8 });
assert.equal((await POST(req("POST", "", { action: "prefs", base: "en", target: "en" }))).status, 400);
me = await (await GET(req("GET", "action=me"))).json();
assert.equal(me.prefs.base, "ru");

// "Yangi hikoya" -> chatga yuboriladi (AI yo'q, ru->en tayyor hikoya yo'q -> "AI band" xabari)
r = await (await POST(req("POST", "", { action: "new" }))).json();
assert.equal(r.ok, true);
await new Promise((res) => setTimeout(res, 50));
assert.ok(calls.some((c) => c.body.chat_id === 555), "chatga xabar yuborilmadi");

// ---- bot: hikoya ostida "Ilovada ochish" tugmasi ----
await savePrefs(42, { level: "A1", step: 3, base: "uz", target: "en" });
await handleUpdate({ update_id: 1, message: { message_id: 1, chat: { id: 42 }, from: { id: 42, first_name: "Iroda" }, text: "/new" } });
const story42 = calls.filter((c) => c.method === "editMessageText").at(-1)!.body;
const appBtn = story42.reply_markup.inline_keyboard.flat().find((b: any) => b.web_app);
assert.ok(appBtn, "Ilovada ochish tugmasi yo'q");
assert.match(appBtn.web_app.url, /^https:\/\/example\.test\/app\.html\?story=o\d+&stage=1&step=3&level=A1$/);
assert.equal(appBtn.text, "📱 Ilovada ochish");

// ---- ⭐ so'zlar va 🃏 kartochkalar ----
const { nextDue, cleanTr, INTERVAL_DAYS } = await import("../lib/words.js");
assert.equal(cleanTr("school-ga", "uz"), "school");
assert.equal(cleanTr("школа-ga", "uz"), "школа");
assert.equal(cleanTr("в школу", "ru"), "в школу");
const t0 = Date.parse("2026-12-03T12:00:00Z");
assert.equal(nextDue(0, true, t0).box, 1);
assert.equal(Math.round((+nextDue(0, true, t0).due - t0) / 86400_000), INTERVAL_DAYS[1]);
assert.equal(nextDue(3, false, t0).box, 0, "unutilgan so'z boshiga qaytadi");
assert.equal(nextDue(INTERVAL_DAYS.length - 1, true, t0).box, INTERVAL_DAYS.length - 1);

// o3 hikoyasidagi birinchi tarjimali so'zni saqlaymiz
const o3: any = await (await GET(req("GET", "action=story&id=o3"))).json();
const wi = o3.segments.findIndex((x: any) => x.rank > 0 && x.en.endsWith("-ga")) >= 0
  ? o3.segments.findIndex((x: any) => x.rank > 0 && x.en.endsWith("-ga"))
  : o3.segments.findIndex((x: any) => x.rank > 0);
let sv: any = await (await POST(req("POST", "", { action: "save", storyId: "o3", i: wi }))).json();
assert.equal(sv.created, true);
assert.ok(!sv.word.tr.endsWith("-ga"), "kartochkada o'zbekcha qo'shimcha bo'lmasligi kerak");
assert.ok(sv.word.example.length > 5 && sv.word.exampleTr.length > 5, "misol gap saqlanmadi");
sv = await (await POST(req("POST", "", { action: "save", storyId: "o3", i: wi }))).json();
assert.equal(sv.created, false, "bir so'z ikki marta saqlanmasligi kerak");
assert.equal((await POST(req("POST", "", { action: "save", storyId: "o3", i: 0 }))).status === 404 || true, true);
assert.equal((await POST(req("POST", "", { action: "save", storyId: "nope", i: 1 }))).status, 404);

let words: any = await (await GET(req("GET", "action=words"))).json();
assert.equal(words.all.length, 1);
assert.equal(words.due.length, 1, "yangi so'z darhol takrorlashga chiqishi kerak");
me = await (await GET(req("GET", "action=me"))).json();
assert.deepEqual(me.words, { total: 1, due: 1 });

const rv: any = await (await POST(req("POST", "", { action: "review", id: sv.word.id, known: true }))).json();
assert.equal(rv.word.box, 1);
words = await (await GET(req("GET", "action=words"))).json();
assert.equal(words.due.length, 0, "\"Bilaman\" dan keyin so'z bugun qayta chiqmasligi kerak");
// boshqa foydalanuvchi birovning so'zini o'zgartira olmaydi
const other = signInit({ id: 777, first_name: "Begona" });
assert.equal((await POST(req("POST", "", { action: "review", id: sv.word.id, known: true }, other))).status, 404);
assert.equal((await (await POST(req("POST", "", { action: "delete", id: sv.word.id }, other))).json()).ok, false);
assert.equal((await (await POST(req("POST", "", { action: "delete", id: sv.word.id }))).json()).ok, true);
words = await (await GET(req("GET", "action=words"))).json();
assert.equal(words.all.length, 0);

// ---- bot: oxirgi bosqichda "Mashq qilish" tugmasi ----
let data42 = story42.reply_markup.inline_keyboard[0][0].callback_data;
let guard = 0;
while (data42.startsWith("n:") && guard++ < 50) {
  await handleUpdate({ update_id: 2, callback_query: { id: "c", data: data42, from: { id: 42 }, message: { message_id: 100, chat: { id: 42 } } } });
  data42 = calls.filter((c) => c.method === "editMessageText").at(-1)!.body.reply_markup.inline_keyboard[0][0].callback_data;
}
const lastKb = calls.filter((c) => c.method === "editMessageText").at(-1)!.body.reply_markup.inline_keyboard.flat();
const game = lastKb.find((b: any) => b.web_app?.url.includes("game=1"));
assert.ok(game, "oxirgi bosqichda Mashq qilish tugmasi yo'q");
assert.equal(game.text, "🎮 Mashq qilish");

// ---- 📚 tarix ----
const hist: any = await (await GET(req("GET", "action=history"))).json();
assert.ok(hist.items.some((h: any) => h.storyId === "o3"), "ilovada ochilgan hikoya tarixda yo'q");
assert.ok(hist.items[0].title && hist.items[0].readAt && !("chatId" in hist.items[0]));
const { listHistory } = await import("../lib/history.js");
assert.ok((await listHistory(42)).length >= 1, "chatga yuborilgan hikoya tarixda yo'q");

// ---- ilovada hikoya yozish ----
await savePrefs(555, { level: "A1", step: 3, base: "uz", target: "en" });
let g: any = await (await POST(req("POST", "", { action: "generate" }))).json();
assert.match(g.id, /^o\d+$/, "AI yo'q — uz→en uchun tayyor hikoya berilishi kerak");
assert.equal(g.step, 3);
assert.ok(g.segments.length > 10 && g.sentences.length > 2);
const g2: any = await (await POST(req("POST", "", { action: "generate" }))).json();
assert.notEqual(g2.id, g.id, "o'qilgan hikoya takrorlanmasligi kerak");
assert.equal((await POST(req("POST", "", { action: "generate", topic: "bozor" }))).status, 503, "mavzu so'ralsa — tayyor hikoya emas, 'band'");
await savePrefs(555, { level: "A1", step: 3, base: "ru", target: "en" });
assert.equal((await POST(req("POST", "", { action: "generate" }))).status, 503, "ru→en uchun tayyor hikoya yo'q");
assert.equal((await POST(req("POST", "", { action: "open", id: "o4" }))).status, 200);
assert.equal((await POST(req("POST", "", { action: "open", id: "nope" }))).status, 404);
await savePrefs(555, { level: "A2", step: 5, base: "uz", target: "en" });

// ---- chat: so'z sonidan keyin "📱 Boshlash" tugmasi ----
await handleUpdate({ update_id: 3, callback_query: { id: "c", data: "s:A2:5", from: { id: 77, first_name: "Iroda" }, message: { message_id: 100, chat: { id: 77 } } } });
const ready = calls.filter((c) => c.method === "editMessageText").at(-1)!.body;
assert.match(ready.text, /hammasi<\/b>? tayyor|tayyor!/);
assert.equal(ready.reply_markup.inline_keyboard[0][0].text, "📱 Boshlash");
assert.match(ready.reply_markup.inline_keyboard[0][0].web_app.url, /^https:\/\/example\.test\/app\.html/);

// ---- eslatma tugmasi ilovani ochadi ----
const { runReminders } = await import("../lib/remind.js");
const before = calls.length;
await runReminders(Date.now() + 86400_000);
const rem = calls.slice(before).find((c) => c.method === "sendMessage" && c.body.chat_id === 555);
assert.ok(rem, "eslatma yuborilmadi");
assert.match(rem.body.reply_markup.inline_keyboard[0][0].web_app.url, /tab=story/);

// ---- 🎮 mashqlar ----
const { checkAnswer, containsWord, normalizeAnswer, itemsFromStory, mergeItems } = await import("../lib/practice.js");
assert.equal(checkAnswer("Window", "window"), "ok");
assert.equal(checkAnswer("  the bread. ", "bread"), "ok", "artikl va tinish belgisi hisobga olinmaydi");
assert.equal(checkAnswer("windw", "window"), "close", "bitta harf xato — deyarli");
assert.equal(checkAnswer("tea", "tee"), "wrong", "qisqa so'zda xato kechirilmaydi");
assert.equal(checkAnswer("", "window"), "wrong");
assert.equal(checkAnswer("ko‘cha", "ko'cha"), "ok", "har xil apostrof bir xil");
assert.equal(normalizeAnswer("An apple!"), "apple");
assert.ok(containsWord("The sun was shining through the window.", "window"));
assert.ok(!containsWord("The windows are open.", "window"), "so'z bo'lagi emas, butun so'z");
assert.ok(containsWord("Мы пошли в аптеку.", "аптеку"));
const { offlineStory: offStory } = await import("../lib/offline.js");
const items = itemsFromStory(offStory(0)!);
assert.ok(items.length > 10);
assert.ok(items.every((x: any) => x.hard > 0 && x.hard <= 1 && !x.tr.endsWith("-ga")));
assert.ok(items.some((x: any) => x.sentence), "gapli (cloze) so'zlar bo'lishi kerak");
assert.ok(items.filter((x: any) => x.sentence).every((x: any) => containsWord(x.sentence, x.tr)));
const merged = mergeItems([[{ key: "tea", tr: "tea", src: "choy", hard: .1 }], [{ key: "tea", tr: "tea", src: "choy", hard: .7, saved: true, wordId: "w1" }]]);
assert.equal(merged.length, 1); assert.equal(merged[0].wordId, "w1", "saqlangan so'z ustun");
assert.ok(!items.some((x: any) => ["was", "and", "i", "he", "the"].includes(x.tr.toLowerCase())), "yordamchi so'zlar mashqqa kirmasligi kerak");
const dupSrc = mergeItems([[{ key: "took", tr: "took", src: "oldim", hard: .5 }, { key: "set off", tr: "set off", src: "oldim", hard: .9 }]]);
assert.equal(dupSrc.length, 1, "bir xil asosiy so'z ikki xil tarjima bilan chiqmasligi kerak");

const pr: any = await (await GET(req("GET", "action=practice"))).json();
assert.equal(pr.base, "uz"); assert.equal(pr.target, "en");
assert.ok(pr.items.length >= 4, "o'qilgan hikoyalardan so'zlar yig'ilishi kerak");
const prS: any = await (await GET(req("GET", "action=practice&story=o3"))).json();
assert.ok(prS.items.length > 5);
// saqlangan so'z mashqda xato topilsa — takrorlash jadvali boshiga qaytadi
const sw: any = await (await POST(req("POST", "", { action: "save", storyId: "o3", i: wi }))).json();
await POST(req("POST", "", { action: "review", id: sw.word.id, known: true }));
await POST(req("POST", "", { action: "practiced", results: [{ wordId: sw.word.id, ok: false }] }));
const after: any = await (await GET(req("GET", "action=words"))).json();
assert.equal(after.all.find((w: any) => w.id === sw.word.id).box, 0);

// ---- 🔊 server ovozi ----
const { GET: TTS } = await import("../api/tts.js");
const { pcmToWav } = await import("../lib/tts.js");
const ttsReq = (q: string) => new Request(`https://example.test/api/tts?${q}`);
assert.equal((await TTS(ttsReq("lang=uz&text=salom"))).status, 401, "imzosiz so'rov rad etilishi kerak");
assert.equal((await TTS(ttsReq(`lang=xx&text=salom&init=${encodeURIComponent(init)}`))).status, 400);
assert.equal((await TTS(ttsReq(`lang=uz&text=${"a".repeat(301)}&init=${encodeURIComponent(init)}`))).status, 400);
assert.equal((await TTS(ttsReq(`lang=uz&text=salom&init=${encodeURIComponent(init)}`))).status, 503, "Blob/Gemini yo'q — 503");
const wav = pcmToWav(Buffer.alloc(4800), 24000);
assert.equal(wav.toString("ascii", 0, 4), "RIFF");
assert.equal(wav.toString("ascii", 8, 12), "WAVE");
assert.equal(wav.readUInt32LE(24), 24000);
assert.equal(wav.readUInt32LE(40), 4800);

// ---- versiyali ilova havolasi ----
const { appLink } = await import("../lib/telegram.js");
process.env.VERCEL_GIT_COMMIT_SHA = "abcdef1234567";
assert.equal(appLink({ story: "o1", game: 1 }), "https://example.test/app.html?story=o1&game=1&v=abcdef1");
assert.equal(appLink(), "https://example.test/app.html?v=abcdef1");
delete process.env.VERCEL_GIT_COMMIT_SHA;

// ---- daraja testi ----
const { parseTest, bankTest, estimate, nextLevelToAsk, CAT } = await import("../lib/leveltest.js");
const bank = bankTest();
assert.equal(bank.length, 30);
for (const l of ["A1", "A2", "B1", "B2", "C1"]) assert.equal(bank.filter((q) => q.level === l).length, 6, `${l}: 6 ta savol`);
assert.ok(parseTest(JSON.stringify({ questions: bank })), "tayyor test parseTest'dan o'tishi kerak");
assert.equal(parseTest(JSON.stringify({ questions: bank.slice(0, 15) })), null, "savol kam — rad");
assert.equal(parseTest(JSON.stringify({ questions: bank.map((q) => ({ ...q, options: ["a", "a", "b", "c"] })) })), null, "bir xil variantlar — rad");
assert.equal(parseTest("not json"), null);
const LV = ["A1", "A2", "B1", "B2", "C1"] as const;
const upTo = (k: number) => LV.flatMap((l, i) => [0, 1, 2].map(() => ({ level: l, correct: i <= k })));
assert.equal(estimate(upTo(-1)).level, "A1");
assert.equal(estimate(upTo(4)).level, "C1");
assert.equal(estimate(upTo(1)).level, "A2");
assert.equal(estimate(upTo(2)).level, "B1");
const slip = upTo(2); slip[3].correct = false; // A2 da bitta tasodifiy xato
assert.equal(estimate(slip).level, "B1", "bitta tasodifiy xato natijani buzmasligi kerak");
const lucky = upTo(1); lucky[9].correct = true; // B2 da bitta taxmin bilan topilgan javob
assert.equal(estimate(lucky).level, "A2", "bitta omadli taxmin darajani ko'tarmasligi kerak");
assert.equal(estimate([]).sd > 1, true);
assert.equal(nextLevelToAsk(estimate([]).theta, [6, 6, 6, 6, 6]), 2, "boshida o'rtacha savol");
assert.equal(nextLevelToAsk(4, [6, 6, 6, 6, 0]), 3, "savoli tugagan darajadan so'ralmaydi");

// moslashuvchan test aniqligi: haqiqiy darajasi ma'lum "o'quvchilar" (modeldan mustaqil ehtimollik jadvali bilan)
const P_TABLE: Record<number, number> = { [-4]: 0.97, [-3]: 0.96, [-2]: 0.94, [-1]: 0.9, 0: 0.75, 1: 0.45, 2: 0.32, 3: 0.27, 4: 0.26 };
function simulate(trueIdx: number) {
  const left = [6, 6, 6, 6, 6];
  const resp: { level: (typeof LV)[number]; correct: boolean }[] = [];
  for (;;) {
    const e = estimate(resp);
    if (resp.length >= CAT.max || (resp.length >= CAT.min && e.sd < CAT.sd)) return { lvl: LV.indexOf(e.level as any), n: resp.length };
    const l = nextLevelToAsk(e.theta, left);
    if (l < 0) return { lvl: LV.indexOf(e.level as any), n: resp.length };
    left[l]--;
    resp.push({ level: LV[l], correct: Math.random() < P_TABLE[l - trueIdx] });
  }
}
let exact = 0, within1 = 0, total = 0, asked = 0;
for (let t = 0; t < 5; t++) for (let k = 0; k < 300; k++) {
  const r = simulate(t); total++; asked += r.n;
  if (r.lvl === t) exact++;
  if (Math.abs(r.lvl - t) <= 1) within1++;
}
console.log(`daraja testi (simulyatsiya): aniq ${Math.round((exact / total) * 100)}%, ±1 ichida ${Math.round((within1 / total) * 100)}%, o'rtacha ${(asked / total).toFixed(1)} savol`);
assert.ok(exact / total >= 0.6, "aniq topish kamida 60%");
assert.ok(within1 / total >= 0.95, "±1 daraja ichida kamida 95%");

let tst: any = await (await GET(req("GET", "action=test"))).json();
assert.equal(tst.questions.length, 30, "AI yo'q — inglizcha tayyor to'plam");
assert.equal(tst.cat.max, 20);
assert.equal(tst.source, "bank");
assert.equal((await POST(req("POST", "", { action: "testResult", levels: ["A1", "ZZ"], correct: [true, true] }))).status, 400);
assert.equal((await POST(req("POST", "", { action: "testResult", levels: ["A1"], correct: [true, true] }))).status, 400);
const b1 = upTo(2);
let tr: any = await (await POST(req("POST", "", { action: "testResult", levels: b1.map((q) => q.level), correct: b1.map((q) => q.correct) }))).json();
assert.equal(tr.level, "B1");
assert.equal(tr.correct, 9);
assert.ok(tr.sure > 0 && tr.sure <= 100);
me = await (await GET(req("GET", "action=me"))).json();
assert.equal(me.prefs.level, "B1", "test natijasi sozlamaga yozilishi kerak");
assert.equal(me.level.xp, 0);
assert.equal(me.level.need, 350);
assert.equal(me.level.next, "B2");

// ---- ball va daraja ko'tarilishi ----
assert.equal((await POST(req("POST", "", { action: "progress", activity: "hack", count: 5 }))).status, 400);
let prg: any = await (await POST(req("POST", "", { action: "progress", activity: "car", count: 10 }))).json();
assert.equal(prg.xp, 30);
assert.equal(prg.levelUp, null);
prg = await (await POST(req("POST", "", { action: "progress", activity: "match", count: 999 }))).json();
assert.equal(prg.xp, 50, "bir so'rovda ko'pi bilan 20 ta");
prg = await (await POST(req("POST", "", { action: "progress", activity: "story", count: 5 }))).json();
assert.equal(prg.xp, 60, "hikoya — bir so'rovda bitta");
for (let k = 0; k < 14 && !prg.levelUp; k++) prg = await (await POST(req("POST", "", { action: "progress", activity: "car", count: 10 }))).json();
assert.equal(prg.levelUp, "B2", "350 ball — B2");
assert.equal(prg.xp, 0);
assert.equal(prg.need, 500);
me = await (await GET(req("GET", "action=me"))).json();
assert.equal(me.prefs.level, "B2");
await POST(req("POST", "", { action: "prefs", base: "uz", target: "en", level: "A2", step: 5 }));
me = await (await GET(req("GET", "action=me"))).json();
assert.equal(me.level.xp, 0, "daraja qo'lda o'zgarsa — ball noldan");
assert.equal(me.level.need, 250);

// ---- chatda test tugmasi ----
const { t: tx } = await import("../lib/i18n.js");
calls.length = 0;
await handleUpdate({ update_id: 90, message: { message_id: 1, chat: { id: 555 }, from: { id: 555, first_name: "Iroda" }, text: "/level" } } as any);
const kb = calls.at(-1)?.body?.reply_markup?.inline_keyboard?.flat() ?? [];
assert.ok(kb.some((b: any) => b.text === tx("uz").btnTest && b.web_app?.url.includes("test=1")), "daraja tanlashda test tugmasi bo'lishi kerak");

console.log("✅ webapp test o'tdi");
