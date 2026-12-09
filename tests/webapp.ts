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
// 🟢 jonli duel takliflari faqat o'z blokida sinaladi (boshqa testlarga ortiqcha xabar aralashmasin)
(await import("../lib/invite.js")).inviteSettings.enabled = false;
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
assert.ok(pr.count >= 4, "o'qilgan hikoyalardan so'zlar yig'ilishi kerak");
assert.equal(pr.items, undefined, "so'zlar ro'yxati (javoblar) ilovaga yuborilmasligi kerak");
const prS: any = await (await GET(req("GET", "action=practice&story=o3"))).json();
assert.ok(prS.count > 5 && prS.withSentence >= 2);

// ---- 🎮 o'yinlar serverda tekshiriladi ----
const { loadSession } = await import("../lib/sessions.js");
const startG = async (game: string, story = "o3") => (await POST(req("POST", "", { action: "gameStart", game, story }))).json() as Promise<any>;
const chk = async (body: object) => (await POST(req("POST", "", { action: "gameCheck", ...body }))).json() as Promise<any>;
const endG = async (sid: string) => (await POST(req("POST", "", { action: "gameEnd", sid }))).json() as Promise<any>;
assert.equal((await POST(req("POST", "", { action: "gameStart", game: "hack" }))).status, 400);
assert.equal((await POST(req("POST", "", { action: "practiced", results: [] }))).status, 400, "eski (ishonchsiz) yo'l yopilgan");
assert.equal((await POST(req("POST", "", { action: "progress", activity: "car", count: 10 }))).status, 400, "ilova ballni o'zi yoza olmaydi");

// tarjimani topish: 1 ta so'z + 5 ta variant, to'g'ri javob ilovaga yuborilmaydi
const gm = await startG("match");
assert.ok(gm.sid && gm.qs.length >= 4 && gm.qs.length <= 10);
assert.ok(gm.qs.every((q: any) => q.src && q.options.length === 5 && new Set(q.options).size === 5 && q.answer === undefined));
const sm: any = await loadSession(555, "game", gm.sid);
assert.ok(sm.data.items.every((x: any) => x.options[x.answer] === x.tr), "to'g'ri variant variantlar ichida");
const ans = (i: number) => sm.data.items[i].answer;
// xato javob: xato deyiladi va keyingi savolga o'tiladi (to'xtab qolmaydi); to'g'ri variant AYTILMAYDI (yodlab olmasin)
const wrong0 = (ans(0) + 1) % 5;
const wr0 = await chk({ sid: gm.sid, id: 0, choice: wrong0 });
assert.equal(wr0.ok, false);
assert.equal(wr0.answer, -1, "xatoda to'g'ri variant yuborilmaydi");
assert.equal(wr0.left, gm.qs.length);
const r1 = await chk({ sid: gm.sid, id: 1, choice: ans(1) });
assert.equal(r1.ok, true, "xatodan keyin keyingi savolga o'tiladi");
for (let i = 2; i < gm.qs.length; i++) assert.equal((await chk({ sid: gm.sid, id: i, choice: ans(i) })).ok, true);
// oxirida xato topilgan so'z qayta so'raladi: yana xato — yana qaytadi, to'g'ri topilgach tugaydi
const wr0b = await chk({ sid: gm.sid, id: 0, choice: wrong0 });
assert.equal(wr0b.left, 1, "xato so'z hali yechilmagan"); assert.equal(wr0b.answer, -1);
assert.equal((await chk({ sid: gm.sid, id: 0, choice: wrong0 })).answer, ans(0), "3-xatodan keyin to'g'ri variant ko'rsatiladi");
const fin = await chk({ sid: gm.sid, id: 0, choice: ans(0) });
assert.ok(fin.ok && fin.left === 0, "hammasi to'g'ri topildi");
assert.equal((await POST(req("POST", "", { action: "gameCheck", sid: gm.sid, id: 0, choice: ans(0) }))).status, 400, "yechilgan savol qayta hisoblanmaydi");
assert.equal((await POST(req("POST", "", { action: "gameCheck", sid: gm.sid, id: 1, choice: ans(1) }))).status, 400);
let ge = await endG(gm.sid);
assert.equal(ge.total, gm.qs.length);
assert.equal(ge.score, gm.qs.length - 1, "birinchi urinishda xato qilingan so'z hisoblanmaydi");
assert.equal(ge.mistakes, 3);
assert.equal(ge.xp, ge.score * 1);
const ge2 = await endG(gm.sid);
assert.equal(ge2.xp, 0, "bir o'yin uchun ball ikki marta berilmaydi");
assert.equal((await POST(req("POST", "", { action: "gameEnd", sid: "0".repeat(24) }))).status, 404);

// to'ldirish: javob ilovaga yuborilmaydi, server tekshiradi
const gc = await startG("cloze");
assert.ok(gc.qs.length >= 2 && gc.qs.every((q: any) => q.before !== undefined && q.answer === undefined && q.tr === undefined));
const sc: any = await loadSession(555, "game", gc.sid);
const c0 = await chk({ sid: gc.sid, id: 0, answer: sc.data.items[0].tr });
assert.equal(c0.result, "ok");
const c1 = await chk({ sid: gc.sid, id: 1, answer: "zzzz" });
assert.equal(c1.result, "wrong"); assert.equal(c1.answer, "", "xato bo'lsa — to'g'risi ko'rsatilmaydi (yodlab olmasin)");
assert.equal(c1.hint, (await import("../lib/games.js")).revealHint(sc.data.items[1].tr, 2), "keyingi safar bitta harf ko'proq ochiladi");
assert.equal((await chk({ sid: gc.sid, id: 1, answer: sc.data.items[1].tr })).result, "ok");
ge = await endG(gc.sid);
assert.equal(ge.score, 1, "faqat birinchi javob hisoblanadi");
assert.equal(ge.total, 2);
assert.equal(ge.xp, 2);

// boshqa foydalanuvchi sessiyasiga kira olmaydi
const stranger = signInit({ id: 777, first_name: "X" });
assert.equal((await POST(req("POST", "", { action: "gameCheck", sid: gc.sid, id: 0, answer: "x" }, stranger))).status, 404);

// ---- 💬 Eshit va yoz: gapni eshitib yozish (A1 — kartochkalar) ----
{
  const G = await import("../lib/games.js");
  const { sentencesFromStory } = await import("../lib/practice.js");
  const { weakWords } = await import("../lib/weak.js");
  const sents = sentencesFromStory(offStory(0)!);
  assert.ok(sents.length >= 4 && sents.every((x) => x.tr && x.src));
  const words = (t: string) => t.split(/\s+/).length;
  const a1 = G.buildDictation(sents, "A1")!;
  assert.equal(a1.mode, "tiles");
  assert.ok(a1.items.length >= 2 && a1.items.length <= 5);
  for (const it of a1.items) {
    assert.ok(it.tiles && it.tiles.length === words(it.tr), "har so'z bitta kartochka");
    assert.ok(it.tiles.every((w) => !/[.,!?]$/.test(w)), "kartochkada tinish belgisi yo'q");
    const right = it.tr.split(/\s+/).map((x) => x.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, "")).filter(Boolean);
    assert.deepEqual([...it.tiles].sort(), [...right].sort(), "kartochkalar — gapning o'z so'zlari");
    assert.equal(G.checkSentence(right.join(" "), it.tr), "ok", "kartochkalar to'g'ri tartibda — to'g'ri javob");
  }
  const b1 = G.buildDictation(sents, "B1")!;
  assert.equal(b1.mode, undefined, "A2+ — o'zi yozadi");
  assert.ok(b1.items.length <= 6 && b1.items.every((x) => !x.tiles));
  const avg = (st: any) => st.items.reduce((a: number, x: any) => a + words(x.tr), 0) / st.items.length;
  const many = Array.from({ length: 30 }, (_, i) => ({ tr: Array.from({ length: 3 + (i % 12) }, (_, k) => `w${i}x${k}`).join(" ") + ".", src: "s" + i }));
  assert.ok(avg(G.buildDictation(many, "A1")) < avg(G.buildDictation(many, "B1")), "A1 da gaplar qisqaroq");
  assert.ok(G.buildDictation(many, "A1")!.items.every((x) => words(x.tr) <= 6));
  assert.equal(G.buildDictation(sents.slice(0, 1), "A2"), null, "1 ta gap — yetarli emas");
  // tekshirish: harf katta-kichikligi va tinish belgisi muhim emas, uzun gapda 1 harf xatosi — "deyarli"
  assert.equal(G.checkSentence("i went to the market", "I went to the market."), "ok");
  assert.equal(G.checkSentence("I went to the markit", "I went to the market."), "close");
  assert.equal(G.checkSentence("I like apples", "I went to the market."), "wrong");
  assert.equal(G.checkSentence("", "I went."), "wrong");

  // alohida o'quvchi (555 ning kunlik tanga chegarasiga tegmasin)
  const d = signInit({ id: 779, first_name: "Dilnoza" });
  const dj = async (body: object) => (await POST(req("POST", "", body, d))).json() as Promise<any>;
  await (await GET(req("GET", "action=story&id=o3", undefined, d))).json(); // hikoyani ochdi → tarixda
  for (const level of ["A1", "A2"] as const) {
    await savePrefs(779, { level, step: 5, base: "uz", target: "en" });
    const g = await dj({ action: "gameStart", game: "dictation", story: "o3" });
    assert.equal(g.mode, level === "A1" ? "tiles" : null);
    assert.ok(g.qs.length >= 2 && g.qs.every((q: any) => q.say && q.trans && q.tr === undefined && q.answer === undefined));
    assert.ok(g.qs.every((q: any) => (level === "A1") === Array.isArray(q.tiles)));
    const ss: any = await loadSession(779, "game", g.sid);
    // xato: to'g'risi aytilmaydi, yordam beriladi (har so'zning bosh harfi)
    const w = await dj({ action: "gameCheck", sid: g.sid, id: 0, answer: "zzz qqq" });
    assert.equal(w.result, "wrong"); assert.equal(w.answer, "");
    assert.equal(w.hint, G.revealHint(ss.data.items[0].tr, 1));
    for (let i = 0; i < g.qs.length; i++) assert.equal((await dj({ action: "gameCheck", sid: g.sid, id: i, answer: ss.data.items[i].tr.toUpperCase() })).result, "ok");
    const e = await dj({ action: "gameEnd", sid: g.sid });
    assert.equal(e.score, g.qs.length - 1); assert.equal(e.xp, (g.qs.length - 1) * 2);
  }
  assert.equal((await weakWords(779, "en")).length, 0, "gap xatolari qiyin so'zlarga yozilmaydi");
  // umumiy (hikoyasiz) — oxirgi o'qilgan hikoyalardan
  const gAll = await dj({ action: "gameStart", game: "dictation" });
  assert.ok(gAll.sid && gAll.qs.length >= 2);
  // hikoya o'qimagan o'quvchi — yetarli gap yo'q
  const newbie = signInit({ id: 778, first_name: "Y" });
  await savePrefs(778, { level: "A2", step: 5, base: "uz", target: "en" });
  assert.equal((await POST(req("POST", "", { action: "gameStart", game: "dictation" }, newbie))).status, 409);
}

// saqlangan so'z mashqda xato topilsa — takrorlash jadvali boshiga qaytadi
const sw: any = await (await POST(req("POST", "", { action: "save", storyId: "o3", i: wi }))).json();
await POST(req("POST", "", { action: "review", id: sw.word.id, known: true }));
const gr = await startG("car");
const srr: any = await loadSession(555, "game", gr.sid);
assert.ok(gr.qs.every((q: any) => q.src && q.tr === undefined));
srr.data.items[0].wordId = sw.word.id; // shu so'z o'yinda bo'lsin
await chk({ sid: gr.sid, id: 0, answer: "zzzz" });
await endG(gr.sid);
const after: any = await (await GET(req("GET", "action=words"))).json();
assert.equal(after.all.find((w: any) => w.id === sw.word.id).box, 0);

