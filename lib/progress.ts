import { getDb, useMongo } from "./mongo.js";
import { LEVELS, type Level } from "./types.js";

/**
 * Darajani ko'tarish uchun ballar. O'quvchi joriy darajada yetarli ball to'plasa,
 * keyingi darajaga o'tadi. Qiymatlarni shu yerdan o'zgartirish mumkin.
 */
export const POINTS = { match: 1, cloze: 2, car: 3, story: 10, quiz: 3 } as const;
export type Activity = keyof typeof POINTS;
/** Shu darajadan keyingisiga o'tish uchun kerakli ball. */
export const LEVEL_UP: Record<Level, number> = { A1: 150, A2: 250, B1: 350, B2: 500, C1: Infinity };

export interface Progress {
  chatId: number;
  /** Ballar qaysi darajada to'plangan (daraja qo'lda o'zgarsa — ball noldan). */
  level: Level;
  xp: number;
  totals: Record<Activity, number>;
  /** Ball berilgan hikoyalar (har hikoya uchun bir marta). */
  stories?: string[];
  /** Tushunish savollari yechilgan hikoyalar (har hikoyaga bir marta). */
  quizzes?: string[];
  /** Shu darajadagi o'qib tushunish natijasi (birinchi urinishlar). */
  reading?: { right: number; total: number };
  updatedAt: Date;
}

const empty = (chatId: number, level: Level): Progress => ({
  chatId, level, xp: 0, totals: { match: 0, cloze: 0, car: 0, story: 0, quiz: 0 }, updatedAt: new Date(),
});
const mem = new Map<number, Progress>();

export async function getProgress(chatId: number, level: Level): Promise<Progress> {
  let p: Progress | null;
  if (!useMongo()) p = mem.get(chatId) ?? null;
  else p = await (await getDb()).collection<Progress>("progress").findOne({ chatId }, { projection: { _id: 0 } });
  if (!p) return empty(chatId, level);
  // daraja boshqa joyda (sozlama, test) o'zgargan bo'lsa — yangi darajada noldan
  return p.level === level ? p : { ...p, level, xp: 0, reading: { right: 0, total: 0 } };
}

async function save(p: Progress): Promise<void> {
  if (!useMongo()) { mem.set(p.chatId, p); return; }
  await (await getDb()).collection<Progress>("progress").updateOne({ chatId: p.chatId }, { $set: p }, { upsert: true });
}

export const nextLevel = (l: Level): Level | null => LEVELS[LEVELS.indexOf(l) + 1] ?? null;

/**
 * Natijani qo'shadi. Ball yetsa — keyingi daraja (`levelUp`), ball noldan boshlanadi.
 */
export async function addProgress(
  chatId: number, level: Level, activity: Activity, count: number, storyId?: string, outOf?: number,
): Promise<{ progress: Progress; levelUp: Level | null } | null> {
  const p = await getProgress(chatId, level);
  if (activity === "story") {
    // har hikoya uchun bir marta
    if (!storyId || p.stories?.includes(storyId)) return null;
    p.stories = [...(p.stories ?? []), storyId].slice(-500);
  }
  if (activity === "quiz") {
    if (!storyId || p.quizzes?.includes(storyId)) return null;
    p.quizzes = [...(p.quizzes ?? []), storyId].slice(-500);
    // o'qib tushunish statistikasi (daraja imtihoniga kirish shartlaridan biri bo'ladi)
    const total = Math.max(0, Math.min(5, Math.floor(outOf ?? count)));
    const r = p.reading ?? { right: 0, total: 0 };
    p.reading = { right: r.right + Math.min(Math.max(0, Math.floor(count)), total), total: r.total + total };
  }
  const n = Math.max(0, Math.min(activity === "story" ? 1 : activity === "quiz" ? 5 : 20, Math.floor(count))); // bir so'rovda haddan oshmasin
  p.totals[activity] = (p.totals[activity] ?? 0) + n;
  p.xp += n * POINTS[activity];
  p.updatedAt = new Date();
  let levelUp: Level | null = null;
  const next = nextLevel(p.level);
  if (next && p.xp >= LEVEL_UP[p.level]) {
    levelUp = next;
    p.level = next;
    p.xp = 0;
    p.reading = { right: 0, total: 0 };
  }
  await save(p);
  return { progress: p, levelUp };
}
