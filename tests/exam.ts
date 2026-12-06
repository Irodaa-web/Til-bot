// 🎓 Daraja imtihoni: kirish shartlari, AI savollarini tekshirish, javoblar serverda, 48 soat, daraja oshishi.
import assert from "node:assert";
import { createHmac } from "node:crypto";
process.env.TELEGRAM_BOT_TOKEN = "123:TEST";
process.env.GEMINI_API_KEY = "test-dummy";
for (const k of ["ANTHROPIC_API_KEY", "BLOB_READ_WRITE_TOKEN", "MONGODB_URI"]) delete process.env[k];

let bad: number[] = []; // tekshiruvchi "boshqacha" yechadigan savollar
let busy = false;
const mkQ = (n: number, opts: number, tag: string, ev = false) =>
  Array.from({ length: n }, (_, i) => ({ q: `${tag} ${i} ___`, options: Array.from({ length: opts }, (_, k) => `${tag}${i}-${k}`), answer: 0, ...(ev ? { evidence: i % 6 } : {}) }));
let lastQs: string[] = [];
globalThis.fetch = (async (url: string, init: any) => {
  if (!String(url).includes("generativelanguage")) return new Response(JSON.stringify({ ok: true, result: {} }));
  if (busy) return new Response(JSON.stringify({ error: { message: "high demand" } }), { status: 503 });
  const body = JSON.parse(init.body);
  const sys: string = body.systemInstruction.parts[0].text;
  const user: string = body.contents[0].parts[0].text;
  let out: any;
  if (sys.includes("reading text")) out = { sentences: Array.from({ length: 8 }, (_, i) => `Sentence ${i}.`), questions: mkQ(7, 3, "R", true) };
  else if (sys.includes("examiner")) out = { vocab: mkQ(13, 4, "V"), grammar: mkQ(13, 4, "G") };
  else {
    const qs = [...user.matchAll(/^\d+\. (.*)$/gm)].map((m) => m[1]);
    lastQs = qs;
    out = { answers: qs.map((q) => { const opts = user.split(q)[1].split("\n").slice(1, 5); const k = opts.findIndex((o) => /-0$/.test(o.trim())); return bad.some((b) => q === `V ${b} ___`) ? (k + 1) % 4 : k; }) };
  }
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
}) as any;

const ex = await import("../lib/exam.js");
const { GET, POST } = await import("../api/app.js");
const { savePrefs } = await import("../lib/store.js");
const { getProgress, saveProgress } = await import("../lib/progress.js");
const voc = await import("../lib/vocab.js");
const syl = await import("../lib/syllabus.js");

