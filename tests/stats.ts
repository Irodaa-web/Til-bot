// 📊 Savollar statistikasi va 👥 yosh guruhi.
import assert from "node:assert";
process.env.GEMINI_API_KEY = "test-dummy";
for (const k of ["ANTHROPIC_API_KEY", "BLOB_READ_WRITE_TOKEN", "MONGODB_URI"]) delete process.env[k];

let lastPrompt = "";
globalThis.fetch = (async (_url: string, init: any) => {
  const body = JSON.parse(init.body);
  lastPrompt = body.contents[0].parts[0].text;
  return new Response(JSON.stringify({ error: { message: "high demand" } }), { status: 503 });
}) as any;

const st = await import("../lib/itemstats.js");

// ---- point-biserial: kuchli o'quvchilar yaxshi savolni topadi, "kaliti xato" savolda esa adashadi ----
const rs: any[] = [];
for (let u = 0; u < 40; u++) {
  const ability = u / 39; // 0..1
  const good = ability > 0.3;            // kuchlilar to'g'ri
  const miskeyed = ability < 0.4;        // kalit xato: kuchsizlar "to'g'ri" deb hisoblanadi
  const easy = true;
  rs.push(...st.withRest([
    { key: "good", kind: "quiz", label: "good", correct: good },
    { key: "bad", kind: "quiz", label: "bad", correct: miskeyed },
    { key: "easy", kind: "quiz", label: "easy", correct: easy },
    { key: "f1", kind: "quiz", label: "f", correct: ability > 0.5 },
    { key: "f2", kind: "quiz", label: "f", correct: ability > 0.2 },
  ]));
}
for (let k = 0; k < rs.length; k += 50) await st.recordItems(rs.slice(k, k + 50));
const m = await st.getStats(["good", "bad", "easy"]);
assert.equal(m.get("good")!.n, 40);
assert.ok(m.get("good")!.rpb! > 0.4, `yaxshi savol ajrata oladi: ${m.get("good")!.rpb}`);
assert.ok(m.get("bad")!.rpb! < 0, `kaliti xato savolda rpb manfiy: ${m.get("bad")!.rpb}`);
assert.equal(m.get("easy")!.rpb, null, "hamma topgan savolda korrelyatsiya yo'q");
const bad = await st.badKeys(["good", "bad", "easy"]);
assert.deepEqual([...bad], ["bad"], "faqat kaliti xato savol chetlatiladi");
assert.equal(st.isBad({ key: "x", kind: "quiz", label: "", n: 5, p: 0, rpb: -1 }), false, "kam javob bilan hukm chiqarilmaydi");

// ---- tushunish savollari: yomon savol berilmaydi ----
const qz = await import("../lib/quiz.js");
const quiz = { storyId: "s1", source: "ai" as const, questions: [0, 1, 2].map((i) => ({ type: "detail" as const, q: `Q${i}`, options: ["a", "b", "c"], answer: 0, evidence: 0 })) };
let s = qz.startQuiz(quiz, new Set([1]));
assert.deepEqual(s.questions.map((q) => q.q), ["Q0", "Q2"]);
assert.deepEqual(s.questions.map((q) => q.oi), [0, 2], "statistika kaliti asl tartib bo'yicha");
s = qz.startQuiz(quiz, new Set([0, 1]));
assert.equal(s.questions.length, 3, "2 tadan kam qolsa — hammasi beriladi");

// ---- daraja testi to'plami ----
const lt = await import("../lib/leveltest.js");
const bank = lt.bankTest();
assert.ok(bank.every((q) => lt.isBankQuestion(q)));
const one = new Set([lt.bankKey(bank[0])]);
assert.equal(lt.withoutBad(bank, one).length, bank.length - 1);
const many = new Set(bank.filter((q) => q.level === "A1").slice(0, 3).map(lt.bankKey));
assert.equal(lt.withoutBad(bank, many).length, bank.length, "darajada 4 tadan kam qolsa — chetlatilmaydi");

// ---- 👥 yosh guruhi: faqat qahramon, til darajasi o'zgarmaydi ----
const { generateStory, AGE_GUIDE } = await import("../lib/agent.js");
await generateStory("A2", undefined, undefined, "uz", "en", { age: "teen" });
assert.ok(lastPrompt.includes(AGE_GUIDE.teen), "yosh guruhi promptda");
assert.ok(/keep the language exactly at A2/.test(lastPrompt));
assert.ok(!/Main character: /.test(lastPrompt), "tasodifiy qahramon o'rniga yoshga mos qahramon");
await generateStory("A2", undefined, undefined, "uz", "en", {});
assert.ok(/Main character: /.test(lastPrompt) && !lastPrompt.includes("teenager"));

const { savePrefs, loadPrefs } = await import("../lib/store.js");
await savePrefs(1, { level: "B1", step: 5, base: "uz", target: "en", age: "mature" });
assert.equal((await loadPrefs(1))?.age, "mature");
console.log("✅ stats test o'tdi");
