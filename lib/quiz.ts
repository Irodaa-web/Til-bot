import { agentName, callGemini } from "./agent.js";
import { getDb, useMongo } from "./mongo.js";
import { STOP } from "./practice.js";
import type { Lang, Level, Story } from "./types.js";

/**
 * 🧠 Tushunish savollari (reading comprehension) — hikoya oxirigacha o'qilgandan keyin.
 * Savollar o'rganilayotgan tildagi TO'LIQ matn bo'yicha (Cambridge reading uslubida, 3 variant A/B/C).
 * Halollik:
 *  - to'g'ri javob faqat serverda; har savolga bitta javob hisoblanadi;
 *  - AI yozgan savollarni ikkinchi marta "kalitsiz" yechtirib tekshiramiz — javobi mos kelmagan savol tashlanadi;
 *  - har javob matndagi dalil-gapga bog'langan (javobdan keyin o'quvchiga ko'rsatiladi).
 */
export interface QuizQuestion {
  /** detail — matndagi fakt; vocab — so'zning matndagi ma'nosi; inference — xulosa; main — asosiy fikr. */
  type: "detail" | "vocab" | "inference" | "main";
  q: string;
  options: string[];
  answer: number;
  /** Dalil-gap (story.sentences dagi indeks). */
  evidence: number;
  /** Zaxira savollarda: ma'nosi so'ralayotgan so'z (q — shu so'z turgan gap). */
  word?: string;
}
export interface Quiz {
  storyId: string;
  source: "ai" | "words";
  questions: QuizQuestion[];
}

/** Darajaga qarab savollar soni va turlari. */
export const QUIZ_SIZE: Record<Level, number> = { A1: 3, A2: 4, B1: 5, B2: 5, C1: 5 };
const TYPES_FOR: Record<Level, string> = {
  A1: "mostly 'detail' questions (who / where / what / when), plus one 'vocab' question",
  A2: "'detail' questions and one 'vocab' question; at most one easy 'inference' question",
  B1: "a mix: 2 'detail', 1 'vocab', 1 'inference' (feelings, reasons), 1 'main' (main idea / best title)",
  B2: "a mix: 1 'detail', 1 'vocab', 2 'inference' (attitude, implied meaning), 1 'main'",
  C1: "a mix: 1 'detail', 1 'vocab' (nuance), 2 'inference' (attitude, implication, purpose), 1 'main'",
};
function fisherYates<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const LANG_EN: Record<Lang, string> = { uz: "Uzbek", ru: "Russian", en: "English" };

const SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["detail", "vocab", "inference", "main"] },
          q: { type: "string" },
          options: { type: "array", items: { type: "string" } },
          answer: { type: "integer" },
          evidence: { type: "integer" },
        },
        required: ["type", "q", "options", "answer", "evidence"],
        additionalProperties: false,
      },
    },
  },
  required: ["questions"],
  additionalProperties: false,
} as const;

const CHECK_SCHEMA = {
  type: "object",
  properties: { answers: { type: "array", items: { type: "integer" } } },
  required: ["answers"],
  additionalProperties: false,
} as const;

const low = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();

/** AI javobini tekshiradi: 3 xil variant, javob 0..2, dalil-gap matnda bor. */
export function parseQuiz(raw: string, nSent: number): QuizQuestion[] | null {
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data?.questions)) return null;
    const out: QuizQuestion[] = [];
    for (const x of data.questions) {
      const options = Array.isArray(x?.options) ? x.options.map((o: unknown) => String(o ?? "").trim().slice(0, 160)) : [];
      const q = String(x?.q ?? "").trim().slice(0, 300);
      if (!q || options.length !== 3 || options.some((o: string) => !o)) continue;
      if (new Set(options.map(low)).size !== 3) continue;
      if (!Number.isInteger(x.answer) || x.answer < 0 || x.answer > 2) continue;
      if (!Number.isInteger(x.evidence) || x.evidence < 0 || x.evidence >= nSent) continue;
      const type = ["detail", "vocab", "inference", "main"].includes(x.type) ? x.type : "detail";
      out.push({ type, q, options, answer: x.answer, evidence: x.evidence });
    }
    return out.length ? out : null;
  } catch {
    return null;
  }
}

const numbered = (sentences: string[]) => sentences.map((s, i) => `[${i}] ${s}`).join("\n");

