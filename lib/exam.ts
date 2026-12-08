import { callGemini } from "./agent.js";
import { GRAMMAR_EN, levelWords } from "./syllabus.js";
import { nextLevel, type Progress } from "./progress.js";
import type { Lang, Level } from "./types.js";

/**
 * 🎓 Daraja imtihoni. Daraja faqat shu imtihondan o'tib oshadi (ball — faqat motivatsiya).
 * 3 bo'lim: so'z boyligi, grammatika, o'qib tushunish. Har bo'limda kamida 70% kerak.
 * Imtihon joriy darajani tekshiradi: A1 imtihonidan o'tgan — A2 ga o'tadi.
 *
 * Kirish shartlari (darajani "o'zlashtirgan"ini ko'rsatadi):
 *  - shu darajada kamida 15 ta hikoya oxirigacha o'qilgan;
 *  - daraja so'zlarining 80% i o'zlashtirilgan (ro'yxat bor tillar/darajalar uchun);
 *  - tushunish savollarida kamida 70% (kamida 10 ta savol).
 * Yiqilsa — 48 soatdan keyin, YANGI savollar bilan qayta. Urinish imtihon boshlangan zahoti hisoblanadi
 * (savollarni ko'rib, chiqib ketib, qaytadan boshlash mumkin emas).
 */
export const GATE = { stories: 15, words: 0.8, reading: 0.7, readingMin: 10 };
export const EXAM = { vocab: 10, grammar: 10, reading: 5, pass: 0.7, cooldownH: 48, minutes: 30 };
export type Section = "vocab" | "grammar" | "reading";
export const SECTIONS: Section[] = ["vocab", "grammar", "reading"];

/** have/need — holat va shart; words: n — o'rganilayotgan so'zlar; reading: n — yechilgan savollar, min — kamida shuncha savol. */
export interface GateItem { id: "stories" | "words" | "reading"; have: number; need: number; ok: boolean; n?: number; min?: number }
export interface ExamStatus {
  level: Level;
  next: Level | null;
  items: GateItem[];
  ready: boolean;
  /** Qayta topshirish mumkin bo'ladigan vaqt (ms) — hali kelmagan bo'lsa. */
  retakeAt: number | null;
  last: Progress["lastExam"] | null;
}

export function examStatus(p: Progress, words: { total: number; mastered: number; learning?: number }, now = Date.now()): ExamStatus {
  const items: GateItem[] = [];
  const st = p.levelStories ?? 0;
  items.push({ id: "stories", have: st, need: GATE.stories, ok: st >= GATE.stories });
  if (words.total > 0) {
    const need = Math.ceil(words.total * GATE.words);
    items.push({ id: "words", have: words.mastered, need, n: words.learning ?? 0, ok: words.mastered >= need });
  }
  const r = p.reading ?? { right: 0, total: 0 };
  const pct = r.total ? Math.round((r.right / r.total) * 100) : 0;
  items.push({ id: "reading", have: pct, need: Math.round(GATE.reading * 100), n: r.total, min: GATE.readingMin, ok: r.total >= GATE.readingMin && r.right / r.total >= GATE.reading });
  const next = nextLevel(p.level);
  const at = p.examAt ? new Date(p.examAt).getTime() + EXAM.cooldownH * 3600_000 : 0;
  const passedHere = p.lastExam?.passed && p.lastExam.level === p.level;
  return {
    level: p.level, next, items,
    ready: Boolean(next) && items.every((x) => x.ok) && !passedHere,
    retakeAt: at > now ? at : null,
    last: p.lastExam ?? null,
  };
}

// ---------------- savollar (AI yozadi, AI kalitsiz qayta yechib tekshiradi) ----------------
export interface ExamQuestion {
  section: Section;
  q: string;
  options: string[];
  answer: number;
  /** reading: dalil-gap (natijada ko'rsatiladi). */
  evidence?: number;
}

const LANG_EN: Record<Lang, string> = { uz: "Uzbek", ru: "Russian", en: "English" };
const TEXT_LEN: Record<Level, string> = {
  A1: "8-10 short sentences (about 80 words)", A2: "9-11 sentences (about 120 words)", B1: "10-12 sentences (about 170 words)",
  B2: "10-13 sentences (about 220 words)", C1: "11-14 sentences (about 270 words)",
};