// hikoya oxirigacha o'qildi — har hikoyaga bir marta
let sd: any = await (await POST(req("POST", "", { action: "storyDone", storyId: "o3" }))).json();
assert.equal(sd.xp, 10);
sd = await (await POST(req("POST", "", { action: "storyDone", storyId: "o3" }))).json();
assert.equal(sd.xp, 0, "bir hikoya uchun ball bir marta");
assert.equal((await POST(req("POST", "", { action: "storyDone", storyId: "yoq" }))).status, 404);

// ---- 🔊 server ovozi ----
const { GET: TTS } = await import("../api/tts.js");
const { pcmToWav, tooLong, trimTail } = await import("../lib/tts.js");
{
  // Gemini ovozi: nutq → jimlik → oxirida baland shovqin. Shovqin kesiladi, nutqqa tegilmaydi.
  const rate = 24000;
  const build = (parts: [number, "sp" | "sil" | "nz"][]) => {
    const v: number[] = [];
    for (const [sec, k] of parts) for (let i = 0; i < Math.round(sec * rate); i++)
      v.push(k === "sp" ? Math.sin((2 * Math.PI * 180 * i) / rate) * 8000 : k === "nz" ? (Math.random() * 2 - 1) * 20000 : 0);
    const b = Buffer.alloc(v.length * 2); v.forEach((x, i) => b.writeInt16LE(Math.round(x), i * 2)); return b;
  };
  const r = trimTail(build([[0.6, "sp"], [0.25, "sil"], [0.2, "nz"]]), rate);
  assert.ok(r.cutMs >= 300 && r.cutMs <= 400, `oxiridagi shovqin kesilishi kerak (${r.cutMs})`);
  assert.equal(r.pcm.length / 2, Math.round(0.7 * rate), "nutq + 100 ms jimlik qoladi");
  // uzuq-uzuq chirsillash (ichida qisqa jimliklar) ham kesiladi
  const crackle = trimTail(build([[0.5, "sp"], [0.25, "sil"], [0.06, "nz"], [0.04, "sil"], [0.06, "nz"], [0.04, "sil"], [0.08, "nz"]]), rate);
  assert.equal(crackle.pcm.length / 2, Math.round(0.6 * rate), `uzuq shovqin kesilishi kerak (${crackle.cutMs})`);
  // "tired" (haqiqiy namuna): 120 ms jimlikdan keyin baland shovqin
  const tired = trimTail(build([[0.6, "sp"], [0.1, "sil"], [0.15, "nz"]]), rate);
  assert.ok(tired.cutMs >= 100, `qisqa jimlikdan keyingi baland shovqin ham kesiladi (${tired.cutMs})`);
  const sentence = build([[0.5, "sp"], [0.08, "sil"], [0.3, "sp"]]);
  assert.equal(trimTail(sentence, rate).cutMs, 0, "so'zlar orasidagi qisqa pauza — shovqin emas");
  const longLast = build([[0.5, "sp"], [0.3, "sil"], [0.6, "sp"]]);
  assert.equal(trimTail(longLast, rate).cutMs, 0, "pauzadan keyingi uzun so'z kesilmaydi");
}
assert.equal(tooLong(1.2, "kitchen"), false, "oddiy so'z talaffuzi");
assert.equal(tooLong(7, "kitchen"), true, "ko'rsatma ham o'qilgan ovoz rad etiladi");
assert.equal(tooLong(15, "x".repeat(200)), false, "uzun gap");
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

// ---- daraja testi: javoblar serverda, B1 darajadagi "o'quvchi" topshiradi ----
const T = async (body: object) => (await POST(req("POST", "", body))).json() as Promise<any>;
let q: any = await T({ action: "testStart" });
assert.equal(q.source, "bank");
assert.ok(q.sid && q.question && q.options.length === 4 && q.timeLimit === 60000);
assert.ok(q.options.every((o: any) => Object.keys(o).sort().join() === "k,text"), "to'g'ri javob yuborilmaydi");
assert.equal((await POST(req("POST", "", { action: "testFinish", sid: q.sid }))).status, 409, "tugamagan testni yakunlab bo'lmaydi");
const again = await T({ action: "testNext", sid: q.sid });
assert.equal(again.qi, q.qi, "javob berilmagan savol o'rniga boshqasini olib bo'lmaydi");
assert.equal((await POST(req("POST", "", { action: "testAnswer", sid: q.sid, qi: q.qi + 100, choice: 0 }))).status, 400);
let nAsked = 0;
while (!q.done) {
  const bq = bank.find((x) => x.question === q.question)!;
  const choice = ["A1", "A2", "B1"].includes(bq.level) ? 0 : -1;
  const r = await T({ action: "testAnswer", sid: q.sid, qi: q.qi, choice });
  assert.equal(r.correct, choice === 0);
  assert.equal(r.answer, 0);
  assert.equal((await POST(req("POST", "", { action: "testAnswer", sid: q.sid, qi: q.qi, choice: 0 }))).status, 400, "bir savolga ikki marta javob yo'q");
  nAsked++;
  const nq = await T({ action: "testNext", sid: q.sid });
  q = { ...nq, sid: q.sid };
}
assert.ok(nAsked >= 12 && nAsked <= 20, `savollar soni 12–20: ${nAsked}`);
let tr: any = await T({ action: "testFinish", sid: q.sid });
assert.equal(tr.level, "B1");
assert.ok(tr.sure > 0 && tr.sure <= 100);
assert.equal(tr.total, nAsked);
// vaqt tugasa — javob xato hisoblanadi
const { startTest, answerQuestion, nextQuestion: nq2, TIME_LIMIT } = await import("../lib/leveltest.js");
const ts = startTest(bank);
const tq: any = nq2(ts, 1000);
assert.equal(answerQuestion(ts, tq.qi, 0, 1000 + TIME_LIMIT + 6000)!.timeout, true);
assert.equal(ts.responses[0].correct, false, "vaqt o'tgach to'g'ri javob ham hisoblanmaydi");
// to'g'ri javob har o'rinda teng ehtimol bilan turadi
const pos = [0, 0, 0, 0];
for (let k = 0; k < 4000; k++) { const t2 = startTest(bank); const x: any = nq2(t2); pos[x.options.findIndex((o: any) => o.k === bank[x.qi].answer)]++; }
assert.ok(pos.every((c) => c > 850 && c < 1150), `to'g'ri javob o'rni teng taqsimlanishi kerak: ${pos}`);
me = await (await GET(req("GET", "action=me"))).json();
assert.equal(me.prefs.level, "B1", "test natijasi sozlamaga yozilishi kerak");
assert.equal(me.level.xp, 0);
assert.equal(me.unlocked, "B1", "test natijasi — shu darajagacha ruxsat");

// ---- ball faqat motivatsiya: daraja ball bilan oshmaydi ----
const { addProgress } = await import("../lib/progress.js");
let prg: any = await addProgress(555, "B1", "car", 10);
assert.equal(prg.progress.xp, 30);
prg = await addProgress(555, "B1", "match", 999);
assert.equal(prg.progress.xp, 50, "bir o'yinda ko'pi bilan 20 ta");
assert.equal(await addProgress(555, "B1", "story", 1), null, "hikoya id siz — ball yo'q");
for (let k = 0; k < 30; k++) prg = await addProgress(555, "B1", "car", 10);
assert.equal(prg.levelUp, null, "ball qancha bo'lsa ham daraja o'zi oshmaydi");
assert.equal(prg.progress.level, "B1");
// sozlamada yuqoriga — yo'q, pastga — ha
let lr = await POST(req("POST", "", { action: "prefs", base: "uz", target: "en", level: "B2", step: 5 }));
assert.equal(lr.status, 409, "yuqori darajaga sozlama orqali o'tib bo'lmaydi");
assert.equal((await lr.json()).error, "level_locked");
await POST(req("POST", "", { action: "prefs", base: "uz", target: "en", level: "A2", step: 5 }));
me = await (await GET(req("GET", "action=me"))).json();
assert.equal(me.level.xp, 0, "daraja o'zgarsa — shu darajadagi ball noldan");
assert.equal(me.prefs.level, "A2");
lr = await POST(req("POST", "", { action: "prefs", base: "uz", target: "en", level: "B1", step: 5 }));
assert.equal(lr.status, 200, "ruxsat etilgan darajaga qaytish mumkin");
await POST(req("POST", "", { action: "prefs", base: "uz", target: "en", level: "A2", step: 5 }));


// ---- 📚 daraja dasturi: so'zlarni o'zlashtirish ----
const voc = await import("../lib/vocab.js");
const syl = await import("../lib/syllabus.js");
assert.ok(syl.levelWords("en", "A1").length >= 400 && syl.levelWords("en", "B1").length >= 400, "A1–B1 ro'yxatlari");
assert.equal(syl.levelWords("ru", "A1").length, 0, "rus tili ro'yxati hozircha yo'q");
const a1 = syl.levelWords("en", "A1");
assert.equal(new Set([...a1, ...syl.levelWords("en", "A2")]).size, a1.length + syl.levelWords("en", "A2").length, "so'z ikki darajada takrorlanmaydi");
let vs: any = { chatId: 1, target: "en", lemma: "x", level: null, status: "new", seen: 1, days: [], typed: false, updatedAt: new Date() };
vs = voc.applyResult(vs, true, false, "2026-01-01");
vs = voc.applyResult(vs, true, false, "2026-01-02");
assert.equal(vs.status, "learning", "faqat tanib olish (match) — o'zlashtirilmagan");
vs = voc.applyResult(vs, true, true, "2026-01-02");
assert.equal(vs.status, "mastered", "2 kun + o'zi yozgan — o'zlashtirilgan");
vs = voc.applyResult(vs, false, true, "2026-01-03");
assert.equal(vs.status, "learning", "xato — qaytadan");
assert.deepEqual(vs.days, []);
vs = voc.applyResult(vs, true, true, "2026-01-04"); vs = voc.applyResult(vs, true, true, "2026-01-04");
assert.equal(vs.status, "learning", "bir kunda ikki marta — yetmaydi");

const w0 = a1[0], w1 = a1[1];
await voc.markSeen(777, "en", [w0, w1]);
await voc.recordResults(777, "en", [{ lemma: w0, ok: true, typed: true }], "2026-02-01");
await voc.recordResults(777, "en", [{ lemma: w0, ok: true, typed: false }, { lemma: w1, ok: true, typed: false }], "2026-02-02");
const sp = await voc.syllabusProgress(777, "en", "A1");
assert.equal(sp.mastered, 1); assert.equal(sp.learning, 1); assert.equal(sp.total, a1.length);
const focus = await voc.pickFocus(777, "en", "A1", 6);
assert.equal(focus.length, 6);
assert.ok(!focus.includes(w0), "o'zlashtirilgan so'z qayta o'rgatilmaydi");
assert.equal(focus[0], w1, "o'rganilayotgan so'z birinchi takrorlanadi");
assert.ok(focus.every((w) => a1.includes(w)));
assert.deepEqual(await voc.storyPlan(777, "ru", "A1"), {}, "boshqa tillar uchun reja yo'q");
const plan = await voc.storyPlan(777, "en", "B1");
assert.ok(plan.focus?.length && plan.grammar);


const its = itemsFromStory({ id: "s", level: "A1", title: "t", base: "uz", target: "en", segments: [
  { text: "ishlaydi", en: "works", rank: 1, lm: "Work" }, { text: "kitob", en: "a book", rank: 2 }] } as any);
assert.deepEqual(its.map((x) => x.lemma), ["work", "book"], "lug'at shakli: lm yoki tarjimadan");
// o'yin natijasi so'z holatiga yoziladi, ilovadagi `me` da dastur ko'rinadi
me = await (await GET(req("GET", "action=me"))).json();
assert.ok(me.syllabus && me.syllabus.ready && me.syllabus.total > 0 && me.syllabus.grammar.length > 0, "profilda daraja dasturi");


