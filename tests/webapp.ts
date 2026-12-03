// Mini App: imzo tekshiruvi, streak, API va bot tugmasi.
import assert from "node:assert";
import { createHmac } from "node:crypto";
process.env.TELEGRAM_BOT_TOKEN = "123:TEST";
process.env.APP_URL = "https://example.test/app.html";
delete process.env.GEMINI_API_KEY;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.BLOB_READ_WRITE_TOKEN;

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

console.log("✅ webapp test o'tdi");