const Q_ITEM = {
  type: "object",
  properties: { q: { type: "string" }, options: { type: "array", items: { type: "string" } }, answer: { type: "integer" } },
  required: ["q", "options", "answer"], additionalProperties: false,
};
const VG_SCHEMA = {
  type: "object",
  properties: { vocab: { type: "array", items: Q_ITEM }, grammar: { type: "array", items: Q_ITEM } },
  required: ["vocab", "grammar"], additionalProperties: false,
};
const R_SCHEMA = {
  type: "object",
  properties: {
    sentences: { type: "array", items: { type: "string" } },
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: { q: { type: "string" }, options: { type: "array", items: { type: "string" } }, answer: { type: "integer" }, evidence: { type: "integer" } },
        required: ["q", "options", "answer", "evidence"], additionalProperties: false,
      },
    },
  },
  required: ["sentences", "questions"], additionalProperties: false,
};
const CHECK_SCHEMA = { type: "object", properties: { answers: { type: "array", items: { type: "integer" } } }, required: ["answers"], additionalProperties: false };

const low = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();

/** Bitta savolni tekshiradi: variantlar soni, takror yo'q, javob indeksi to'g'ri. */
export function cleanQuestion(x: any, section: Section, nOpt: number, nSent = 0): ExamQuestion | null {
  const options = Array.isArray(x?.options) ? x.options.map((o: unknown) => String(o ?? "").trim().slice(0, 160)) : [];
  const q = String(x?.q ?? "").trim().slice(0, 400);
  if (!q || options.length !== nOpt || options.some((o: string) => !o)) return null;
  if (new Set(options.map(low)).size !== nOpt) return null;
  if (!Number.isInteger(x.answer) || x.answer < 0 || x.answer >= nOpt) return null;
  if (section === "reading") {
    if (!Number.isInteger(x.evidence) || x.evidence < 0 || x.evidence >= nSent) return null;
    return { section, q, options, answer: x.answer, evidence: x.evidence };
  }
  return { section, q, options, answer: x.answer };
}

function sample<T>(a: T[], n: number): T[] {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
}

/** Kalitsiz yechtirib, javobi mos kelgan savollarni qoldiradi. Tekshiruv bo'lmasa — null. */
async function verify(qs: ExamQuestion[], context: string, maxMs: number): Promise<ExamQuestion[] | null> {
  if (!qs.length) return [];
  const raw = await callGemini(
    `You are a strong examinee. Answer each multiple-choice question. Use the text if one is given. Return "answers": the index of the correct option for each question, in order.`,
    `${context ? `Text:\n${context}\n\n` : ""}Questions:\n${qs.map((q, i) => `${i + 1}. ${q.q}\n${q.options.map((o, k) => `  ${k}) ${o}`).join("\n")}`).join("\n")}`,
    undefined,
    (r) => { try { return Array.isArray(JSON.parse(r)?.answers); } catch { return false; } },
    CHECK_SCHEMA, maxMs,
  );
  try {
    const answers: unknown[] = raw ? JSON.parse(raw).answers : null;
    return answers ? qs.filter((q, i) => answers[i] === q.answer) : null;
  } catch {
    return null;
  }
}

export interface ExamPaper { level: Level; target: Lang; text: string[]; questions: ExamQuestion[] }

