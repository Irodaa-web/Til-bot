import { getDb, useMongo } from "./mongo.js";
import { LEVELS, type Lang, type Level } from "./types.js";
import { addLeagueXp } from "./league.js";

/**
 * Ballar — faqat motivatsiya uchun. Daraja ball bilan EMAS, faqat daraja imtihoni (yoki daraja testi) bilan oshadi.
 */
export const POINTS = { match: 1, listen: 1, cloze: 2, car: 3, review: 2, story: 10, quiz: 3 } as const;
export type Activity = keyof typeof POINTS;

export interface Progress {
  chatId: number;
  /** Hisob qaysi darajada yuritilmoqda (daraja o'zgarsa — shu darajadagi hisoblar noldan). */
  level: Level;
  xp: number;
  totals: Record<Activity, number>;
  /** Ball berilgan hikoyalar (har hikoya uchun bir marta). */
  stories?: string[];
  /** Tushunish savollari yechilgan hikoyalar (har hikoyaga bir marta). */
  quizzes?: string[];
  /** Shu darajada oxirigacha o'qilgan hikoyalar soni. */
  levelStories?: number;
  /** Shu darajadagi o'qib tushunish natijasi (birinchi urinishlar). */
  reading?: { right: number; total: number };
  /** Har til uchun ruxsat etilgan eng yuqori daraja (imtihon, test yoki birinchi tanlov). */
  unlocked?: Partial<Record<Lang, Level>>;
  /** Oxirgi imtihon boshlangan vaqt (qayta topshirish shundan 48 soatdan keyin). */
  examAt?: Date | null;
  /** Oxirgi daraja testi (o'qishni boshlaganlar uchun — haftada bir marta). */
  testAt?: Date | null;
  /** Davom etayotgan imtihon sessiyasi (ilova yopilsa — shu joydan davom etadi). */
  examSid?: string | null;
  /** Imtihon tayyorlanayotgan vaqt (ikki marta bosilsa, ikkita imtihon yaratilmasin). */
  examLock?: Date | null;
  /** Oxirgi imtihon natijasi (bo'limlar bo'yicha). */
  lastExam?: { level: Level; passed: boolean; at: Date; sections: Record<string, { score: number; total: number }> };
  updatedAt: Date;
}

const empty = (chatId: number, level: Level): Progress => ({
  chatId, level, xp: 0, totals: { match: 0, listen: 0, cloze: 0, car: 0, review: 0, story: 0, quiz: 0 }, levelStories: 0, updatedAt: new Date(),
});
const mem = new Map<number, Progress>();

/** Shu darajadagi hisoblarni noldan boshlaydi (umumiy tarix — hikoyalar, ruxsatlar — qoladi). */
const atLevel = (p: Progress, level: Level): Progress => ({ ...p, level, xp: 0, levelStories: 0, reading: { right: 0, total: 0 } });

export async function getProgress(chatId: number, level: Level): Promise<Progress> {
  let p: Progress | null;
  if (!useMongo()) p = mem.has(chatId) ? structuredClone(mem.get(chatId)!) : null;
  else p = await (await getDb()).collection<Progress>("progress").findOne({ chatId }, { projection: { _id: 0 } });
  if (!p) return empty(chatId, level);
  // daraja boshqa joyda (sozlama, test, imtihon) o'zgargan bo'lsa — yangi darajada noldan
  return p.level === level ? p : atLevel(p, level);
}

export async function saveProgress(p: Progress): Promise<void> {
  p.updatedAt = new Date();
  if (!useMongo()) { mem.set(p.chatId, structuredClone(p)); return; }
  await (await getDb()).collection<Progress>("progress").updateOne({ chatId: p.chatId }, { $set: p }, { upsert: true });
}

export const nextLevel = (l: Level): Level | null => LEVELS[LEVELS.indexOf(l) + 1] ?? null;
const idx = (l: Level) => LEVELS.indexOf(l);

/**
 * Natijani qo'shadi (ball, statistika). Daraja bu yerda oshmaydi — buning uchun imtihon bor.
 * `levelUp` maydoni eski javob shakli uchun qoldirilgan (doim null).
 */
export async function addProgress(
  chatId: number, level: Level, activity: Activity, count: number, storyId?: string, outOf?: number,
): Promise<{ progress: Progress; levelUp: Level | null } | null> {
  const p = await getProgress(chatId, level);
  if (activity === "story") {
    // har hikoya uchun bir marta
    if (!storyId || p.stories?.includes(storyId)) return null;
    p.stories = [...(p.stories ?? []), storyId].slice(-500);
    p.levelStories = (p.levelStories ?? 0) + 1;
  }
  if (activity === "quiz") {
    if (!storyId || p.quizzes?.includes(storyId)) return null;
    p.quizzes = [...(p.quizzes ?? []), storyId].slice(-500);
    // o'qib tushunish statistikasi (daraja imtihoniga kirish shartlaridan biri)
    const total = Math.max(0, Math.min(5, Math.floor(outOf ?? count)));
    const r = p.reading ?? { right: 0, total: 0 };
    p.reading = { right: r.right + Math.min(Math.max(0, Math.floor(count)), total), total: r.total + total };
  }
  const n = Math.max(0, Math.min(activity === "story" ? 1 : activity === "quiz" ? 5 : 20, Math.floor(count))); // bir so'rovda haddan oshmasin
  p.totals[activity] = (p.totals[activity] ?? 0) + n;
  p.xp += n * POINTS[activity];
  await saveProgress(p);
  // 🏆 haftalik liga — shu ball shu haftaning hisobiga ham
  await addLeagueXp(chatId, level, n * POINTS[activity]).catch((e) => console.error("league: add failed", e));
  return { progress: p, levelUp: null };
}

// ---------------- darajani faqat halol yo'l bilan oshirish ----------------

/**
 * Foydalanuvchi shu darajani tanlay oladimi:
 *  - pastga yoki ruxsat etilgan darajagacha — ha;
 *  - shu tilni birinchi marta tanlayotgan bo'lsa — o'zi baholaydi (keyin test taklif qilinadi);
 *  - yuqoriga — faqat imtihon yoki daraja testi bilan.
 */
export async function allowLevel(chatId: number, target: Lang, current: { level: Level; target: Lang } | null, want: Level): Promise<boolean> {
  const p = await getProgress(chatId, current?.level ?? want);
  // ruxsat yozilmagan eski foydalanuvchi (hikoya o'qigan) — joriy darajasi chegara; yangi foydalanuvchi — o'zi tanlaydi
  const known = p.unlocked?.[target] ?? (current && current.target === target && (p.stories?.length ?? 0) > 0 ? current.level : undefined);
  if (known && idx(want) > idx(known)) return false;
  if (!p.unlocked?.[target]) {
    p.unlocked = { ...(p.unlocked ?? {}), [target]: known ?? want };
    await saveProgress(p);
  }
  return true;
}

/** Imtihon yoki daraja testi natijasi: shu tilda shu darajagacha ruxsat. */
export async function setUnlocked(chatId: number, target: Lang, level: Level, current: Level): Promise<void> {
  const p = await getProgress(chatId, current);
  p.unlocked = { ...(p.unlocked ?? {}), [target]: level };
  await saveProgress(p);
}

export const unlockedLevel = (p: Progress, target: Lang, fallback: Level): Level => p.unlocked?.[target] ?? fallback;