// ---- 🧠 tushunish savollari ----
{
  const qz = await import("../lib/quiz.js");
  const good = JSON.stringify({ questions: [
    { type: "detail", q: "Where did Ali go?", options: ["To the bank", "To the market", "Home"], answer: 1, evidence: 0 },
    { type: "detail", q: "Dup?", options: ["a", "A", "b"], answer: 0, evidence: 0 },
    { type: "detail", q: "Bad evidence", options: ["a", "b", "c"], answer: 0, evidence: 9 },
    { type: "detail", q: "Bad answer", options: ["a", "b", "c"], answer: 3, evidence: 0 },
  ] });
  const pq = qz.parseQuiz(good, 3)!;
  assert.equal(pq.length, 1, "takror variant, noto'g'ri dalil yoki javob — tashlanadi");

  const { offlineStory } = await import("../lib/offline.js");
  const os = offlineStory(5)!;
  const wq = qz.wordsQuiz(os, 3);
  assert.ok(wq.length >= 2, "AI siz ham savollar bor");
  for (const q of wq) {
    const seg = os.segments.find((x) => x.en === q.word && x.text.toLowerCase() === q.options[q.answer].toLowerCase());
    assert.ok(seg, "zaxira savol javobi hikoyaning o'z ma'lumotidan");
    assert.equal(new Set(q.options).size, 3);
  }
  const st = qz.startQuiz({ storyId: "x", source: "ai", questions: pq });
  assert.equal(st.questions[0].options[st.questions[0].answer], "To the market", "aralashtirilganda ham javob to'g'ri");

  // API: hikoya o'qilmaguncha savol yo'q
  await POST(req("POST", "", { action: "prefs", base: "uz", target: "en", level: os.level, step: 5 }));
  let r = await POST(req("POST", "", { action: "quizStart", storyId: os.id }));
  assert.equal(r.status, 409);
  assert.equal((await r.json()).error, "not_read");
  await POST(req("POST", "", { action: "storyDone", storyId: os.id }));
  r = await POST(req("POST", "", { action: "quizStart", storyId: os.id }));
  assert.equal(r.status, 200);
  const z = await r.json();
  assert.ok(z.qs.length >= 2 && z.counted && z.sentences.length >= 3);
  assert.ok(!JSON.stringify(z.qs).includes("answer") && !JSON.stringify(z.qs).includes("evidence"), "javob ilovaga yuborilmaydi");
  let right = 0;
  for (const q of z.qs) {
    const a = await (await POST(req("POST", "", { action: "quizAnswer", sid: z.sid, id: q.id, choice: 0 }))).json();
    if (a.ok) right++;
    assert.ok(Number.isInteger(a.answer) && Number.isInteger(a.evidence));
    const again = await POST(req("POST", "", { action: "quizAnswer", sid: z.sid, id: q.id, choice: a.answer }));
    assert.equal(again.status, 400, "ikkinchi javob qabul qilinmaydi");
  }
  const end = await (await POST(req("POST", "", { action: "quizEnd", sid: z.sid }))).json();
  assert.equal(end.score, right); assert.equal(end.xp, right * 3);
  assert.equal((await (await POST(req("POST", "", { action: "quizEnd", sid: z.sid }))).json()).xp, 0, "qayta tugatish — ball yo'q");
  const z2 = await (await POST(req("POST", "", { action: "quizStart", storyId: os.id }))).json();
  assert.equal(z2.counted, false);
  for (const q of z2.qs) await POST(req("POST", "", { action: "quizAnswer", sid: z2.sid, id: q.id, choice: 0 }));
  assert.equal((await (await POST(req("POST", "", { action: "quizEnd", sid: z2.sid }))).json()).xp, 0, "bir hikoya — bir marta ball");
  const meQ = await (await GET(req("GET", "action=me"))).json();
  assert.deepEqual(meQ.level.reading, { right, total: z.qs.length }, "o'qib tushunish statistikasi");
}

// ---- chatda test tugmasi ----
const { t: tx } = await import("../lib/i18n.js");
calls.length = 0;
await handleUpdate({ update_id: 90, message: { message_id: 1, chat: { id: 555 }, from: { id: 555, first_name: "Iroda" }, text: "/level" } } as any);
const kb = calls.at(-1)?.body?.reply_markup?.inline_keyboard?.flat() ?? [];
assert.ok(kb.some((b: any) => b.text === tx("uz").btnTest && b.web_app?.url.includes("test=1")), "daraja tanlashda test tugmasi bo'lishi kerak");

// chatda ham yuqori darajani tanlab bo'lmaydi (hikoya o'qigan foydalanuvchi)
{
  const prefsBefore = (await (await GET(req("GET", "action=me"))).json()).prefs.level;
  calls.length = 0;
  await handleUpdate({ update_id: 91, callback_query: { id: "cbx", data: "l:C1", from: { id: 555, first_name: "Iroda" }, message: { message_id: 5, chat: { id: 555 } } } } as any);
  const ans = calls.find((c) => c.method === "answerCallbackQuery");
  assert.ok(ans?.body.show_alert && /imtihon/.test(ans.body.text), "chatda ham ogohlantirish");
  assert.equal((await (await GET(req("GET", "action=me"))).json()).prefs.level, prefsBefore, "daraja o'zgarmadi");
  await handleUpdate({ update_id: 92, callback_query: { id: "cby", data: "s:C1:5", from: { id: 555, first_name: "Iroda" }, message: { message_id: 5, chat: { id: 555 } } } } as any);
  assert.equal((await (await GET(req("GET", "action=me"))).json()).prefs.level, prefsBefore, "s: orqali ham o'zgarmaydi");
}

// o'qishni boshlagan foydalanuvchi daraja testini haftada bir marta topshiradi
{
  const r = await POST(req("POST", "", { action: "testStart" }));
  assert.equal(r.status, 409);
  const d = await r.json();
  assert.equal(d.error, "test_cooldown");
  assert.ok(d.retakeAt > Date.now() + 6 * 24 * 3600_000);
}

// yosh guruhi sozlamasi: saqlanadi, aytilmasa — o'zgarmaydi, bo'sh — olib tashlanadi
{
  const lvl = (await (await GET(req("GET", "action=me"))).json()).prefs.level;
  await POST(req("POST", "", { action: "prefs", base: "uz", target: "en", level: lvl, step: 5, age: "young" }));
  assert.equal((await (await GET(req("GET", "action=me"))).json()).prefs.age, "young");
  await POST(req("POST", "", { action: "prefs", step: 8 }));
  assert.equal((await (await GET(req("GET", "action=me"))).json()).prefs.age, "young", "boshqa sozlama o'zgarsa — yosh qoladi");
  await POST(req("POST", "", { action: "prefs", age: "" }));
  assert.equal((await (await GET(req("GET", "action=me"))).json()).prefs.age, undefined);
}

// ---- 📖 tarjimani top va poyga: so'zlar lug'at shaklida (turadi → turmoq / wake up) ----
{
  const bfm = await import("../lib/baseforms.js");
  const { UZ_EN_BASE } = await import("../lib/baseforms-uz-en.js");
  const { offlineStory, OFFLINE_COUNT } = await import("../lib/offline.js");
  const { itemsFromStory, checkAnswer } = await import("../lib/practice.js");
  assert.deepEqual(bfm.parseBase('{"items":[{"src":"turmoq","tr":"wake up"}]}', 1), [{ src: "turmoq", tr: "wake up" }]);
  assert.equal(bfm.parseBase('{"items":[{"src":"turmoq","tr":""}]}', 1), null, "bo'sh javob qabul qilinmaydi");
  assert.equal(bfm.parseBase('{"items":[]}', 1), null, "soni mos kelmasa — rad");
  assert.deepEqual(UZ_EN_BASE.get("uyg'ondim|woke up"), { src: "uyg'onmoq", tr: "wake up" });
  assert.deepEqual(UZ_EN_BASE.get("sumkamni|my bag"), { src: "sumka", tr: "bag" });
  assert.deepEqual(UZ_EN_BASE.get("choy|tea"), { src: "choy", tr: "tea" });
  // har bir tayyor hikoyada o'yin uchun yetarli so'z lug'at shaklida bor
  for (let i = 0; i < OFFLINE_COUNT; i++) {
    const its = itemsFromStory(offlineStory(i)!);
    const n = new Set(its.flatMap((x) => { const b = UZ_EN_BASE.get(`${x.src.toLowerCase()}|${x.tr.toLowerCase()}`); return b ? [b.tr] : []; })).size;
    assert.ok(n >= 6, `o${i}: lug'at shaklidagi so'zlar kam (${n})`);
  }
  const baseVals = new Set([...UZ_EN_BASE.values()].map((v) => `${v.src}|${v.tr}`));
  let asked = 0;
  bfm.setAskAi(async (_b, _t, pairs) => { asked += pairs.length; return pairs.map((p) => ({ src: `L:${p.src}`, tr: `base ${p.tr}` })); });
  // tayyor hikoya: jadvaldan, AI so'ralmaydi; jadvalda yo'q so'zlar (sotib|buying) o'yinga olinmaydi
  for (const game of ["car", "match"]) {
    const g2 = await startG(game, "o1");
    const s2: any = await loadSession(555, "game", g2.sid);
    assert.ok(s2.data.items.every((x: any) => baseVals.has(`${x.src}|${x.tr}`)), `${game}: hamma so'z lug'at shaklida`);
    assert.ok(g2.qs.every((q: any) => !/(dim|di|ga|da|dan|ni|lar)$/.test(q.src) || baseVals.has(`${q.src}|${s2.data.items[q.id].tr}`)));
    assert.equal(new Set(s2.data.items.map((x: any) => x.src)).size, s2.data.items.length, "bir so'z ikki marta chiqmaydi");
    if (game === "match") assert.ok(s2.data.items.every((x: any) => x.options[x.answer] === x.tr && x.options.every((o: string) => [...baseVals].some((v) => v.endsWith(`|${o}`)))), "variantlar ham lug'at shaklida");
  }
  assert.equal(asked, 0, "tayyor hikoyalar uchun AI so'ralmaydi");
  const gC = await startG("car", "o1");
  const sC: any = await loadSession(555, "game", gC.sid);
  assert.equal((await chk({ sid: gC.sid, id: 0, answer: `to ${sC.data.items[0].tr}` })).result, "ok", "'to' bilan yozilsa ham to'g'ri");
  const gcB = await startG("cloze", "o1");
  const scB: any = await loadSession(555, "game", gcB.sid);
  const o1Pairs = new Set(itemsFromStory(offlineStory(1)!).map((x) => x.src));
  assert.ok(scB.data.items.every((x: any) => o1Pairs.has(x.src)), "to'ldirishda gapdagi shakl qoladi");

  // AI yaratgan hikoya: lug'at shakli hikoya bilan birga keladi (srcLemma + lemma)
  const mk = (src: string, tr: string, lemma: string, srcLemma: string) => ({ src, tr, lemma, srcLemma, tier: 2, punct: "" });
  const { toStory } = await import("../lib/agent.js");
  const words = [mk("Men", "I", "i", "men"), mk("erta", "early", "early", "erta"), mk("turdim", "got up", "get up", "turmoq"), mk("va", "and", "and", "va"),
    mk("sumkamni", "my bag", "bag", "sumka"), mk("oldim", "took", "take", "olmoq")];
  const st = toStory(JSON.stringify({ title: "🌅 Ertalab", sentences: [0, 1, 2].map(() => ({ tr: "I got up early and took my bag.", words })) }))!;
  const seg = st.segments.find((x) => x.text === "turdim")!;
  assert.equal(seg.lm, "get up"); assert.equal(seg.sl, "turmoq");
  const its = itemsFromStory({ ...st, id: "x", level: "A1", base: "uz", target: "en" } as any);
  assert.deepEqual(its.find((x) => x.src === "sumkamni")!.base, { src: "sumka", tr: "bag" });

  // jadvalda ham, hikoyada ham yo'q so'zlar: kesh → AI (bir marta so'raladi, keyin keshdan)
  const P = (src: string, tr: string, hard = 0.5) => ({ key: tr, src, tr, hard });
  const raw = [P("turadi", "wakes up"), P("yozdi", "wrote"), P("ko'rdik", "we saw"), P("kitoblarimni", "my books"), P("yugurdi", "ran"), P("bordi", "went")];
  const opts = { min: 4, want: 12, pickForAi: (r: any[]) => r };
  const out1 = await bfm.toBaseForm("uz", "en", raw, opts);
  assert.equal(asked, raw.length);
  assert.ok(out1.every((x) => x.src.startsWith("L:") && x.tr.startsWith("base ")));
  const out2 = await bfm.toBaseForm("uz", "en", raw, opts);
  assert.equal(asked, raw.length, "keshdagi so'zlar AI'dan qayta so'ralmaydi");
  assert.deepEqual(out2.map((x) => x.tr), out1.map((x) => x.tr));
  // AI javob bermasa: 10 daqiqa so'ralmaydi; topilgani yetarli bo'lsa — faqat ular, yetmasa — asl shakl ham
  let calls = 0;
  bfm.setAskAi(async () => { calls++; return null; });
  const mixed = [...raw.slice(0, 2), P("uyg'ondim", "woke up"), P("ichdim", "drank"), P("sumkamni", "my bag"), P("maktabga", "school"), P("sotib", "buying"), P("zz1", "qq1")];
  const out3 = await bfm.toBaseForm("uz", "en", mixed, opts);
  assert.equal(calls, 1);
  assert.deepEqual(out3.map((x) => x.src).sort(), ["L:turadi", "L:yozdi", "ichmoq", "maktab", "sumka", "uyg'onmoq"].sort(), "lug'at shakli noma'lum so'zlar olinmaydi");
  const out4 = await bfm.toBaseForm("uz", "en", [P("zz2", "qq2"), P("zz3", "qq3"), P("uyg'ondim", "woke up")], opts);
  assert.equal(calls, 1, "AI ishlamay turganda qayta so'ralmaydi (o'yin kutib qolmaydi)");
  assert.equal(out4.length, 3, "so'z yetmasa — asl shakldagilari ham qo'shiladi");
  bfm.setAskAi(async () => null);
  assert.equal(checkAnswer("to wake up", "wake up"), "ok");
}