/** Imtihon varag'i: har safar yangi. AI band bo'lsa — null (urinish hisoblanmaydi). */
export async function makeExam(level: Level, base: Lang, target: Lang): Promise<ExamPaper | null> {
  const T = LANG_EN[target];
  const words = levelWords(target, level);
  const grammar = target === "en" ? GRAMMAR_EN[level].map((g) => g.en) : [];
  const vgSystem = `You are a Cambridge ${T} examiner writing a ${level} level exam for learners whose native language is ${LANG_EN[base]}.
Write 13 "vocab" and 13 "grammar" multiple-choice questions, all in ${T}, each with exactly 4 different options and exactly ONE correct answer ("answer" = index 0-3).
- vocab: a natural sentence with a gap ___ ; options are 4 words of the same part of speech; only one fits the meaning. Test real ${level} vocabulary${words.length ? " — use exactly these target words as the correct answers, one per question" : ""}.
- grammar: a sentence with a gap ___ testing ${level} grammar${grammar.length ? ` — cover these topics: ${grammar.join("; ")}` : ""}. Only one option is grammatically correct.
- Adult, everyday or work contexts. Never ambiguous: a native speaker must agree on the single answer.`;
  const vgPrompt = `${words.length ? `Target words: ${sample(words, 13).join(", ")}\n` : ""}Write the questions now (seed ${Math.floor(Math.random() * 1e6)}).`;
  const rSystem = `You are a Cambridge ${T} examiner. Write a ${level} reading text in ${T}: ${TEXT_LEN[level]}, about adult life (work, city, travel, health, people). Language strictly at ${level}.
Return it as "sentences" (one item per sentence). Then 7 questions about it, in ${T}, each with exactly 3 options and ONE correct answer ("answer" = index 0-2), "evidence" = index of the sentence that proves it.
Mix detail questions${level === "A1" || level === "A2" ? "" : ", inference (attitude, reason) and main idea"}. Paraphrase — do not copy the sentence into the correct option. Wrong options must be plausible but clearly wrong.`;

  const vgOk = (r: string) => { try { const d = JSON.parse(r); return Array.isArray(d.vocab) && Array.isArray(d.grammar); } catch { return false; } };
  const rOk = (r: string) => { try { const d = JSON.parse(r); return Array.isArray(d.sentences) && d.sentences.length >= 6 && Array.isArray(d.questions); } catch { return false; } };
  const [vgRaw, rRaw] = await Promise.all([
    callGemini(vgSystem, vgPrompt, undefined, vgOk, VG_SCHEMA, 26_000),
    callGemini(rSystem, `Write it now (seed ${Math.floor(Math.random() * 1e6)}).`, undefined, rOk, R_SCHEMA, 26_000),
  ]);
  if (!vgRaw || !rRaw) return null;
  let vg: any, rd: any;
  try { vg = JSON.parse(vgRaw); rd = JSON.parse(rRaw); } catch { return null; }
  const text: string[] = rd.sentences.map((s: unknown) => String(s ?? "").trim()).filter(Boolean).slice(0, 20);
  const vocab = (vg.vocab as unknown[]).map((x) => cleanQuestion(x, "vocab", 4)).filter((x): x is ExamQuestion => Boolean(x));
  const gram = (vg.grammar as unknown[]).map((x) => cleanQuestion(x, "grammar", 4)).filter((x): x is ExamQuestion => Boolean(x));
  const read = (rd.questions as unknown[]).map((x) => cleanQuestion(x, "reading", 3, text.length)).filter((x): x is ExamQuestion => Boolean(x));
  if (vocab.length < EXAM.vocab || gram.length < EXAM.grammar || read.length < EXAM.reading) return null;

  const [vgv, rv] = await Promise.all([
    verify([...vocab, ...gram], "", 20_000),
    verify(read, text.map((s, i) => `[${i}] ${s}`).join("\n"), 20_000),
  ]);
  if (!vgv || !rv) return null; // tekshirilmagan imtihon berilmaydi
  const v = vgv.filter((q) => q.section === "vocab"), g = vgv.filter((q) => q.section === "grammar");
  if (v.length < EXAM.vocab || g.length < EXAM.grammar || rv.length < EXAM.reading) {
    console.log(`exam: tekshiruvdan keyin yetarli emas (v${v.length} g${g.length} r${rv.length})`);
    return null;
  }
  return { level, target, text, questions: [...sample(v, EXAM.vocab), ...sample(g, EXAM.grammar), ...rv.slice(0, EXAM.reading)] };
}

// ---------------- sessiya (javoblar serverda) ----------------
export interface ExamState {
  level: Level;
  target: Lang;
  text: string[];
  questions: ExamQuestion[];
  answers: (number | null)[];
  startedAt: number;
  deadline: number;
  done: boolean;
  result?: ExamResult;
}
export interface ExamResult { passed: boolean; sections: Record<Section, { score: number; total: number }> }

export function startExam(paper: ExamPaper, now = Date.now()): ExamState {
  const questions = paper.questions.map((q) => {
    const order = sample(q.options.map((_, i) => i), q.options.length);
    return { ...q, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
  });
  return {
    level: paper.level, target: paper.target, text: paper.text, questions,
    answers: questions.map(() => null), startedAt: now, deadline: now + EXAM.minutes * 60_000, done: false,
  };
}

export const examView = (st: ExamState) => ({
  level: st.level, text: st.text, deadline: st.deadline,
  qs: st.questions.map((q, i) => ({ id: i, section: q.section, q: q.q, options: q.options })),
});

/** Javob qabul qilinadi (natija aytilmaydi). Vaqt tugagan bo'lsa — "time_up". */
export function answerExam(st: ExamState, id: number, choice: number, now = Date.now()): "ok" | "time_up" | null {
  const q = st.questions[id];
  if (!q || st.done || st.answers[id] !== null || !Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return null;
  if (now > st.deadline + 10_000) return "time_up";
  st.answers[id] = choice;
  return "ok";
}

export function finishExam(st: ExamState): ExamResult {
  const sections = Object.fromEntries(SECTIONS.map((s) => {
    const idx = st.questions.map((q, i) => (q.section === s ? i : -1)).filter((i) => i >= 0);
    return [s, { score: idx.filter((i) => st.answers[i] === st.questions[i].answer).length, total: idx.length }];
  })) as ExamResult["sections"];
  const passed = SECTIONS.every((s) => sections[s].total > 0 && sections[s].score / sections[s].total >= EXAM.pass);
  return { passed, sections };
}
