import { agentName, callGemini } from "./agent.js";
import { createHash } from "node:crypto";
import { LEVELS, type Lang, type Level } from "./types.js";

/**
 * Darajani aniqlash testi — moslashuvchan (CAT): 30 ta savollik to'plam (A1..C1, har darajadan 6 ta),
 * foydalanuvchiga har javobdan keyin o'z darajasiga eng yaqin savol beriladi, 12–20 ta savolda to'xtaydi.
 * Baholash: 3 parametrli IRT modeli (qiyinlik = daraja, taxmin qilish ehtimoli 20%), natija — ehtimollik bo'yicha
 * eng katta daraja va yaqin qo'shni daraja ("A2, B1 ga yaqin").
 * AI ulangan bo'lsa — har safar yangi to'plam; AI band bo'lsa — ingliz tili uchun tayyor to'plam.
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
  ["A1", "They ___ from Spain.", ["are", "is", "am", "be"]],
  ["A1", "___ you like coffee?", ["Do", "Does", "Are", "Is"]],
  ["A1", "My sister works in a hospital. She is a ___.", ["nurse", "teacher", "driver", "farmer"]],
  ["A2", "I ___ TV when you called me.", ["was watching", "watched", "am watching", "watch"]],
  ["A2", "We need to ___ the bus at the next stop.", ["get off", "get up", "get over", "get by"]],
  ["A2", "She has ___ been to London — she wants to go one day.", ["never", "ever", "yet", "just"]],
  ["B1", "The film was ___ boring that I fell asleep.", ["so", "such", "too", "very"]],
  ["B1", "You ___ wear a uniform at our school — it's the rule.", ["have to", "might", "would", "could"]],
  ["B1", "I'm not used to ___ up so early.", ["getting", "get", "got", "be got"]],
  ["B2", "The report ___ by the time the manager arrives tomorrow.", ["will have been finished", "will finish", "has finished", "is finishing"]],
  ["B2", "She denied ___ the money.", ["taking", "to take", "take", "to taking"]],
  ["B2", "His argument doesn't ___ water — there is no evidence for it.", ["hold", "keep", "carry", "bring"]],
  ["C1", "Had I known about the delay, I ___ a later train.", ["would have taken", "would take", "had taken", "will have taken"]],
  ["C1", "The new policy was met with widespread ___ among the staff.", ["resentment", "resemblance", "residence", "resilience"]],
  ["C1", "With her talent and hard work, she is ___ to succeed.", ["bound", "bond", "bounded", "binding"]],
];

/** Tayyor to'plamdagi savol kaliti (statistika uchun). AI savollari har safar yangi — ularga kalit yo'q. */
export const bankKey = (q: { level: Level; question: string }) =>
  `test:en:${q.level}:${createHash("sha1").update(q.question).digest("hex").slice(0, 12)}`;
const BANK_KEYS = new Set<string>();
export const isBankQuestion = (q: { level: Level; question: string }) => {
  if (!BANK_KEYS.size) for (const [level, question] of ENGLISH_BANK) BANK_KEYS.add(bankKey({ level, question }));
  return BANK_KEYS.has(bankKey(q));
};

/** Statistika bo'yicha yomon savollarni chiqaradi — har darajada kamida 4 ta qoladi. */
export function withoutBad(questions: TestQuestion[], bad: Set<string>): TestQuestion[] {
  const keep = questions.filter((q) => !bad.has(bankKey(q)));
  return LEVELS.every((l) => keep.filter((q) => q.level === l).length >= 4) ? keep : questions;
}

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

/** AI javobini tekshiradi: 20+ savol, har darajada kamida 4 ta, har birida 4 xil variant, to'g'ri javob 0..3, darajalar to'g'ri. */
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
    return qs.length >= 20 && perLevel.every((n) => n >= 4) ? qs : null;
  } catch {
    return null;
  }
}

export async function makeTest(base: Lang, target: Lang): Promise<{ questions: TestQuestion[]; source: "ai" | "bank" } | null> {
  if (agentName() === "gemini") {
    const T = LANG_EN[target];
    const system = `You write a ${T} placement test for learners whose native language is ${LANG_EN[base]}.
Return exactly 30 multiple-choice questions, 6 for each CEFR level: A1, A2, B1, B2, C1 (in this order).
Mix grammar (fill the gap ___ in a sentence) and vocabulary (meaning, opposite, the right word in context).
Questions and options are in ${T}. Each question has exactly 4 different options and exactly one correct answer ("answer" = its index 0-3).
Make the difficulty match the level precisely; avoid ambiguous questions.`;
    const raw = await callGemini(system, `Write the test now. Vary the topics (seed ${Math.floor(Math.random() * 1e6)}).`, undefined, (r) => parseTest(r) !== null, SCHEMA);
    const qs = raw ? parseTest(raw) : null;
    if (qs) return { questions: qs, source: "ai" };
  }
  return target === "en" ? { questions: bankTest(), source: "bank" } : null;
}

// ---------------- baholash (IRT, 3 parametrli model) ----------------
/** Savolning ajratish kuchi, taxmin qilish ehtimoli va qiyinlik siljishi (daraja L dagi odam L savollarining ~75% ini topadi). */
export const IRT = { a: 1.7, c: 0.2, off: 0.4 };
/** Qobiliyat shkalasi: 0 = A1, 1 = A2, ... 4 = C1. Boshlang'ich taxmin — A2/B1 oralig'i. */
const GRID = Array.from({ length: 61 }, (_, i) => -1 + i * 0.1);
const PRIOR = GRID.map((g) => Math.exp(-((g - 1.5) ** 2) / (2 * 1.6 ** 2)));
/** Test tugashi: kamida 12 ta savol va aniqlik yetarli (sd < 0.45), yoki 20 ta savol. */
export const CAT = { min: 12, max: 20, sd: 0.45 };