/** AI savollari: yozish + kalitsiz qayta yechib tekshirish. */
async function aiQuiz(story: Story, level: Level): Promise<QuizQuestion[] | null> {
  const sents = story.sentences ?? [];
  const T = LANG_EN[story.target ?? "en"];
  const n = QUIZ_SIZE[level];
  const system = `You are a Cambridge English reading examiner. You write reading-comprehension questions in ${T} for a ${level} learner (native language: ${LANG_EN[story.base ?? "uz"]}).
Rules:
- Write ${n + 1} questions about the text, ${TYPES_FOR[level]}.
- Each question has exactly 3 options (A/B/C) and exactly ONE correct answer that is clearly supported by the text. "answer" = index 0-2.
- Wrong options must be plausible (mention people, places or things from the text) but clearly wrong according to the text. Never "all/none of the above".
- Do not copy the sentence word for word into the correct option — paraphrase slightly, so the learner must understand, not just match words.
- Language of questions and options: simple ${T} at ${level} level or easier.
- "evidence" = the number [i] of the sentence that proves the answer (for 'main', the most important sentence).`;
  const raw = await callGemini(system, `Text:\n${numbered(sents)}\n\nWrite the questions now.`, undefined, (r) => parseQuiz(r, sents.length) !== null, SCHEMA);
  const qs = raw ? parseQuiz(raw, sents.length) : null;
  if (!qs || qs.length < n) return null;

  // ikkinchi tekshiruv: kalitsiz yechadi; mos kelmagan savol — noaniq, tashlanadi
  const check = await callGemini(
    `You are a careful reader. Answer each multiple-choice question using ONLY the text. Return "answers": the index (0-2) of the correct option for each question, in order.`,
    `Text:\n${numbered(sents)}\n\nQuestions:\n${qs.map((q, i) => `${i + 1}. ${q.q}\n${q.options.map((o, k) => `  ${k}) ${o}`).join("\n")}`).join("\n")}`,
    undefined,
    (r) => { try { return Array.isArray(JSON.parse(r)?.answers); } catch { return false; } },
    CHECK_SCHEMA,
  );
  let answers: unknown[] | null = null;
  try { answers = check ? JSON.parse(check).answers : null; } catch { /* tekshiruv bo'lmadi */ }
  if (!answers) return null; // tekshirilmagan savollarni bermaymiz
  const ok = qs.filter((q, i) => answers![i] === q.answer);
  if (ok.length !== qs.length) console.log(`quiz: ${qs.length - ok.length} ta savol tekshiruvdan o'tmadi`);
  return ok.length >= n ? ok.slice(0, n) : null;
}

/**
 * AI bo'lmasa: "so'zning matndagi ma'nosi" savollari — hikoyaning o'z ma'lumotidan, javobi aniq.
 * Gap ko'rsatiladi, belgilangan so'zning ma'nosini (asosiy tilda) topish kerak.
 */
export function wordsQuiz(story: Story, n: number): QuizQuestion[] {
  const sents = story.sentences ?? [];
  const norm = (s: string) => s.toLowerCase().trim();
  // gap boshidagi katta harf variantda chiqmasin ("Endi" → "endi"); ism bo'lsa (tarjimasi ham katta harfli) — qoladi
  const opt = (seg: { text: string; en: string }) =>
    seg.en[0] === seg.en[0]?.toLowerCase() ? seg.text[0].toLowerCase() + seg.text.slice(1) : seg.text;
  const meaningful = story.segments.filter((s) => s.rank > 0 && s.en.trim().length > 2 && !STOP.has(norm(s.en)) && !STOP.has(norm(s.text)));
  const cand = meaningful.filter((s) => s.s !== undefined && sents[s.s!]
    && new RegExp(`(^|[^\\p{L}'])${s.en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^\\p{L}'])`, "iu").test(sents[s.s!]));
  const uniq = [...new Map(cand.map((s) => [norm(s.en), s])).values()];
  // noto'g'ri variantlar — hikoyadagi boshqa so'zlar (har savolga alohida tasodifiy tanlanadi)
  const pool = [...new Map(meaningful.map((s) => [norm(s.text), s])).values()];
  const out: QuizQuestion[] = [];
  for (const seg of fisherYates(uniq)) {
    const wrong = fisherYates(pool.filter((x) => norm(x.en) !== norm(seg.en) && norm(x.text) !== norm(seg.text))).slice(0, 2).map(opt);
    if (wrong.length < 2 || new Set([norm(seg.text), ...wrong.map(norm)]).size < 3) continue;
    out.push({ type: "vocab", q: sents[seg.s!], word: seg.en, options: [opt(seg), ...wrong], answer: 0, evidence: seg.s! });
    if (out.length >= n) break;
  }
  return out;
}

