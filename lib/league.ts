import { getDb, useMongo } from "./mongo.js";
import type { Level } from "./types.js";

/**
 * 🏆 Haftalik liga — har daraja (A1, A2, …) o'z ligasida.
 * Hafta Toshkent vaqti bilan dushanba 00:00 da boshlanadi. Hisob — shu haftada to'plangan ⭐ ball (XP).
 * Hafta tugagach, ligadagi dastlabki 3 o'rin 🪙 tanga oladi (lib/coins.ts — keyingi kirishda beriladi).
 */
export interface LeagueRow {
  _id: string;
  /** Hafta boshi (dushanba, Toshkent): 2026-12-07. */
  week: string;
  chatId: number;
  /** Haftadagi birinchi faollik paytidagi daraja (hafta o'rtasida daraja o'zgarsa ham shu ligada qoladi). */
  level: Level;
  xp: number;
}

/** Sovrinlar: 1-, 2-, 3-o'rin. */
export const PRIZES = [50, 30, 20] as const;
/** Sovrin olish uchun haftada kamida shuncha ball. */
export const PRIZE_MIN_XP = 20;
const DAY = 86400_000;
const TZ = 5 * 3600_000;

/** Toshkent vaqti bo'yicha shu haftaning dushanbasi. */
export function weekOf(now = Date.now()): string {
  const t = new Date(now + TZ);
  const back = (t.getUTCDay() + 6) % 7; // dushanba — 0
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) - back * DAY).toISOString().slice(0, 10);
}
/** Hafta tugaydigan payt (keyingi dushanba 00:00 Toshkent), ms. */
export const weekEnds = (week: string) => Date.parse(week) + 7 * DAY - TZ;
export const prevWeek = (week: string) => new Date(Date.parse(week) - 7 * DAY).toISOString().slice(0, 10);

const mem = new Map<string, LeagueRow>();
async function col() { return (await getDb()).collection<LeagueRow>("league"); }
const rid = (week: string, chatId: number) => `${week}:${chatId}`;

/** Ball qo'shildi — shu haftalik ligaga ham yoziladi. */
export async function addLeagueXp(chatId: number, level: Level, xp: number, now = Date.now()): Promise<void> {
  if (!(xp > 0)) return;
  const week = weekOf(now);
  const _id = rid(week, chatId);
  if (!useMongo()) {
    const r = mem.get(_id) ?? { _id, week, chatId, level, xp: 0 };
    mem.set(_id, { ...r, xp: r.xp + xp });
    return;
  }
  await (await col()).updateOne({ _id }, { $inc: { xp }, $setOnInsert: { week, chatId, level } }, { upsert: true });
}

export async function myRow(chatId: number, week: string): Promise<LeagueRow | null> {
  if (!useMongo()) return mem.get(rid(week, chatId)) ?? null;
  return (await col()).findOne({ _id: rid(week, chatId) });
}

/** Ligadagi o'rinlar (ko'p balldan kamga). */
export async function leaderboard(week: string, level: Level, limit = 50): Promise<LeagueRow[]> {
  if (!useMongo()) {
    return [...mem.values()].filter((r) => r.week === week && r.level === level).sort((a, b) => b.xp - a.xp).slice(0, limit);
  }
  return (await col()).find({ week, level }).sort({ xp: -1, _id: 1 }).limit(limit).toArray();
}

/** O'rin: o'zidan ko'p ball to'plaganlar soni + 1 (teng ball — teng o'rin). */
export async function rankOf(row: LeagueRow): Promise<number> {
  if (!useMongo()) return [...mem.values()].filter((r) => r.week === row.week && r.level === row.level && r.xp > row.xp).length + 1;
  return (await (await col()).countDocuments({ week: row.week, level: row.level, xp: { $gt: row.xp } })) + 1;
}

/** Tugagan haftalar (after < hafta < before), sovrinni hisoblash uchun. */
export async function pastRows(chatId: number, after: string, before: string): Promise<LeagueRow[]> {
  if (!useMongo()) return [...mem.values()].filter((r) => r.chatId === chatId && r.week > after && r.week < before);
  return (await col()).find({ chatId, week: { $gt: after, $lt: before } }).limit(10).toArray();
}

export const prizeFor = (rank: number, xp: number) => (xp >= PRIZE_MIN_XP ? PRIZES[rank - 1] ?? 0 : 0);
