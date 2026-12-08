import { getDb, useMongo } from "./mongo.js";
import { tashkentDate } from "./store.js";
import { grammarFocus, levelWords, wordLevel } from "./syllabus.js";
import type { Lang, Level } from "./types.js";

/**
 * So'zlarni o'zlashtirish (mastery learning).
 *   🆕 new       — hikoyada uchradi
 *   🔄 learning  — mashqda kamida bir marta to'g'ri topdi (yoki xato qilib, qaytadan o'rganmoqda)
 *   ✅ mastered  — IKKI XIL KUNDA birinchi urinishda to'g'ri topdi, kamida bir marta O'ZI YOZIB (tanib olish yetmaydi)
 * Xato qilinsa — kunlar hisobi noldan boshlanadi (o'zlashtirilgan so'z ham "o'rganilmoqda"ga qaytadi).
 * Natijalarni faqat server yozadi (mashq javoblari serverda tekshiriladi).
 */
export type VocabStatus = "new" | "learning" | "mastered";
export interface VocabState {
  chatId: number;
  target: Lang;
  lemma: string;
  /** Dasturdagi darajasi (ro'yxatda bo'lmasa — null). */
  level: Level | null;
  status: VocabStatus;
  seen: number;
  /** To'g'ri topilgan kunlar (Toshkent sanasi), oxirgi xatodan keyin. */
  days: string[];
  /** O'zi yozib to'g'ri topganmi (oxirgi xatodan keyin). */
  typed: boolean;
  updatedAt: Date;
}

export const MASTERY_DAYS = 2;
const mem = new Map<string, VocabState>();
const key = (chatId: number, target: Lang, lemma: string) => `${chatId}:${target}:${lemma}`;
export const normLemma = (s: string) => s.toLowerCase().normalize("NFC").replace(/[ʻ’`‘]/g, "'").replace(/\s+/g, " ").trim().slice(0, 40);

async function col() {
  return (await getDb()).collection<VocabState>("vocab");
}

async function load(chatId: number, target: Lang, lemmas: string[]): Promise<Map<string, VocabState>> {
  if (!useMongo()) {
    return new Map(lemmas.flatMap((l) => { const v = mem.get(key(chatId, target, l)); return v ? [[l, v] as const] : []; }));
  }
  const docs = await (await col()).find({ chatId, target, lemma: { $in: lemmas } }, { projection: { _id: 0 } }).toArray();
  return new Map(docs.map((d) => [d.lemma, d]));
}

async function save(states: VocabState[]): Promise<void> {
  if (!states.length) return;
  if (!useMongo()) { for (const s of states) mem.set(key(s.chatId, s.target, s.lemma), s); return; }
  await (await col()).bulkWrite(states.map((s) => ({
    updateOne: { filter: { chatId: s.chatId, target: s.target, lemma: s.lemma }, update: { $set: s }, upsert: true },
  })));
}

const fresh = (chatId: number, target: Lang, lemma: string): VocabState => ({
  chatId, target, lemma, level: wordLevel(target, lemma), status: "new", seen: 0, days: [], typed: false, updatedAt: new Date(),
});

/** Hikoya o'qildi: undagi so'zlar "uchradi". */
export async function markSeen(chatId: number, target: Lang, lemmas: string[]): Promise<void> {
  const list = [...new Set(lemmas.map(normLemma).filter(Boolean))].slice(0, 200);
  if (!list.length) return;
  const cur = await load(chatId, target, list);
  await save(list.map((l) => {
    const s = cur.get(l) ?? fresh(chatId, target, l);
    return { ...s, seen: s.seen + 1, updatedAt: new Date() };
  }));
}

/** Bitta so'z bo'yicha holatni hisoblaydi (sof funksiya — test uchun ham). */
export function applyResult(s: VocabState, ok: boolean, typed: boolean, today: string): VocabState {
  if (!ok) return { ...s, status: "learning", days: [], typed: false, updatedAt: new Date() };
  const days = s.days.includes(today) ? s.days : [...s.days, today].slice(-10);
  const isTyped = s.typed || typed;
  const status: VocabStatus = days.length >= MASTERY_DAYS && isTyped ? "mastered" : "learning";
  return { ...s, days, typed: isTyped, status, updatedAt: new Date() };
}

/** Mashq natijalari (birinchi urinish). typed — o'zi yozgan javob (to'ldirish, poyga). */
export async function recordResults(
  chatId: number, target: Lang, results: { lemma: string; ok: boolean; typed: boolean }[], today = tashkentDate(),
): Promise<void> {
  const rs = results.map((r) => ({ ...r, lemma: normLemma(r.lemma) })).filter((r) => r.lemma).slice(0, 50);
  if (!rs.length) return;
  const cur = await load(chatId, target, [...new Set(rs.map((r) => r.lemma))]);
  for (const r of rs) cur.set(r.lemma, applyResult(cur.get(r.lemma) ?? fresh(chatId, target, r.lemma), r.ok, r.typed, today));
  await save([...cur.values()]);
}

/**
 * O'zlashtirishga yaqin so'zlar: o'rganilmoqda va bugun hali to'g'ri topilmagan.
 * Mashqlarda shular birinchi chiqadi — kecha to'g'ri topilgan so'z bugun yana to'g'ri topilsa, o'zlashtiriladi.
 */
export async function masteryDue(chatId: number, target: Lang, lemmas: string[], today = tashkentDate()): Promise<Set<string>> {
  const list = [...new Set(lemmas.map(normLemma).filter(Boolean))].slice(0, 200);
  if (!list.length) return new Set();
  const st = await load(chatId, target, list);
  return new Set([...st.values()].filter((s) => s.status === "learning" && !s.days.includes(today)).map((s) => s.lemma));
}

/** Daraja dasturi bo'yicha holat: nechta so'z o'zlashtirilgan. */
export async function syllabusProgress(chatId: number, target: Lang, level: Level) {
  const words = levelWords(target, level);
  const st = words.length ? await load(chatId, target, words) : new Map<string, VocabState>();
  const count = (x: VocabStatus) => [...st.values()].filter((s) => s.status === x).length;
  return { total: words.length, mastered: count("mastered"), learning: count("learning"), seen: count("new") };
}

/**
 * Keyingi hikoyada o'rgatiladigan so'zlar: avval o'rganilayotganlar (takrorlash), keyin hali uchramaganlar.
 * O'zlashtirilganlar tanlanmaydi.
 */
export async function pickFocus(chatId: number, target: Lang, level: Level, n = 6): Promise<string[]> {
  const words = levelWords(target, level);
  if (!words.length) return [];
  const st = await load(chatId, target, words);
  const shuffle = <T>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const learning = shuffle(words.filter((w) => st.get(w)?.status === "learning"));
  const unseen = shuffle(words.filter((w) => !st.has(w)));
  const seen = shuffle(words.filter((w) => st.get(w)?.status === "new"));
  const k = Math.min(2, learning.length);
  return [...learning.slice(0, k), ...unseen, ...seen, ...learning.slice(k)].slice(0, n);
}

/** Keyingi hikoya rejasi: o'rgatiladigan so'zlar va grammatika mavzusi (hozircha faqat ingliz tili uchun). */
export async function storyPlan(chatId: number, target: Lang, level: Level): Promise<{ focus?: string[]; grammar?: string }> {
  if (target !== "en") return {};
  const focus = await pickFocus(chatId, target, level, 4).catch(() => []);
  return { focus: focus.length ? focus : undefined, grammar: grammarFocus(level).en };
}