// ---------------- saqlash (har hikoyaga bir marta yoziladi) ----------------
const mem = new Map<string, Quiz>();
async function col() {
  return (await getDb()).collection<Quiz & { _id: string; createdAt: Date }>("quizzes");
}
async function loadQuiz(storyId: string): Promise<Quiz | null> {
  if (!useMongo()) return mem.get(storyId) ?? null;
  const d = await (await col()).findOne({ _id: storyId });
  return d ? { storyId: d.storyId, source: d.source, questions: d.questions } : null;
}
async function saveQuiz(q: Quiz): Promise<void> {
  if (!useMongo()) { mem.set(q.storyId, q); return; }
  await (await col()).updateOne({ _id: q.storyId }, { $setOnInsert: { ...q, createdAt: new Date() } }, { upsert: true });
}

/** Hikoya uchun savollar (keshdan yoki yangidan). Matn bo'lmasa — null. */
export async function getQuiz(story: Story): Promise<Quiz | null> {
  const sents = story.sentences ?? [];
  if (sents.length < 3) return null;
  const cached = await loadQuiz(story.id).catch(() => null);
  if (cached) return cached;
  const n = QUIZ_SIZE[story.level];
  let quiz: Quiz | null = null;
  if (agentName() === "gemini") {
    const qs = await aiQuiz(story, story.level).catch((e) => { console.error("quiz: ai failed", e); return null; });
    if (qs) quiz = { storyId: story.id, source: "ai", questions: qs };
  }
  if (!quiz) {
    const qs = wordsQuiz(story, n);
    if (qs.length < 2) return null;
    quiz = { storyId: story.id, source: "words", questions: qs };
    return quiz; // zaxira savollar saqlanmaydi — keyingi safar AI bilan urinib ko'riladi
  }
  await saveQuiz(quiz).catch((e) => console.error("quiz: save failed", e));
  return quiz;
}

// ---------------- sessiya (javoblar serverda) ----------------
export interface QuizState {
  storyId: string;
  source?: Quiz["source"];
  /** Variantlari aralashtirilgan savollar (`oi` — saqlangan to'plamdagi tartib raqami, statistika uchun). */
  questions: (QuizQuestion & { oi?: number })[];
  first: (boolean | null)[];
  done: boolean;
  result?: { score: number; total: number };
}


/** Statistika kaliti: faqat saqlanadigan (AI) savollar uchun. */
export const quizKey = (storyId: string, oi: number) => `quiz:${storyId}:${oi}`;

/** `drop` — statistika bo'yicha yomon chiqqan savollar (tartib raqamlari); kamida 2 ta savol qoladi. */
export function startQuiz(quiz: Quiz, drop: Set<number> = new Set()): QuizState {
  let picked = quiz.questions.map((q, oi) => ({ q, oi })).filter((x) => !drop.has(x.oi));
  if (picked.length < 2) picked = quiz.questions.map((q, oi) => ({ q, oi }));
  const questions = picked.map(({ q, oi }) => {
    const order = fisherYates(q.options.map((_, i) => i));
    return { ...q, oi, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
  });
  return { storyId: quiz.storyId, source: quiz.source, questions, first: questions.map(() => null), done: false };
}

export const quizView = (st: QuizState) => st.questions.map((q, i) => ({ id: i, type: q.type, q: q.q, word: q.word, options: q.options }));

/** Bitta javob: faqat birinchisi hisoblanadi; javobdan keyin to'g'risi va dalil-gap ko'rsatiladi. */
export function answerQuiz(st: QuizState, id: number, choice: number): { ok: boolean; answer: number; evidence: number } | null {
  const q = st.questions[id];
  if (!q || st.done || st.first[id] !== null || !Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return null;
  st.first[id] = choice === q.answer;
  return { ok: st.first[id]!, answer: q.answer, evidence: q.evidence };
}

export function finishQuiz(st: QuizState): { score: number; total: number } {
  return { score: st.first.filter((x) => x === true).length, total: st.questions.length };
}