export interface Estimate {
  theta: number;
  sd: number;
  level: Level;
  /** Ehtimoli 25% dan katta bo'lgan qo'shni daraja — "B1 ga yaqin". */
  near: Level | null;
  /** Har bir darajaning ehtimoli (0..1). */
  probs: number[];
}

export const pCorrect = (theta: number, levelIdx: number) =>
  IRT.c + (1 - IRT.c) / (1 + Math.exp(-IRT.a * (theta - (levelIdx - IRT.off))));

export function estimate(responses: { level: Level; correct: boolean }[]): Estimate {
  const w = GRID.map((g, i) => {
    let x = PRIOR[i];
    for (const r of responses) {
      const p = pCorrect(g, LEVELS.indexOf(r.level));
      x *= r.correct ? p : 1 - p;
    }
    return x;
  });
  const sum = w.reduce((a, b) => a + b, 0);
  const post = w.map((x) => x / sum);
  const theta = GRID.reduce((a, g, i) => a + g * post[i], 0);
  const sd = Math.sqrt(GRID.reduce((a, g, i) => a + (g - theta) ** 2 * post[i], 0));
  const probs = LEVELS.map(() => 0);
  GRID.forEach((g, i) => { probs[Math.min(4, Math.max(0, Math.round(g + 1e-9)))] += post[i]; });
  const best = probs.indexOf(Math.max(...probs));
  const nb = [best - 1, best + 1].filter((i) => i >= 0 && i < LEVELS.length).sort((x, y) => probs[y] - probs[x])[0];
  return { theta, sd, level: LEVELS[best], near: probs[nb] >= 0.25 ? LEVELS[nb] : null, probs };
}

/** Keyingi savol darajasi: hozirgi taxminga eng yaqin, hali savoli qolgan daraja. */
export function nextLevelToAsk(theta: number, left: number[]): number {
  let best = -1;
  for (let l = 0; l < left.length; l++) {
    if (left[l] > 0 && (best < 0 || Math.abs(l - IRT.off - theta) < Math.abs(best - IRT.off - theta))) best = l;
  }
  return best;
}

// ---------------- test sessiyasi (serverda) ----------------
/** Har bir savolga vaqt (ms). Ilova shuni ko'rsatadi, server esa tarmoq kechikishi uchun 5 soniya qo'shib tekshiradi. */
export const TIME_LIMIT = 60_000;

export interface TestState {
  questions: TestQuestion[];
  /** Har darajada hali berilmagan savollar (tartib raqamlari). */
  left: number[][];
  responses: { qi: number; level: Level; correct: boolean }[];
  current: { qi: number; at: number } | null;
  done: boolean;
  result?: { level: Level; near: Level | null; sure: number; correct: number; total: number };
}

export function startTest(questions: TestQuestion[]): TestState {
  const left = LEVELS.map((l) => questions.map((q, i) => (q.level === l ? i : -1)).filter((i) => i >= 0));
  for (const arr of left) fisherYates(arr);
  return { questions, left, responses: [], current: null, done: false };
}

/** Keyingi savol darajasi; -1 — test tugadi (yetarli aniqlik, 20 ta savol yoki savol qolmadi). */
function pickLevel(st: TestState): number {
  const e = estimate(st.responses);
  const n = st.responses.length;
  if (n >= CAT.max || (n >= CAT.min && e.sd < CAT.sd)) return -1;
  return nextLevelToAsk(e.theta, st.left.map((x) => x.length));
}

/** Teng ehtimolli aralashtirish (sort(random) to'g'ri javobni ko'pincha joyida qoldiradi). */
function fisherYates<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const shuffled = (n: number) => fisherYates(Array.from({ length: n }, (_, i) => i));

/**
 * Keyingi savol (javobsiz). Javob berilmagan savol bo'lsa — o'shani qaytaradi (qayta so'rab osonrog'ini olib bo'lmaydi).
 * Test tugagan bo'lsa — { done: true }.
 */
export function nextQuestion(st: TestState, now = Date.now()) {
  if (st.done) return { done: true as const };
  if (!st.current) {
    const l = pickLevel(st);
    if (l < 0) return { done: true as const };
    st.current = { qi: st.left[l].pop()!, at: now };
  }
  const q = st.questions[st.current.qi];
  const order = shuffled(q.options.length);
  return {
    done: false as const, qi: st.current.qi, n: st.responses.length + 1, max: CAT.max,
    question: q.question, options: order.map((k) => ({ k, text: q.options[k] })),
    timeLeft: Math.max(0, TIME_LIMIT - (now - st.current.at)),
  };
}

/** Javobni tekshiradi. Vaqt o'tgan bo'lsa — xato hisoblanadi. */
export function answerQuestion(st: TestState, qi: unknown, choice: unknown, now = Date.now()) {
  if (st.done || !st.current || qi !== st.current.qi) return null;
  const q = st.questions[st.current.qi];
  const timeout = now - st.current.at > TIME_LIMIT + 5000;
  const correct = !timeout && choice === q.answer;
  st.responses.push({ qi: st.current.qi, level: q.level, correct });
  st.current = null;
  return { correct, answer: q.answer, timeout };
}

/** Testni yakunlaydi (faqat to'xtash sharti bajarilgan bo'lsa). */
export function finishTest(st: TestState) {
  if (st.result) return st.result;
  if (st.current || pickLevel(st) >= 0) return null;
  const e = estimate(st.responses);
  st.done = true;
  st.result = {
    level: e.level, near: e.near, sure: Math.round(e.probs[LEVELS.indexOf(e.level)] * 100),
    correct: st.responses.filter((r) => r.correct).length, total: st.responses.length,
  };
  return st.result;
}
