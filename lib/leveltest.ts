import { agentName, callGemini } from "./agent.js";
import { LEVELS, type Lang, type Level } from "./types.js";

/**
 * Darajani aniqlash testi: 15 ta savol (A1..C1, har darajadan 3 ta), har birida 4 variant.
 * AI ulangan bo'lsa — har safar yangi test; AI band bo'lsa — ingliz tili uchun tayyor test.
 */
export interface TestQuestion {
  level: Level;
  question: string;
  options: string[];
  /** To'g'ri variantning tartib raqami (0..3). */
  answer: number;
}

const LANG_EN: Record<Lang, string> = { uz: "Uzbek", ru: "Russian", en: "English" };

/** Ingliz tili uchun tayyor test (AI ishlamasa). Birinchi variant — to'g'risi, ilovada aralashtiriladi. */
const ENGLISH_BANK: [Level, string, string[]][] = [
  ["A1", "I ___ a student.", ["am", "is", "are", "be"]],
  ["A1", "She ___ two brothers.", ["has", "have", "is", "does"]],
  ["A1", "What is the opposite of \"cheap\"?", ["expensive", "small", "new", "early"]],
  ["A2", "Yesterday we ___ to the cinema.", ["went", "go", "gone", "going"]],
  ["A2", "This bag is ___ than that one.", ["heavier", "heavy", "more heavy", "heaviest"]],
  ["A2", "There isn't ___ milk in the fridge.", ["any", "some", "many", "a"]],
  ["B1", "If it rains tomorrow, we ___ at home.", ["will stay", "stayed", "would stay", "staying"]],
  ["B1", "I have lived here ___ 2019.", ["since", "for", "from", "during"]],
  ["B1", "We ran ___ of sugar, so I went to the shop.", ["out", "away", "off", "over"]],
  ["B2", "By the time we arrived, the film ___.", ["had already started", "already started", "has already started", "was already start"]],
  ["B2", "I wish I ___ more time to travel.", ["had", "have", "will have", "having"]],
  ["B2", "The meeting was ___ because the manager was ill.", ["called off", "called up", "called out", "called back"]],
  ["C1", "No sooner ___ the house than it started to rain.", ["had I left", "I had left", "did I leave", "I left"]],
  ["C1", "Her explanation was so ___ that nobody could follow it.", ["convoluted", "concise", "lucid", "candid"]],
  ["C1", "He has been working ___ — he hasn't taken a day off in months.", ["around the clock", "on the dot", "out of the blue", "under the weather"]],
];

export function bankTest(): TestQuestion[] {
  return ENGLISH_BANK.map(([level, question, options]) => ({ level, question, options, answer: 0 }));
}

const SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          level: { type: "string" },
          question: { type: "string" },
          options: { type: "array", items: { type: "string" } },
          answer: { type: "integer" },
        },
        required: ["level", "question", "options", "answer"],
        additionalProperties: false,
      },
    },
  },
  required: ["questions"],
  additionalProperties: false,
} as const;

/** AI javobini tekshiradi: 10+ savol, har birida 4 xil variant, to'g'ri javob 0..3, darajalar to'g'ri. */
export function parseTest(raw: string): TestQuestion[] | null {
  try {
    const data = JSON.parse(raw);
    const qs: TestQuestion[] = (data.questions ?? [])
      .filter((q: any) =>
        LEVELS.includes(q?.level) && typeof q.question === "string" && q.question.trim() &&
        Array.isArray(q.options) && q.options.length === 4 && new Set(q.options.map((o: string) => String(o).trim().toLowerCase())).size === 4 &&
        Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3)
      .map((q: any) => ({ level: q.level, question: q.question.trim(), options: q.options.map((o: string) => String(o).trim()), answer: q.answer }));
    const perLevel = LEVELS.map((l) => qs.filter((q) => q.level === l).length);
    return qs.length >= 10 && perLevel.every((n) => n >= 2) ? qs : null;
  } catch {
    return null;
  }
}

export async function makeTest(base: Lang, target: Lang): Promise<{ questions: TestQuestion[]; source: "ai" | "bank" } | null> {
  if (agentName() === "gemini") {
    const T = LANG_EN[target];
    const system = `You write a ${T} placement test for learners whose native language is ${LANG_EN[base]}.
Return exactly 15 multiple-choice questions, 3 for each CEFR level: A1, A2, B1, B2, C1 (in this order).
Mix grammar (fill the gap ___ in a sentence) and vocabulary (meaning, opposite, the right word in context).
Questions and options are in ${T}. Each question has exactly 4 different options and exactly one correct answer ("answer" = its index 0-3).
Make the difficulty match the level precisely; avoid ambiguous questions.`;
    const raw = await callGemini(system, `Write the test now. Vary the topics (seed ${Math.floor(Math.random() * 1e6)}).`, undefined, (r) => parseTest(r) !== null, SCHEMA);
    const qs = raw ? parseTest(raw) : null;
    if (qs) return { questions: qs, source: "ai" };
  }
  return target === "en" ? { questions: bankTest(), source: "bank" } : null;
}

/**
 * Natijadan daraja: pastdan yuqoriga — har darajada 3 tadan kamida 2 tasi to'g'ri bo'lsa, o'sha daraja o'tilgan.
 * Birinchi "yiqilgan" darajada to'xtaymiz.
 */
export function scoreTest(questions: Pick<TestQuestion, "level">[], correct: boolean[]): Level {
  let result: Level = "A1";
  for (const level of LEVELS) {
    const idx = questions.map((q, i) => (q.level === level ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) continue;
    const ok = idx.filter((i) => correct[i]).length;
    if (ok / idx.length >= 0.66) result = level;
    else break;
  }
  return result;
}