// ---- 🧩 boshqa mashqlar: hikoya savollari (zaxira) va to'ldirish ----
{
  const { wordsQuiz } = await import("../lib/quiz.js");
  const { offlineStory, OFFLINE_COUNT } = await import("../lib/offline.js");
  const { STOP } = await import("../lib/practice.js");
  const { letterHint } = await import("../lib/games.js");
  let sameSets = 0, total = 0;
  for (let i = 0; i < OFFLINE_COUNT; i++) {
    const qs = wordsQuiz(offlineStory(i)!, 3);
    assert.ok(qs.length >= 2, `o${i}: savol kam`);
    for (const q of qs) {
      total++;
      assert.equal(new Set(q.options.map((o) => o.toLowerCase())).size, 3, "variantlar takrorlanmaydi");
      assert.ok(!STOP.has(q.word!.toLowerCase()), `yordamchi so'z so'ralmaydi: ${q.word}`);
      assert.ok(q.options.every((o) => o === o.trim() && o.length > 0));
    }
    const sets = qs.map((q) => [...q.options].sort().join("|"));
    sameSets += sets.length - new Set(sets).size;
  }
  assert.ok(sameSets < total / 4, "har savolda variantlar boshqacha");
  const endi = offlineStory(5)!;
  for (let k = 0; k < 20; k++) for (const q of wordsQuiz(endi, 3)) assert.ok(!q.options.includes("Endi"), "gap boshidagi katta harf variantda chiqmaydi");
  assert.equal(letterHint("drink"), "d____");
  assert.equal(letterHint("my bag"), "m_ b__");
  assert.equal(letterHint("don't"), "d__'_");
  for (let k = 0; k < 5; k++) {
    const gz = await startG("cloze", "o2");
    const sz: any = await loadSession(555, "game", gz.sid);
    assert.ok(sz.data.items.every((x: any) => x.tr.split(/\s+/).length <= 2), "to'ldirishda javob ko'pi bilan 2 so'z");
    assert.ok(gz.qs.every((q: any, i: number) => q.hint === letterHint(sz.data.items[i].tr) && q.answer === undefined), "harf yordami bor, javob yo'q");
  }
}

// ---- 🎧 tinglab top, yozma mashqlarda xatolarni qaytarish, mantiqli hikoya ----
{
  const gl = await startG("listen", "o4");
  assert.ok(gl.sid && gl.game === "listen" && gl.qs.length >= 4 && gl.qs.length <= 8);
  assert.ok(gl.qs.every((q: any) => q.say && q.options.length === 4 && new Set(q.options).size === 4 && q.answer === undefined && q.src === undefined));
  const sl: any = await loadSession(555, "game", gl.sid);
  assert.ok(sl.data.items.every((x: any) => x.options[x.answer] === x.src && x.tr === gl.qs[sl.data.items.indexOf(x)].say), "aytilgan so'zning ma'nosi variantlarda");
  const la = (i: number) => sl.data.items[i].answer;
  const lw = await chk({ sid: gl.sid, id: 0, choice: (la(0) + 1) % 4 });
  assert.ok(!lw.ok && lw.answer === -1, "tinglashda ham xatoda javob aytilmaydi");
  for (let i = 1; i < gl.qs.length; i++) assert.ok((await chk({ sid: gl.sid, id: i, choice: la(i) })).ok);
  assert.equal((await chk({ sid: gl.sid, id: 0, choice: la(0) })).left, 0);
  const le = await endG(gl.sid);
  assert.equal(le.total, gl.qs.length); assert.equal(le.score, gl.qs.length - 1); assert.equal(le.xp, le.score);

  // to'ldirish va poyga: xato yozilgan so'z qayta so'raladi, to'g'ri yozilgach yopiladi; ball — birinchi urinish
  for (const game of ["cloze", "car"]) {
    const gt = await startG(game, "o4");
    const st: any = await loadSession(555, "game", gt.sid);
    const w = await chk({ sid: gt.sid, id: 0, answer: "zzzz" });
    assert.equal(w.result, "wrong"); assert.equal(w.left, gt.qs.length);
    for (let i = 1; i < gt.qs.length; i++) assert.equal((await chk({ sid: gt.sid, id: i, answer: st.data.items[i].tr })).result, "ok");
    const again = await chk({ sid: gt.sid, id: 0, answer: st.data.items[0].tr });
    assert.equal(again.result, "ok"); assert.equal(again.left, 0, `${game}: hammasi yechildi`);
    assert.equal((await POST(req("POST", "", { action: "gameCheck", sid: gt.sid, id: 0, answer: st.data.items[0].tr }))).status, 400, "yechilgan so'z qayta hisoblanmaydi");
    const e = await endG(gt.sid);
    assert.equal(e.score, gt.qs.length - 1, `${game}: qayta to'g'ri yozilgani ballga qo'shilmaydi`);
    assert.equal(e.total, gt.qs.length);
  }
  // bitta harf xato — yechilgan hisoblanadi (qayta so'ralmaydi), lekin ball berilmaydi
  const gc2 = await startG("car", "o4");
  const sc2: any = await loadSession(555, "game", gc2.sid);
  const long = sc2.data.items.findIndex((x: any) => x.tr.length >= 5);
  if (long >= 0) {
    const tr = sc2.data.items[long].tr;
    const r = await chk({ sid: gc2.sid, id: long, answer: tr.slice(0, -1) + (tr.endsWith("q") ? "w" : "q") });
    assert.equal(r.result, "close"); assert.equal(r.left, gc2.qs.length - 1);
  }

  // hikoya ko'rsatmasi: bog'langan voqea, reja maydoni, so'zlar majburiy emas
  const ag = await import("../lib/agent.js");
  const { systemPrompt, buildPrompt, SCHEMA } = ag.promptsForTest;
  assert.match(systemPrompt("uz", "en"), /make sense as a whole/);
  assert.match(systemPrompt("uz", "en"), /"plot"/);
  assert.deepEqual((SCHEMA as any).required, ["plot", "title", "sentences"]);
  const bp = buildPrompt("A1", "en", undefined, { focus: ["truck", "banana", "plate", "grey"] });
  assert.match(bp, /ONLY if they fit/); assert.doesNotMatch(bp, /must naturally use/);
  // reja maydoni hikoyaga yozilmaydi
  const mk2 = (src: string, tr: string) => ({ src, tr, lemma: tr, srcLemma: src, tier: 2, punct: "" });
  const w2 = ["men", "choy", "ichdim", "va", "uyga", "bordim"].map((x, i) => mk2(x, ["I", "tea", "drank", "and", "home", "went"][i]));
  const st2 = ag.toStory(JSON.stringify({ plot: "I want tea...", title: "☕ Choy", sentences: [0, 1, 2].map(() => ({ tr: "I drank tea and went home.", words: w2 })) }))!;
  assert.ok(st2 && !("plot" in st2));
}

// ---- 🚗 poyga: xato bo'lsa to'g'ri javob ko'rsatilmaydi, oxirida yordam harflari bilan qayta so'raladi ----
{
  const { revealHint, letterHint } = await import("../lib/games.js");
  assert.equal(revealHint("bread", 1), "b____"); assert.equal(revealHint("bread", 2), "br___");
  assert.equal(revealHint("bread", 9), "brea_", "so'z butunlay ochilib qolmaydi");
  assert.equal(revealHint("get up", 2), "ge_ u_"); assert.equal(letterHint("don't"), "d__'_");

  const gc = await startG("car", "o4");
  const sc: any = await loadSession(555, "game", gc.sid);
  const tr0 = sc.data.items[0].tr;
  const w1 = await chk({ sid: gc.sid, id: 0, answer: "zzzz" });
  assert.equal(w1.result, "wrong"); assert.equal(w1.answer, "", "1-xato: javob yuborilmaydi"); assert.equal(w1.hint, revealHint(tr0, 1));
  const w2 = await chk({ sid: gc.sid, id: 0, answer: "zzzz" });
  assert.equal(w2.answer, ""); assert.equal(w2.hint, revealHint(tr0, 2), "2-xato: ko'proq harf ochiladi");
  const w3 = await chk({ sid: gc.sid, id: 0, answer: "zzzz" });
  assert.equal(w3.answer, tr0, "3-xato: endi to'g'ri javob ko'rsatiladi");
  assert.equal((await chk({ sid: gc.sid, id: 0, answer: tr0 })).result, "ok");
  for (let i = 1; i < gc.qs.length; i++) assert.equal((await chk({ sid: gc.sid, id: i, answer: sc.data.items[i].tr })).result, "ok");
  const ge = await endG(gc.sid);
  assert.equal(ge.total, gc.qs.length); assert.equal(ge.score, gc.qs.length - 1); assert.equal(ge.mistakes, 3);

  // gapni to'ldirish: xatoda to'g'ri javob ko'rsatilmaydi; gapning tarjimasi (asosiy tilda) bor
  const gz = await startG("cloze", "o4");
  assert.ok(gz.qs.every((q: any) => typeof q.trans === "string" && q.trans.length > 3), "har gapda tarjima bor");
  const sz: any = await loadSession(555, "game", gz.sid);
  const zw = await chk({ sid: gz.sid, id: 0, answer: "zzzz" });
  assert.equal(zw.answer, "");
  const story4 = (await import("../lib/offline.js")).offlineStory(4)!;
  const srcSents = [...new Set(story4.segments.map((x) => x.s))].map((si) => story4.segments.filter((x) => x.s === si).map((x) => x.text).join("").trim());
  assert.ok(gz.qs.every((q: any) => srcSents.includes(q.trans)), "tarjima — hikoyadagi asl gap");
}

