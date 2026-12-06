// Tushunish savollari: AI yozgan savollar ikkinchi "kalitsiz" yechish bilan tekshiriladi.
import assert from "node:assert";
process.env.GEMINI_API_KEY = "test-dummy";
delete process.env.MONGODB_URI;
delete process.env.ANTHROPIC_API_KEY;

let mismatch: number[] = [];
const qs = Array.from({ length: 6 }, (_, i) => ({
  type: "detail", q: `Question ${i}?`, options: [`right ${i}`, `wrong ${i}a`, `wrong ${i}b`], answer: 0, evidence: i % 4,
}));
let calls = 0;
globalThis.fetch = (async (_url: string, init: any) => {
  calls++;
  const body = JSON.parse(init.body);
  const sys = body.systemInstruction.parts[0].text as string;
  const out = sys.includes("examiner")
    ? { questions: qs }
    : { answers: qs.map((_, i) => (mismatch.includes(i) ? 1 : 0)) };
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
}) as any;

const { getQuiz } = await import("../lib/quiz.js");
const { offlineStory } = await import("../lib/offline.js");
const base = offlineStory(5)!;
const story = (id: string) => ({ ...base, id, level: "B1" as const });

mismatch = [2];
let q = await getQuiz(story("t1"));
assert.equal(q?.source, "ai");
assert.equal(q!.questions.length, 5, "B1 — 5 ta savol");
assert.ok(!q!.questions.some((x) => x.q === "Question 2?"), "tekshiruvdan o'tmagan savol tashlanadi");

const before = calls;
q = await getQuiz(story("t1"));
assert.equal(calls, before, "savollar keshdan olinadi — AI qayta chaqirilmaydi");

mismatch = [1, 3];
q = await getQuiz(story("t2"));
assert.equal(q?.source, "words", "yetarli tekshirilgan savol bo'lmasa — zaxira savollar");
console.log("✅ quiz-ai test o'tdi");