function signInit(user: object) {
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), query_id: "q", user: JSON.stringify(user) });
  const check = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("\n");
  p.set("hash", createHmac("sha256", createHmac("sha256", "WebAppData").update("123:TEST").digest()).update(check).digest("hex"));
  return p.toString();
}
const init = signInit({ id: 901, first_name: "T" });
const req = (method: string, query: string, body?: unknown) => new Request(`https://x.test/api/app${query ? "?" + query : ""}`, {
  method, headers: { "x-init-data": init, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
});
const post = async (b: unknown) => { const r = await POST(req("POST", "", b)); return { status: r.status, data: await r.json() as any }; };

// ---- savol tozalash ----
assert.equal(ex.cleanQuestion({ q: "a", options: ["x", "X", "y", "z"], answer: 0 }, "vocab", 4), null, "takror variant");
assert.equal(ex.cleanQuestion({ q: "a", options: ["x", "y", "z"], answer: 0 }, "vocab", 4), null, "3 variant — yaroqsiz");
assert.equal(ex.cleanQuestion({ q: "a", options: ["x", "y", "z"], answer: 0, evidence: 5 }, "reading", 3, 4), null, "dalil-gap matnda yo'q");
assert.ok(ex.cleanQuestion({ q: "a", options: ["x", "y", "z", "w"], answer: 3 }, "grammar", 4));

// ---- kirish shartlari ----
await savePrefs(901, { base: "uz", target: "en", level: "A1", step: 5 } as any);
let me = await (await GET(req("GET", "action=me"))).json();
assert.equal(me.exam.ready, false);
assert.deepEqual(me.exam.items.map((x: any) => x.id), ["stories", "words", "reading"]);
let r = await post({ action: "examStart" });
assert.equal(r.status, 409); assert.equal(r.data.error, "not_ready", "shartlar bajarilmasa — imtihon yo'q");

let p = await getProgress(901, "A1");
p.levelStories = 15; p.reading = { right: 8, total: 10 };
await saveProgress(p);
const words = syl.levelWords("en", "A1");
const need = Math.ceil(words.length * 0.8);
assert.equal((await post({ action: "examStart" })).data.error, "not_ready", "so'zlar o'zlashtirilmagan");
for (let k = 0; k < need; k += 50) for (const d of ["2026-01-01", "2026-01-02"])
  await voc.recordResults(901, "en", words.slice(k, Math.min(need, k + 50)).map((lemma) => ({ lemma, ok: true, typed: true })), d);
me = await (await GET(req("GET", "action=me"))).json();
assert.equal(me.exam.ready, true, "hammasi bajarildi — imtihonga ruxsat");

// ---- AI band — urinish hisoblanmaydi ----
busy = true;
r = await post({ action: "examStart" });
assert.equal(r.status, 503);
busy = false;
me = await (await GET(req("GET", "action=me"))).json();
assert.equal(me.exam.retakeAt, null, "AI band bo'lsa — 48 soat boshlanmaydi");

// ---- tekshiruvdan o'tmagan savollar tashlanadi ----
bad = [0, 1];
r = await post({ action: "examStart" });
assert.equal(r.status, 200);
const z = r.data;
assert.equal(z.qs.length, 25);
assert.ok(!z.qs.some((q: any) => q.q === "V 0 ___" || q.q === "V 1 ___"), "kalitsiz yechimga mos kelmagan savol imtihonga tushmaydi");
assert.ok(!JSON.stringify(z).includes('"answer"'), "javoblar ilovaga yuborilmaydi");
assert.deepEqual([...new Set(z.qs.map((q: any) => q.section))], ["vocab", "grammar", "reading"]);
assert.equal(z.text.length, 8);

// qayta bosilsa — o'sha imtihon davom etadi (yangi savollar olib bo'lmaydi)
const again = await post({ action: "examStart" });
assert.equal(again.data.sid, z.sid); assert.equal(again.data.resumed, true);

// javob berish: faqat bir marta; to'g'ri javob — "-0" bilan tugagan variant
const pick = (q: any, right: boolean) => q.options.findIndex((o: string) => (/-0$/.test(o)) === right);
let i = 0;
for (const q of z.qs) {
  // grammatikada 4 ta xato (60%) — yiqiladi
  const right = !(q.section === "grammar" && i++ < 4);
  const a = await post({ action: "examAnswer", sid: z.sid, id: q.id, choice: pick(q, right) });
  assert.deepEqual(a.data, { ok: true }, "imtihonda natija darhol aytilmaydi");
}
assert.equal((await post({ action: "examAnswer", sid: z.sid, id: 0, choice: 0 })).status, 400, "javobni o'zgartirib bo'lmaydi");
let f = await post({ action: "examFinish", sid: z.sid });
assert.equal(f.data.passed, false, "bitta bo'lim 70% dan past — yiqiladi");
assert.deepEqual(f.data.sections.grammar, { score: 6, total: 10 });
assert.equal(f.data.sections.vocab.score, 10);
assert.ok(f.data.retakeAt > Date.now() + 47 * 3600_000);
me = await (await GET(req("GET", "action=me"))).json();
assert.equal(me.prefs.level, "A1");
assert.ok(me.exam.retakeAt, "48 soat kutish");
assert.equal((await post({ action: "examStart" })).data.error, "cooldown");

// ---- 48 soatdan keyin — yangi imtihon, o'tsa daraja oshadi ----
p = await getProgress(901, "A1");
p.examAt = new Date(Date.now() - 49 * 3600_000);
await saveProgress(p);
bad = [];
const z2 = (await post({ action: "examStart" })).data;
assert.notEqual(z2.sid, z.sid);
for (const q of z2.qs) await post({ action: "examAnswer", sid: z2.sid, id: q.id, choice: pick(q, true) });
f = await post({ action: "examFinish", sid: z2.sid });
assert.equal(f.data.passed, true);
assert.equal(f.data.levelUp, "A2");
assert.equal((await post({ action: "examFinish", sid: z2.sid })).data.levelUp, null, "ikki marta oshmaydi");
me = await (await GET(req("GET", "action=me"))).json();
assert.equal(me.prefs.level, "A2");
assert.equal(me.unlocked, "A2");
assert.equal(me.exam.items.find((x: any) => x.id === "stories").have, 0, "yangi darajada hisob noldan");
assert.equal(me.exam.retakeAt, null, "o'tgandan keyin yangi darajada kutish yo'q");

// ---- vaqt tugagach javob qabul qilinmaydi ----
const st = ex.startExam({ level: "A1", target: "en", text: ["a"], questions: [{ section: "vocab", q: "x", options: ["a", "b", "c", "d"], answer: 0 }] }, 0);
assert.equal(ex.answerExam(st, 0, 0, 31 * 60_000), "time_up");
assert.equal(ex.finishExam(st).passed, false);

console.log("✅ exam test o'tdi");