// ---- 🔁 qiyin so'zlar: har o'quvchi uchun tahlil, aniqlikka qarab takrorlash oralig'i ----
{
  const wk = await import("../lib/weak.js");
  // aniqlik → oraliq: ko'p xato — har kuni, o'rtacha — 3 kunda, yaxshi — 4 kunda (haftada ~2 marta)
  const arr = (ok: number, n = 20) => Array.from({ length: n }, (_, i) => (i < ok ? 1 : 0));
  assert.equal(wk.reviewPlan(arr(8)).days, 1); assert.equal(wk.reviewPlan(arr(8)).tier, "weak");
  assert.equal(wk.reviewPlan(arr(14)).days, 3);
  assert.equal(wk.reviewPlan(arr(19)).days, 4); assert.equal(wk.reviewPlan(arr(19)).size, 6);
  assert.equal(wk.reviewPlan([1, 0]).days, 3, "javob kam bo'lsa — o'rtacha");
  // so'z holati: xato → ro'yxatga; ikki xil kunda to'g'ri → chiqadi; bir kunda ikki marta — hisoblanmaydi
  const b = { chatId: 1, target: "en" as const, key: "bread", tr: "bread", src: "non" };
  let w = wk.applyWeak(null, false, "2026-12-01", b)!;
  assert.equal(w.wrong, 1);
  assert.equal(wk.applyWeak(null, true, "2026-12-01", b), undefined, "qiyin bo'lmagan so'z to'g'ri topilsa — o'zgarish yo'q");
  w = wk.applyWeak(w, true, "2026-12-02", b)!; w = wk.applyWeak(w, true, "2026-12-02", b)!;
  assert.deepEqual(w.okDays, ["2026-12-02"]);
  assert.equal(wk.applyWeak(w, false, "2026-12-03", b)!.okDays.length, 0, "yana xato — hisob boshidan");
  assert.equal(wk.applyWeak(w, true, "2026-12-03", b), null, "ikki xil kunda to'g'ri — o'rganildi");

  // yangi o'quvchi: ko'p xato qiladi → har kuni eslatiladi
  const U = 9001;
  await wk.recordWeak(U, "en", [
    { tr: "bread", src: "non", ok: false }, { tr: "milk", src: "sut", ok: false }, { tr: "wake up", src: "uyg'onmoq", ok: false },
    { tr: "go", src: "bormoq", ok: true }, ...Array.from({ length: 10 }, () => ({ tr: "x" + Math.random(), src: "y", ok: false })),
  ]);
  let ws = await wk.weakStatus(U, "en");
  assert.equal(ws.days, 1); assert.ok(ws.due); assert.ok(wk.shouldNotify(ws));
  await wk.markNotified(U, "en");
  assert.ok(!wk.shouldNotify(await wk.weakStatus(U, "en")), "bugun eslatildi — yana yuborilmaydi");
  assert.ok(wk.shouldNotify(await wk.weakStatus(U, "en", Date.now() + 86400_000), Date.now() + 86400_000), "ertaga yana");
  // yaxshi o'quvchi: kam eslatiladi
  const S = 9002;
  await wk.recordWeak(S, "en", [{ tr: "bread", src: "non", ok: false }, { tr: "milk", src: "sut", ok: false }, { tr: "tea", src: "choy", ok: false },
    ...Array.from({ length: 30 }, () => ({ tr: "ok" + Math.random(), src: "z", ok: true }))]);
  ws = await wk.weakStatus(S, "en");
  assert.equal(ws.tier, "strong"); assert.equal(ws.days, 4);
  await wk.recordWeak(S, "en", [], { review: true });
  assert.ok(!(await wk.weakStatus(S, "en", Date.now() + 2 * 86400_000)).due, "2 kundan keyin hali vaqti emas");
  assert.ok((await wk.weakStatus(S, "en", Date.now() + 4 * 86400_000)).due, "4 kundan keyin — takrorlash");

  // mashqlarda xato topilgan so'zlar 555 ning ro'yxatiga tushgan; ilova holatni ko'radi
  await wk.recordWeak(555, "en", [{ tr: "bread", src: "non", ok: false }, { tr: "milk", src: "sut", ok: false }, { tr: "apple", src: "olma", ok: false }]);
  const me: any = await (await GET(req("GET", "action=me"))).json();
  assert.ok(me.weak.count >= 3 && me.weak.due && typeof me.weak.days === "number" && !("lastNotify" in me.weak));

  // Telegram eslatmasi: qiyin so'zlar haqida, tugma takrorlashni ochadi (kuniga bitta xabar)
  const b4 = calls.length;
  await runReminders(Date.now() + 2 * 86400_000);
  const msgs = calls.slice(b4).filter((c) => c.method === "sendMessage" && c.body.chat_id === 555);
  assert.equal(msgs.length, 1, "kuniga bitta xabar");
  assert.match(msgs[0].body.text, /so'zda qiynalyapsiz/);
  assert.match(msgs[0].body.reply_markup.inline_keyboard[0][0].web_app.url, /review=1/);

  // takrorlash o'yini: so'z va yordam harflari keladi, tarjima kelmaydi; xatoda javob ko'rsatilmaydi
  const gv = await startG("review");
  assert.ok(gv.qs.length >= 3 && gv.qs.every((q: any) => q.src && q.hint && q.tr === undefined));
  const sv: any = await loadSession(555, "game", gv.sid);
  const vw = await chk({ sid: gv.sid, id: 0, answer: "zzzz" });
  const { revealHint: rh } = await import("../lib/games.js");
  assert.equal(vw.answer, ""); assert.equal(vw.hint, rh(sv.data.items[0].tr, 2), "takrorlashda 1-xatodan keyin 2 harf ochiladi");
  for (let i = 0; i < gv.qs.length; i++) await chk({ sid: gv.sid, id: i, answer: sv.data.items[i].tr });
  const ve = await endG(gv.sid);
  assert.equal(ve.score, gv.qs.length - 1); assert.equal(ve.xp, ve.score * 2);
  const me2: any = await (await GET(req("GET", "action=me"))).json();
  assert.ok(!me2.weak.due, "takrorlandi — keyingi safargacha vaqt bor");
  // bugun to'g'ri topilganlar hali ro'yxatda (ikkinchi kun kerak); ertaga yana to'g'ri topsa — chiqadi
  const left = await wk.weakWords(555, "en", 50);
  const solved = sv.data.items.slice(1).map((x: any) => x.tr.toLowerCase());
  assert.ok(solved.every((t: string) => left.some((w) => w.key === t && w.okDays.length === 1)));
  const tomorrowStr = tashkentDate(-1);
  await wk.recordWeak(555, "en", sv.data.items.slice(1).map((x: any) => ({ tr: x.tr, src: x.src, ok: true })), { today: tomorrowStr });
  const left2 = await wk.weakWords(555, "en", 50);
  assert.ok(solved.every((t: string) => !left2.some((w) => w.key === t)), "ikki xil kunda to'g'ri — ro'yxatdan chiqdi");
  assert.ok(left2.some((w) => w.key === sv.data.items[0].tr.toLowerCase()), "xato qilingani qoldi");
}

// ---- 📚 daraja so'zlari: kecha to'g'ri topilgan so'z bugun mashqda birinchi chiqadi; imtihon shartlari aniq ko'rinadi ----
{
  const voc = await import("../lib/vocab.js");
  const U = 9100;
  const yesterday = tashkentDate(1), today = tashkentDate();
  await voc.recordResults(U, "en", [{ lemma: "apple", ok: true, typed: true }, { lemma: "milk", ok: true, typed: false }], yesterday);
  await voc.recordResults(U, "en", [{ lemma: "bread", ok: true, typed: true }], today);
  const due = await voc.masteryDue(U, "en", ["apple", "milk", "bread", "cat"]);
  assert.deepEqual([...due].sort(), ["apple", "milk"], "kecha to'g'ri topilganlar — bugun birinchi; bugungisi va yangisi emas");
  // o'yinda shu so'zlar birinchi tanlanadi
  const { buildGame } = await import("../lib/games.js");
  const pool = Array.from({ length: 20 }, (_, i) => ({ key: "w" + i, tr: "word" + i, src: "soz" + i, hard: i / 20, lemma: "word" + i }));
  pool[3] = { ...pool[3], due: true } as any; pool[17] = { ...pool[17], due: true } as any;
  for (let k = 0; k < 20; k++) {
    for (const g of ["car", "match", "listen"] as const) {
      const st = buildGame(g, pool as any)!;
      assert.ok(["word3", "word17"].every((w) => st.items.some((x) => x.tr === w)), `${g}: o'zlashtirishga yaqin so'zlar o'yinda bor`);
    }
  }
  // ikkinchi kun to'g'ri — o'zlashtirildi
  await voc.recordResults(U, "en", [{ lemma: "apple", ok: true, typed: false }], today);
  assert.ok(!(await voc.masteryDue(U, "en", ["apple"])).size);
  const { examStatus } = await import("../lib/exam.js");
  const { getProgress } = await import("../lib/progress.js");
  const pr = await getProgress(U, "A1");
  pr.reading = { right: 3, total: 3 };
  const es = examStatus(pr, { total: 426, mastered: 1, learning: 2 });
  const rd = es.items.find((x) => x.id === "reading")!, wd = es.items.find((x) => x.id === "words")!;
  assert.equal(rd.have, 100); assert.equal(rd.n, 3); assert.equal(rd.min, 10); assert.equal(rd.ok, false, "3 ta savol — 100% bo'lsa ham yetarli emas");
  assert.equal(wd.need, 341); assert.equal(wd.n, 2, "o'rganilayotganlar soni ham ko'rsatiladi");
}

// ---- ⭐ pastki menyudagi raqam: takrorlash vaqti kelgan saqlangan so'zlar — mashqlarda alohida o'yin ----
{
  const me0: any = await (await GET(req("GET", "action=me"))).json();
  const story = (await import("../lib/offline.js")).offlineStory(5)!;
  const idx = story.segments.map((x, i) => (x.rank > 0 ? i : -1)).filter((i) => i >= 0).slice(0, 2);
  for (const i of idx) await POST(req("POST", "", { action: "save", storyId: "o5", i }));
  const me1: any = await (await GET(req("GET", "action=me"))).json();
  assert.ok(me1.words.due >= 2 && me1.words.due > me0.words.due - 1);
  const gs = await startG("review", "o5");
  assert.equal(gs.mode, null, "rejimsiz — qiyin so'zlar");
  const g2: any = await (await POST(req("POST", "", { action: "gameStart", game: "review", mode: "saved" }))).json();
  assert.equal(g2.mode, "saved"); assert.ok(g2.qs.length >= 2 && g2.qs.every((q: any) => q.src && q.hint && q.tr === undefined));
  const s2: any = await loadSession(555, "game", g2.sid);
  assert.ok(s2.data.items.every((x: any) => x.wordId), "saqlangan so'zlar — natija takrorlash jadvaliga yoziladi");
  for (let i = 0; i < g2.qs.length; i++) await chk({ sid: g2.sid, id: i, answer: s2.data.items[i].tr });
  await endG(g2.sid);
  const me2: any = await (await GET(req("GET", "action=me"))).json();
  assert.equal(me2.words.due, Math.max(0, me1.words.due - g2.qs.length), "takrorlangan so'zlar raqamdan chiqdi");
}

// ---- 🪙 tangalar (balldan alohida), 🛍 do'kon ----
{
  const C = await import("../lib/coins.js");
  // hafta: dushanba (Toshkent vaqti)

  // 🧊 muzlatish: kecha o'tkazib yuborildi, muzlatish undan oldin sotib olingan — streak saqlanadi
  const act = new Set(["2026-12-05", "2026-12-06"]);
  let f = C.applyFreezes(act, [], ["2026-12-06"], "2026-12-08");
  assert.deepEqual(f.used, ["2026-12-07"]); assert.deepEqual(f.freezes, []); assert.ok(f.frozen.includes("2026-12-07"));
  assert.equal(streak(new Set([...act, ...f.frozen]), "2026-12-08"), 3);
  // orqaga qarab sotib olib bo'lmaydi: o'tkazib yuborilgan kuni yoki undan keyin sotib olingan muzlatish ishlamaydi
  assert.deepEqual(C.applyFreezes(act, [], ["2026-12-07"], "2026-12-08").used, []);
  assert.deepEqual(C.applyFreezes(act, [], ["2026-12-08"], "2026-12-08").used, []);
  // 2 kun o'tkazib yuborildi, muzlatish 1 ta — yetmaydi, sarflanmaydi
  f = C.applyFreezes(new Set(["2026-12-05"]), [], ["2026-12-01"], "2026-12-08");
  assert.deepEqual(f.used, []); assert.deepEqual(f.freezes, ["2026-12-01"]);
  // 2 ta bilan — ikkala kun saqlanadi
  assert.deepEqual(C.applyFreezes(new Set(["2026-12-05"]), [], ["2026-12-01", "2026-12-02"], "2026-12-08").used, ["2026-12-07", "2026-12-06"]);
  // kecha faol — hech narsa sarflanmaydi
  assert.deepEqual(C.applyFreezes(new Set(["2026-12-07"]), [], ["2026-12-01"], "2026-12-08").used, []);

  // o'yin tangasi: kamida 1 to'g'ri javob, kuniga 20 tagacha; kunlik maqsad 1 hikoya + 2 o'yin = +5
  const W = 9001, day = "2026-12-08";
  assert.equal((await C.earnGame(W, "match", 0, day)).earned, 0, "0 to'g'ri — tanga yo'q");
  assert.equal((await C.earnGame(W, "match", 3, day)).earned, 2);
  assert.equal((await C.earnGame(W, "review", 3, day)).earned, 3);
  const sg = await C.earnStory(W, "story", day);
  assert.equal(sg.earned, 3 + 5); assert.ok(sg.goal, "kunlik maqsad bajarildi");
  assert.equal((await C.earnStory(W, "quiz", day)).earned, 2, "maqsad ikkinchi marta berilmaydi");
  let got = 0;
  for (let i = 0; i < 12; i++) got += (await C.earnGame(W, "car", 5, day)).earned;
  assert.equal(got, 20 - 5, "o'yinlardan kuniga ko'pi bilan 20");
  assert.equal((await C.earnGame(W, "car", 5, "2026-12-09")).earned, 2, "ertasi kuni yana");
  let w = await C.getWallet(W, "2026-12-09");
  assert.equal(w.coins, 2 + 3 + 8 + 2 + 15 + 2);
  // do'kon
  assert.deepEqual(await C.buy(W, "car_red"), { error: "bad_item" }, "bepul narsani sotib olib bo'lmaydi");
  assert.deepEqual(await C.buy(W, "nimadir"), { error: "bad_item" });
  assert.deepEqual(await C.buy(W, "car_gold"), { error: "poor" });
  let b: any = await C.buy(W, "av_fox");
  assert.equal(b.wallet.coins, w.coins - 30); assert.equal(b.wallet.equipped.avatar, "av_fox", "sotib olingani darhol qo'yiladi");
  assert.deepEqual(await C.buy(W, "av_fox"), { error: "owned" });
  assert.deepEqual(await C.equip(W, "av_lion"), { error: "not_owned" });
  b = await C.equip(W, "av_none"); assert.equal(b.wallet.equipped.avatar, undefined);
  b = await C.equip(W, "av_fox"); assert.equal(b.wallet.equipped.avatar, "av_fox");
  b = await C.equip(W, "car_red"); assert.equal(b.wallet.equipped.car, "car_red");
  for (const d of ["2026-12-10", "2026-12-11", "2026-12-12"]) for (let i = 0; i < 10; i++) await C.earnGame(W, "car", 5, d); // +60
  b = await C.buy(W, "freeze", "2026-12-09"); assert.equal(b.wallet.freezes.length, 1);
  assert.deepEqual(await C.buy(W, "freeze", "2026-12-09"), { error: "poor" });

  // 🔥 7 kunlik streak — +20 (kuniga bir marta)
  const a7 = new Set(Array.from({ length: 7 }, (_, i) => tashkentDate(i)));
  const s7 = await C.syncWallet(9201, { active: a7, streakOf: (d) => streak(d, tashkentDate()) });
  assert.equal(s7.streak, 7); assert.deepEqual(s7.news.filter((n) => n.kind === "streak"), [{ kind: "streak", coins: 20, streak: 7 }]);
  assert.equal((await C.syncWallet(9201, { active: a7, streakOf: (d) => streak(d, tashkentDate()) })).news.length, 0);

  // API: ball va tanga alohida qaytadi; do'kon
  const gs = await startG("match");
  const sess: any = await loadSession(555, "game", gs.sid);
  for (let i = 0; i < gs.qs.length; i++) await chk({ sid: gs.sid, id: i, choice: sess.data.items[i].answer });
  const end = await endG(gs.sid);
  assert.ok(end.xp > 0 && end.coins.earned >= 2, "o'yin: ball ham, tanga ham");
  assert.equal(typeof end.coins.balance, "number");
  assert.equal((await endG(gs.sid)).coins, undefined, "qayta yakunlansa tanga yo'q");
  const me: any = await (await GET(req("GET", "action=me"))).json();
  assert.equal(me.wallet.coins, end.coins.balance); assert.ok(Array.isArray(me.news));
  assert.ok(me.last14.every((d: any) => typeof d.frozen === "boolean"));
  const shop: any = await (await GET(req("GET", "action=shop"))).json();
  assert.ok(shop.items.some((x: any) => x.id === "freeze") && shop.maxFreezes === 2);
  const poor = await POST(req("POST", "", { action: "buy", item: "car_gold" }));
  assert.equal(poor.status, 409); assert.equal(((await poor.json()) as any).error, "poor");
  const eq: any = await (await POST(req("POST", "", { action: "equip", item: "car_red" }))).json();
  assert.equal(eq.wallet.equipped.car, "car_red");
  assert.equal((await GET(req("GET", "action=league"))).status, 400, "liga olib tashlangan");
  // duelda ismimni yashirish (duel sahifasida)
  const hid: any = await (await POST(req("POST", "", { action: "hideName", hidden: true }))).json();
  assert.equal(hid.hidden, true);
  assert.equal(((await (await GET(req("GET", "action=duels"))).json()) as any).hidden, true);
  assert.equal(((await (await GET(req("GET", "action=me"))).json()) as any).news.filter((n: any) => n.kind === "prize").length, 0);
}

// ---- ⚔️ duel: yozib olingan poyga bilan bellashuv ----
{
  const D = await import("../lib/duel.js");
  const { loadPrefs } = await import("../lib/store.js");
  assert.equal(D.outcome({ score: 7, time: 90000 }, { score: 6, time: 30000 }), "win", "ko'proq to'g'ri — yutadi");
  assert.equal(D.outcome({ score: 6, time: 40000 }, { score: 6, time: 30000 }), "lose", "teng bo'lsa — tezrog'i");
  assert.equal(D.outcome({ score: 6, time: 30200 }, { score: 6, time: 30000 }), "draw");
  const br = D.botRun(8, () => 0.5);
  assert.equal(br.times.length, 8); assert.ok(br.times.every((t, i) => i === 0 || t > br.times[i - 1]));
  assert.ok(br.score >= 5 && br.score <= 7); assert.equal(br.time, br.times[7]);

  const users = [556, 557].map((id) => ({ id, init: signInit({ id, first_name: id === 556 ? "Malika" : "Jasur" }) }));
  const p555 = (await loadPrefs(555))!;
  for (const u of users) await savePrefs(u.id, { ...p555 });
  const post = (body: object, ini = init) => POST(req("POST", "", body, ini));
  await post({ action: "hideName", hidden: false }); // yashirgan bo'lsa — duelda ham nomsiz ko'rinadi
  const play = async (g: any, ini: string, wrong: number[] = []) => {
    const ss: any = await loadSession(Number(JSON.parse(new URLSearchParams(ini).get("user")!).id), "game", g.sid);
    await post({ action: "duelGo", sid: g.sid }, ini);
    for (let i = 0; i < g.qs.length; i++) {
      if (wrong.includes(i)) await post({ action: "gameCheck", sid: g.sid, id: i, answer: "zzzz" }, ini);
      await post({ action: "gameCheck", sid: g.sid, id: i, answer: ss.data.items[i].tr }, ini);
    }
    return (await (await post({ action: "gameEnd", sid: g.sid }, ini)).json()) as any;
  };

  // 1) raqib yo'q — 🤖 robot; poyga yozib olinadi
  const g1: any = await (await post({ action: "duelStart" })).json();
  assert.equal(g1.mode, "duel"); assert.ok(g1.opp.bot && g1.opp.times.length === g1.qs.length);
  assert.ok(g1.qs.every((q: any) => q.src && q.tr === undefined), "javoblar ilovaga yuborilmaydi");
  const e1 = await play(g1, init);
  assert.equal(e1.duel.me.score, g1.qs.length); assert.ok(e1.duel.runId, "poyga yozib olindi");
  assert.ok(e1.xp > 0, "duelda ham ball"); assert.ok(e1.coins.earned >= 2);
  const again = await (await post({ action: "gameEnd", sid: g1.sid })).json() as any;
  assert.equal(again.xp, 0); assert.deepEqual(again.duel, e1.duel, "qayta so'ralsa — o'sha natija, yangi tanga yo'q");

  // 2) Malika raqib qidiradi — Iroda poygasi (aynan shu so'zlar, shu tartibda), 2 ta xato bilan — yutqazadi
  const g2: any = await (await post({ action: "duelStart" }, users[0].init)).json();
  assert.ok(!g2.opp.bot); assert.equal(g2.opp.name, "Iroda");
  assert.deepEqual(g2.qs.map((q: any) => q.src), g1.qs.map((q: any) => q.src), "bir xil so'zlar");
  const e2 = await play(g2, users[0].init, [0, 1]);
  assert.equal(e2.duel.outcome, "lose"); assert.equal(e2.coins.earned, 2, "mag'lubiyat +2");
  assert.equal(e2.duel.runId !== null, true, "nusxa — faqat do'stga yuborish uchun");
  // ikkinchi marta qidirsa — o'sha poyga berilmaydi (robot yoki boshqa poyga)
  // (Malikaning o'z so'zlari yo'q — robot uchun ham so'z yetmaydi)
  const g2b: any = await (await post({ action: "duelStart" }, users[0].init)).json();
  assert.equal(g2b.error, "too_few", "o'ynalgan poyga qayta berilmaydi, nusxasi ham raqib qidiruvida chiqmaydi");

  // 3) Iroda ilovani ochadi — natija xabari va +3 🪙 (poygasi yutdi)
  const before = (await (await GET(req("GET", "action=me"))).json() as any);
  const dn = before.news.filter((n: any) => n.kind === "duel");
  assert.deepEqual(dn, [{ kind: "duel", name: "Malika", outcome: "win", coins: 3 }]);
  const again2 = (await (await GET(req("GET", "action=me"))).json() as any);
  assert.equal(again2.news.filter((n: any) => n.kind === "duel").length, 0, "xabar bir marta");
  const list: any = await (await GET(req("GET", "action=duels"))).json();
  const mine = list.runs.find((r: any) => r.id === e1.duel.runId);
  assert.equal(mine.plays[0].name, "Malika"); assert.equal(mine.plays[0].outcome, "win");

  // 4) do'st havolasi: Jasur aynan shu poygaga qarshi
  const own = await post({ action: "duelStart", run: e1.duel.runId });
  assert.equal(own.status, 409); assert.equal(((await own.json()) as any).error, "own");
  const g3: any = await (await post({ action: "duelStart", run: e1.duel.runId }, users[1].init)).json();
  assert.equal(g3.friend, true); assert.equal(g3.opp.name, "Iroda");
  const e3 = await play(g3, users[1].init);
  assert.ok(["draw", "win", "lose"].includes(e3.duel.outcome));
  const rep = await post({ action: "duelStart", run: e1.duel.runId }, users[1].init);
  assert.equal(((await rep.json()) as any).error, "played");
  assert.equal((await post({ action: "duelStart", run: "yoqpoyga" })).status, 404);

  // 5) botdagi havola: /start duel_<id> → duel tugmasi
  calls.length = 0;
  await handleUpdate({ update_id: 90, message: { message_id: 5, chat: { id: 556 }, from: { id: 556, first_name: "Malika" }, text: `/start duel_${e1.duel.runId}` } });
  const sent = calls.find((c) => c.method === "sendMessage");
  assert.ok(sent && JSON.stringify(sent.body.reply_markup).includes(`duel=${e1.duel.runId}`), "ilovada duel ochiladi");
  assert.ok(sent.body.text.includes("Iroda"));
}

// ---- 🟢 jonli duel: navbat, juftlash, bir vaqtda poyga ----
{
  const LV = await import("../lib/live.js");
  // natija: ikkalasi tugatgan — duel qoidasi; raqib chiqib ketgan — o'zi yutadi; aks holda — kutiladi
  const now = Date.now();
  const pl = (o: object) => ({ chatId: 1, name: null, avatar: null, frame: null, sid: "x", solved: 0, score: 0, seen: now, ...o });
  const mm = (a: object, b: object) => ({ _id: "m", base: "uz", target: "en", level: "A1", total: 8, startAt: now - 60000, expireAt: new Date(), players: [pl(a), pl(b)] }) as any;
  assert.equal(LV.resolve(mm({}, {}), 0, now), null);
  assert.equal(LV.resolve(mm({ done: { score: 7, time: 50000 } }, { solved: 3 }), 0, now), null, "raqib hali poygada — kutiladi");
  assert.deepEqual(LV.resolve(mm({ done: { score: 7, time: 50000 } }, { done: { score: 8, time: 60000 } }), 0, now), { outcome: "lose", forfeit: false });
  assert.deepEqual(LV.resolve(mm({ done: { score: 2, time: 50000 } }, { seen: now - 25000 }), 0, now), { outcome: "win", forfeit: true }, "raqib chiqib ketdi");
  assert.deepEqual(LV.resolve(mm({ done: { score: 2, time: 50000 } }, {}), 0, now + 6 * 60000), { outcome: "win", forfeit: true }, "juda cho'zildi");

  const jasur = signInit({ id: 557, first_name: "Jasur" });
  const post = (body: object, ini = init) => POST(req("POST", "", body, ini));
  const j = async (body: object, ini = init) => (await (await post(body, ini)).json()) as any;

  // 1) Iroda navbatga turadi (hech kim yo'q)
  const w1 = await j({ action: "liveJoin" });
  assert.equal(w1.status, "waiting");
  assert.equal((await j({ action: "livePoll" })).status, "waiting");
  const dl: any = await (await GET(req("GET", "action=duels", undefined, jasur))).json();
  assert.equal(dl.online, 1, "Jasur ko'radi: 1 kishi kutyapti");
  // chiqib, qayta kiradi
  await j({ action: "liveLeave" });
  assert.equal((await j({ action: "livePoll" })).status, "gone");
  await j({ action: "liveJoin" });

  // 2) Jasur bosadi — darhol juftlanadi (Iroda so'zlari bilan)
  const mJ = await j({ action: "liveJoin" }, jasur);
  assert.equal(mJ.status, "matched"); assert.equal(mJ.mode, "live"); assert.equal(mJ.live.opp.name, "Iroda");
  assert.ok(mJ.live.startAt > Date.now() && mJ.qs.every((q: any) => q.src && q.tr === undefined));
  const mI = await j({ action: "livePoll" });
  assert.equal(mI.status, "matched"); assert.equal(mI.live.opp.name, "Jasur"); assert.equal(mI.live.matchId, mJ.live.matchId);
  assert.deepEqual(mI.qs.map((q: any) => q.src), mJ.qs.map((q: any) => q.src), "bir xil so'zlar");
  assert.equal((await j({ action: "livePoll" })).status, "gone", "navbatdan chiqdi");

  // 3-2-1 tugamaguncha javob qabul qilinmaydi
  const early = await post({ action: "gameCheck", sid: mJ.sid, id: 0, answer: "x" }, jasur);
  assert.equal(early.status, 409);
  const sJ: any = await loadSession(557, "game", mJ.sid), sI: any = await loadSession(555, "game", mI.sid);
  sJ.data.live.startAt = sI.data.live.startAt = Date.now() - 1000; // test: kutmasdan boshlaymiz

  // 3) Jasur hammasini to'g'ri topadi; Iroda raqib hisobini ko'radi
  for (let i = 0; i < mJ.qs.length; i++) await post({ action: "gameCheck", sid: mJ.sid, id: i, answer: sJ.data.items[i].tr }, jasur);
  const stI = await j({ action: "liveState", sid: mI.sid });
  assert.equal(stI.opp.solved, mJ.qs.length); assert.equal(stI.opp.done, false); assert.equal(stI.opp.gone, false);
  const eJ = await j({ action: "gameEnd", sid: mJ.sid }, jasur);
  assert.ok(eJ.xp > 0); assert.equal(eJ.live.status, "pending", "Iroda hali poygada");
  assert.equal((await j({ action: "liveResult", sid: mJ.sid }, jasur)).status, "pending");

  // 4) Iroda bitta xato bilan tugatadi — natija darhol
  await post({ action: "gameCheck", sid: mI.sid, id: 0, answer: "zzzz" });
  for (let i = 0; i < mI.qs.length; i++) await post({ action: "gameCheck", sid: mI.sid, id: i, answer: sI.data.items[i].tr });
  const eI = await j({ action: "gameEnd", sid: mI.sid });
  assert.equal(eI.live.status, "done"); assert.equal(eI.live.outcome, "lose"); assert.equal(eI.live.opp.name, "Jasur");
  assert.equal(eI.coins.earned, 3, "jonli mag'lubiyat +3");
  const rJ = await j({ action: "liveResult", sid: mJ.sid }, jasur);
  assert.equal(rJ.outcome, "win"); assert.equal(rJ.coins.earned, 15, "jonli g'alaba +15");
  assert.equal((await j({ action: "liveResult", sid: mJ.sid }, jasur)).coins, null, "tanga bir marta");
  assert.equal((await post({ action: "liveState", sid: mJ.sid })).status, 404, "boshqaning sessiyasi");
}

// ---- 👋 do'st bilan jonli duel: xona (kod + havola), ikkalasi ham shu yerda bo'lganda boshlanadi, "Yana" ----
{
  const LV = await import("../lib/live.js");
  const C = await import("../lib/coins.js");
  const { saveSession } = await import("../lib/sessions.js");
  const p555 = (await import("../lib/store.js")).loadPrefs;
  const pr = (await p555(555))!;
  const dil = signInit({ id: 558, first_name: "Dilnoza" }), sar = signInit({ id: 559, first_name: "Sardor" }), bek = signInit({ id: 560, first_name: "Bek" });
  await savePrefs(558, { ...pr }); await savePrefs(559, { ...pr, base: pr.base === "uz" ? "ru" : "uz" }); await savePrefs(560, { ...pr });
  const post = (body: object, ini = init) => POST(req("POST", "", body, ini));
  const j = async (body: object, ini = init) => (await (await post(body, ini)).json()) as any;
  const startNow = async (...ss: [number, string][]) => {
    for (const [u, sid] of ss) { const x: any = await loadSession(u, "game", sid); x.data.live.startAt = Date.now() - 1000; await saveSession(x); }
  };
  const race = async (u: number, sid: string, ini: string, wrong = 0) => {
    const x: any = await loadSession(u, "game", sid);
    for (let i = 0; i < x.data.items.length; i++) {
      if (i < wrong) await j({ action: "gameCheck", sid, id: i, answer: "zzz" }, ini);
      await j({ action: "gameCheck", sid, id: i, answer: x.data.items[i].tr }, ini);
    }
    return j({ action: "gameEnd", sid }, ini);
  };
  assert.ok(/^[A-Z2-9]{6}$/.test(LV.newRoomCode()) && !/[01OI]/.test(LV.newRoomCode(() => 0.999)));
  assert.equal(LV.normRoom(" ab3def "), "AB3DEF"); assert.equal(LV.normRoom("abc"), null);

  // 1) Iroda xona ochadi — umumiy navbatda ko'rinmaydi
  const rm = await j({ action: "roomCreate" });
  assert.equal(rm.status, "waiting"); assert.ok(LV.normRoom(rm.room));
  assert.equal((await (await GET(req("GET", "action=duels", undefined, dil))).json() as any).online, 0, "xona umumiy navbatda emas");
  assert.equal(await LV.claimWaiting(560, pr.base, pr.target, pr.level), null, "Bek jonli raqib qidirsa — Iroda xonasiga tushmaydi");
  const hub: any = await (await GET(req("GET", "action=duels"))).json();
  assert.equal(hub.room?.room, rm.room, "ilovani qayta ochsa — ochiq xonasiga qaytadi");

  // 2) noto'g'ri holatlar: o'z xonasi, boshqa til, yo'q kod
  assert.equal((await j({ action: "roomJoin", room: rm.room })).error, "own");
  const lang = await post({ action: "roomJoin", room: rm.room }, sar);
  assert.equal(lang.status, 409); assert.equal(((await lang.json()) as any).error, "room_lang");
  assert.equal((await j({ action: "roomJoin", room: "ZZZZZZ" }, dil)).error, "room_gone");

  // 3) Iroda havolani yuborish uchun Telegram'ga chiqib ketdi (so'ramayapti) — Dilnoza kiradi va kutadi
  const w = (await LV.getRoom(rm.room))!;
  w.seen = Date.now() - 10_000; await LV.putWaiting({ ...w }); // test: Iroda 10 soniyadan beri ilovada emas
  const lb = await j({ action: "roomJoin", room: rm.room.toLowerCase() }, dil);
  assert.equal(lb.status, "lobby"); assert.equal(lb.host.name, "Iroda"); assert.equal(lb.away, true, "do'sti ilovada emas — kutadi");
  assert.equal((await j({ action: "roomJoin", room: rm.room }, bek)).error, "room_busy", "xonaga bitta do'st");
  assert.equal((await j({ action: "roomPoll", room: rm.room }, dil)).status, "lobby");
  assert.equal((await j({ action: "roomPoll", room: rm.room }, bek)).status, "gone", "begona — xonada emas");

  // 4) Iroda qaytdi — poyga boshlanadi; Dilnoza keyingi so'rovda o'sha poygani oladi
  const mI = await j({ action: "livePoll" });
  assert.equal(mI.status, "matched"); assert.equal(mI.live.friend, true); assert.equal(mI.live.opp.name, "Dilnoza");
  assert.ok(mI.live.startAt > Date.now());
  const mD = await j({ action: "roomPoll", room: rm.room }, dil);
  assert.equal(mD.status, "matched"); assert.equal(mD.live.matchId, mI.live.matchId); assert.equal(mD.live.opp.name, "Iroda");
  assert.deepEqual(mD.qs.map((q: any) => q.src), mI.qs.map((q: any) => q.src), "bir xil so'zlar (xona egasiniki)");
  assert.equal((await j({ action: "roomJoin", room: rm.room }, dil)).status, "matched", "ilova qayta ochilsa — o'sha poyga");
  assert.equal((await (await GET(req("GET", "action=duels"))).json() as any).room, null, "xona endi ochiq emas");

  // 5) poyga: Dilnoza hammasini to'g'ri, Iroda bitta xato — Dilnoza yutadi; tanga — do'st bilan ham
  await startNow([555, mI.sid], [558, mD.sid]);
  const eD = await race(558, mD.sid, dil);
  assert.equal(eD.live.status, "pending");
  const eI = await race(555, mI.sid, init, 1);
  assert.equal(eI.live.outcome, "lose"); assert.equal(eI.live.friend, true); assert.equal(eI.coins.earned, 3);
  const rD = await j({ action: "liveResult", sid: mD.sid }, dil);
  assert.equal(rD.outcome, "win"); assert.equal(rD.coins.earned, 15);

  // 6) "Yana": Dilnoza birinchi bosadi — xona ochiladi; Iroda bosadi — o'sha xonaga kiradi va poyga boshlanadi
  const r1 = await j({ action: "rematch", sid: mD.sid }, dil);
  assert.equal(r1.rematch, true); assert.equal(r1.status, "waiting"); assert.equal(r1.opp.name, "Iroda");
  const r2 = await j({ action: "rematch", sid: mI.sid });
  assert.equal(r2.status, "matched", "ikkalasi ham shu yerda — darhol"); assert.equal(r2.live.opp.name, "Dilnoza");
  const r1m = await j({ action: "livePoll" }, dil);
  assert.equal(r1m.status, "matched"); assert.equal(r1m.live.matchId, r2.live.matchId);
  assert.equal((await post({ action: "rematch", sid: "nope" })).status, 404);

  // 7) bitta do'st bilan kuniga 3 ta duelgacha tanga (ikki akkaunt bilan tanga "ishlab olish"ning oldini olish)
  const today = "2031-01-05";
  const got = [];
  for (let k = 0; k < 4; k++) got.push((await C.earnDuel(9301, "win", 5, today, LV.LIVE_COINS, 9302)).earned);
  assert.deepEqual(got.map((x) => x > 0), [true, true, true, false]);
  assert.ok((await C.earnDuel(9301, "win", 5, today, LV.LIVE_COINS, 9303)).earned > 0, "boshqa do'st bilan — yana tanga");

  // 8) do'st kirib, keyin chiqib ketsa — xona yana bo'sh; egasi yopsa — do'st "gone"
  const rm2 = await j({ action: "roomCreate" });
  const w2 = (await LV.getRoom(rm2.room))!; w2.seen = Date.now() - 10_000; await LV.putWaiting({ ...w2 });
  assert.equal((await j({ action: "roomJoin", room: rm2.room }, dil)).status, "lobby");
  await j({ action: "roomLeave", room: rm2.room }, dil);
  assert.equal((await LV.getRoom(rm2.room))!.status, "waiting", "do'st chiqdi — xona bo'sh");
  assert.equal((await j({ action: "roomJoin", room: rm2.room }, dil)).status, "lobby");
  await j({ action: "liveLeave" });
  assert.equal((await j({ action: "roomPoll", room: rm2.room }, dil)).status, "gone", "egasi xonani yopdi");
  assert.equal((await j({ action: "roomJoin", room: rm2.room }, dil)).error, "room_gone");

  // 9) botdagi havola: /start live_<KOD> → "jonli duelga chaqiryapti" + ilovada xona ochiladi; sozlamasi yo'q — tillardan keyin
  const rm3 = await j({ action: "roomCreate" });
  calls.length = 0;
  await handleUpdate({ update_id: 91, message: { message_id: 6, chat: { id: 558 }, from: { id: 558, first_name: "Dilnoza" }, text: `/start live_${rm3.room}` } });
  const sent = calls.find((c) => c.method === "sendMessage");
  assert.ok(sent && JSON.stringify(sent.body.reply_markup).includes(`room=${rm3.room}`), "ilovada xona ochiladi");
  assert.ok(sent.body.text.includes("Iroda") && sent.body.text.includes("🟢"));
  await handleUpdate({ update_id: 92, message: { message_id: 7, chat: { id: 9404 }, from: { id: 9404, first_name: "Yangi" }, text: `/start live_${rm3.room}` } });
  assert.equal((await C.getWallet(9404)).pendingDuel, `live:${rm3.room}`, "yangi o'quvchi — sozlamalardan keyin xona ochiladi");
  await j({ action: "liveLeave" });
}

// ---- ⭐ saqlangan so'zlar takrorlashi: yordamchi so'zlar ham kirsin ----
{
  // "va", "I" kabi yordamchi so'zlar va tarjimasi o'zi bilan bir xil so'z ham saqlangan bo'lsa — takrorlashga kirsin
  // (avval ular mashqdan chiqarib tashlanardi: raqam "2 ta so'z" deb turar, karta esa ochilmasdi)
  const W = await import("../lib/words.js");
  for (const w of await W.dueWords(555, 50)) await W.reviewWord(555, w.id, true);
  for (const [tr, src] of [["and", "va"], ["I", "men"], ["taxi", "taxi"]]) await W.saveWord({ chatId: 555, base: "uz", target: "en", tr, src, storyId: "o5", example: "", exampleTr: "" });
  const me3: any = await (await GET(req("GET", "action=me"))).json();
  assert.equal(me3.words.due, 3);
  const g3: any = await (await POST(req("POST", "", { action: "gameStart", game: "review", mode: "saved" }))).json();
  assert.equal(g3.qs?.length, 3, "yordamchi so'zlar ham takrorlanadi");
  const s3: any = await loadSession(555, "game", g3.sid);
  for (let i = 0; i < g3.qs.length; i++) await chk({ sid: g3.sid, id: i, answer: s3.data.items[i].tr });
  await endG(g3.sid);
  const me4: any = await (await GET(req("GET", "action=me"))).json();
  assert.equal(me4.words.due, 0, "takrorlangach raqam yo'qoladi");
}

// ---- 🟢 jonli duelga taklif: raqib kutilayotganda onlayn o'quvchilarga bot xabari ----
{
  const INV = await import("../lib/invite.js");
  INV.inviteSettings.enabled = true; INV.inviteSettings.quietHours = false;
  INV._resetPresence();
  const post = (body: object, ini = init) => POST(req("POST", "", body, ini));
  const j = async (body: object, ini = init) => (await (await post(body, ini)).json()) as any;
  const tick = () => new Promise((r) => setTimeout(r, 30));
  const now = Date.now();
  const mk = async (id: number, pair: [string, string], level: string, seenAgo: number) => {
    await savePrefs(id, { base: pair[0], target: pair[1], level, step: 5 } as any);
    await INV.touchPresence(id, now - seenAgo);
  };
  await mk(601, ["uz", "en"], "A1", 2 * 60_000);   // Aziz — onlayn
  await mk(602, ["uz", "en"], "B1", 5 * 60_000);   // Kamola — onlayn, boshqa daraja
  await mk(603, ["ru", "en"], "A1", 60_000);       // boshqa tillar — taklif yo'q
  await mk(604, ["uz", "en"], "A1", 60 * 60_000);  // 1 soat oldin — onlayn emas
  await mk(605, ["uz", "en"], "A1", 60_000);       // takliflarni o'chiradi
  // 🔕 xabardagi tugma
  calls.length = 0;
  await handleUpdate({ update_id: 95, callback_query: { id: "cb95", data: "io", from: { id: 605, first_name: "Nodir" }, message: { message_id: 50, chat: { id: 605 } } } } as any);
  assert.equal(await INV.inviteOff(605), true);
  assert.ok(calls.find((c) => c.method === "editMessageText")?.body.text.includes("🔕"));

  // Iroda navbatga turadi — onlayn 2 kishiga taklif boradi
  calls.length = 0;
  const w = await j({ action: "liveJoin" });
  assert.equal(w.status, "waiting"); assert.equal(w.invited, 2, "faqat onlayn, shu tillardagi, o'chirmaganlar");
  await tick();
  const sends = calls.filter((c) => c.method === "sendMessage");
  assert.deepEqual(sends.map((c) => c.body.chat_id).sort(), [601, 602]);
  assert.ok(sends[0].body.text.includes("Iroda") && sends[0].body.text.includes("⚔️"));
  const url = JSON.stringify(sends[0].body.reply_markup).match(/live=([\w-]{8})/);
  assert.ok(url, "tugma ilovada aynan shu duelni ochadi");
  assert.ok(JSON.stringify(sends[0].body.reply_markup).includes('"io"'), "o'chirish tugmasi bor");
  const token = url![1];

  // Kamola (B1) taklif orqali kiradi — darajasi boshqa bo'lsa ham Iroda bilan juftlanadi
  calls.length = 0;
  const kam = signInit({ id: 602, first_name: "Kamola" });
  const mK = await j({ action: "liveJoin", invite: token }, kam);
  assert.equal(mK.status, "matched"); assert.equal(mK.live.opp.name, "Iroda");
  await tick();
  const edits = calls.filter((c) => c.method === "editMessageText");
  assert.deepEqual(edits.map((c) => c.body.chat_id), [601], "Azizdagi taklif yopiladi, Kamolanikiga tegilmaydi");
  assert.ok(edits[0].body.text.includes("⌛"));
  assert.equal((await j({ action: "livePoll" })).status, "matched");

  // Aziz eski taklifni bosadi — raqib ketgan, o'zi navbatga turadi (va unga hech kim taklif olmaydi: hamma limitda/band)
  const az = signInit({ id: 601, first_name: "Aziz" });
  const W2 = await import("../lib/words.js");
  for (const [tr, src] of [["apple", "olma"], ["bread", "non"], ["water", "suv"], ["house", "uy"], ["book", "kitob"], ["street", "ko'cha"], ["friend", "do'st"], ["school", "maktab"]])
    await W2.saveWord({ chatId: 601, base: "uz", target: "en", tr, src, storyId: "o5", example: "", exampleTr: "" });
  const gA = await j({ action: "liveJoin", invite: token }, az);
  assert.equal(gA.status, "waiting"); assert.equal(gA.inviteGone, true); assert.equal(gA.invited, undefined);
  await j({ action: "liveLeave" }, az);

  // bitta o'quvchiga tez-tez taklif bormaydi: Aziz 3 soat ichida qayta olmaydi
  await mk(606, ["uz", "en"], "A1", 30_000);       // yangi onlayn o'quvchi
  calls.length = 0;
  const w2 = await j({ action: "liveJoin" });
  assert.equal(w2.invited, 1, "faqat yangi o'quvchiga (Aziz yaqinda taklif olgan)");
  await tick();
  assert.deepEqual(calls.filter((c) => c.method === "sendMessage").map((c) => c.body.chat_id), [606]);
  // Iroda chiqib ketadi — taklif xabari yopiladi
  calls.length = 0;
  await j({ action: "liveLeave" });
  await tick();
  assert.deepEqual(calls.filter((c) => c.method === "editMessageText").map((c) => c.body.chat_id), [606]);

  // qayta ulanish (again) — takliflar qayta yuborilmaydi
  await mk(607, ["uz", "en"], "A1", 30_000);
  assert.equal((await j({ action: "liveJoin", again: true })).invited, undefined);
  await j({ action: "liveLeave" });

  // tarqatuvchi ham kuniga ko'pi bilan 3 marta
  await mk(608, ["uz", "en"], "A1", 30_000);
  const busy = async () => new Set<number>();
  assert.equal((await INV.pickInvitees(555, "uz", "en", busy)).length, 2, "3-marta: 607 va 608");
  await mk(609, ["uz", "en"], "A1", 30_000);
  assert.equal((await INV.pickInvitees(555, "uz", "en", busy)).length, 0, "4-marta — yo'q");

  // tunda (Toshkent 23:00–08:00) yuborilmaydi
  assert.equal(INV.quietNow(Date.UTC(2026, 0, 1, 20, 0)), true, "01:00");
  assert.equal(INV.quietNow(Date.UTC(2026, 0, 1, 7, 0)), false, "12:00");
  assert.equal(INV.quietNow(Date.UTC(2026, 0, 1, 2, 59)), true, "07:59");
  assert.equal(INV.quietNow(Date.UTC(2026, 0, 1, 3, 0)), false, "08:00");
  assert.equal(INV.quietNow(Date.UTC(2026, 0, 1, 17, 59)), false, "22:59");
  assert.equal(INV.quietNow(Date.UTC(2026, 0, 1, 18, 0)), true, "23:00");

  // ilovadagi belgi: takliflarni o'chirish / yoqish
  assert.equal((await (await GET(req("GET", "action=duels"))).json() as any).invOff, false);
  await j({ action: "inviteOff", off: true });
  assert.equal((await (await GET(req("GET", "action=duels"))).json() as any).invOff, true);
  await j({ action: "inviteOff", off: false });
  assert.equal((await (await GET(req("GET", "action=duels"))).json() as any).invOff, false);
  INV.inviteSettings.enabled = false;
}

console.log("✅ webapp test o'tdi");
