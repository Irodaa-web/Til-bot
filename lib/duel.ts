import { randomBytes } from "node:crypto";
import { getDb, useMongo } from "./mongo.js";
import type { GameItem, GameState } from "./games.js";
import type { Lang, Level } from "./types.js";

/**
 * ⚔️ Duel — mashina poygasida sherik bilan bellashuv (navbatma-navbat, yozib olingan poyga bilan).
 *
 * Har bir duel poygasi yozib olinadi ("run"): so'zlar, natija va har bir quti qaysi soniyada ochilgani.
 * Keyingi o'quvchi (shu daraja, shu tillar) aynan shu so'zlar bilan poyga qiladi — yonida raqibning
 * yozib olingan poygasi ("arvoh") ketadi. Hech kim bo'lmasa — 🤖 robot raqib.
 * Do'stni ham chaqirish mumkin: havola orqali do'st aynan sizning poygangizga qarshi o'ynaydi.
 *
 * G'olib: birinchi urinishda ko'proq to'g'ri topgan; teng bo'lsa — tezroq tugatgan.
 * Vaqt serverda o'lchanadi (Boshlash bosilgandan oxirgi quti ochilgunicha).
 */
export interface DuelPlay {
  chatId: number;
  name?: string;
  score: number;
  time: number;
  /** Raqib (o'ynagan) nuqtai nazaridan. */
  result: Outcome;
  at: Date;
  /** Poyga egasiga natija xabari berildimi. */
  told?: boolean;
  friend?: boolean;
}

export interface DuelRun {
  _id: string;
  chatId: number;
  name?: string;
  base: Lang;
  target: Lang;
  level: Level;
  items: Pick<GameItem, "tr" | "src" | "lemma" | "base">[];
  score: number;
  total: number;
  /** Jami vaqt, ms. */
  time: number;
  /** Har bir quti ochilgan vaqt (ms, o'sib boradi) — raqib "arvohi" shu bo'yicha yuradi. */
  times: number[];
  createdAt: Date;
  plays: DuelPlay[];
  /** Boshqa poygaga qarshi o'ynalgan (so'zlar o'sha poyganiki) — faqat do'stga yuborish uchun, raqib qidiruvida chiqmaydi. */
  copyOf?: string;
}

export type Outcome = "win" | "lose" | "draw";

/** Bitta poyga raqib qidiruvida ko'pi bilan shuncha marta beriladi (do'st havolasi bilan — cheklovsiz). */
export const MAX_PLAYS = 5;
/** Raqib qidirilganda shu kunlar ichidagi poygalar olinadi. */
const FRESH_DAYS = 21;

const mem = new Map<string, DuelRun>();
async function col() { return (await getDb()).collection<DuelRun>("duels"); }
export const newRunId = () => randomBytes(6).toString("base64url");

/** Kim yutdi (a — o'ynayotgan, b — raqib). */
export function outcome(a: { score: number; time: number }, b: { score: number; time: number }): Outcome {
  if (a.score !== b.score) return a.score > b.score ? "win" : "lose";
  if (Math.abs(a.time - b.time) < 500) return "draw";
  return a.time < b.time ? "win" : "lose";
}
const flip = (o: Outcome): Outcome => (o === "win" ? "lose" : o === "lose" ? "win" : "draw");

/**
 * 🤖 Robot raqib: darajaga mos sur'at — har quti 5–9 soniya, 60–85% birinchi urinishda to'g'ri,
 * xato topgan so'zlari oxirida qayta (ularga qo'shimcha vaqt).
 */
export function botRun(n: number, rnd = Math.random): { score: number; time: number; times: number[] } {
  const score = Math.max(1, Math.min(n, Math.round(n * (0.6 + rnd() * 0.25))));
  const times: number[] = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    t += 5000 + rnd() * 4000;
    if (i < score) times.push(Math.round(t)); // to'g'ri — darhol ochildi
  }
  for (let i = score; i < n; i++) { t += 6000 + rnd() * 4000; times.push(Math.round(t)); } // xatolari — oxirida
  return { score, time: times[times.length - 1] ?? 0, times };
}

/** Raqib uchun poyga: shu tillar va daraja, o'ziniki emas, hali o'ynamagan, kam o'ynalganlari ustun. */
export async function findRun(chatId: number, base: Lang, target: Lang, level: Level, now = Date.now()): Promise<DuelRun | null> {
  const since = new Date(now - FRESH_DAYS * 86400_000);
  let list: DuelRun[];
  if (!useMongo()) {
    list = [...mem.values()].filter((r) => r.base === base && r.target === target && r.level === level && r.chatId !== chatId
      && !r.copyOf && +r.createdAt >= +since && r.plays.length < MAX_PLAYS && !r.plays.some((p) => p.chatId === chatId));
  } else {
    list = await (await col()).find({
      base, target, level, chatId: { $ne: chatId }, createdAt: { $gte: since }, copyOf: { $exists: false },
      "plays.chatId": { $ne: chatId }, [`plays.${MAX_PLAYS - 1}`]: { $exists: false },
    }).sort({ createdAt: -1 }).limit(30).toArray();
  }
  if (!list.length) return null;
  // kam o'ynalganlari ustun, ular orasidan tasodifiy
  const min = Math.min(...list.map((r) => r.plays.length));
  const pool = list.filter((r) => r.plays.length === min);
  return pool[Math.floor(Math.random() * pool.length)];
}

export async function getRun(id: unknown): Promise<DuelRun | null> {
  if (typeof id !== "string" || !/^[\w-]{4,20}$/.test(id)) return null;
  if (!useMongo()) return mem.has(id) ? structuredClone(mem.get(id)!) : null;
  return (await col()).findOne({ _id: id });
}

export async function saveRun(run: DuelRun): Promise<void> {
  if (!useMongo()) { mem.set(run._id, structuredClone(run)); return; }
  await (await col()).insertOne(run);
}

/** Raqib o'ynadi — natija poyga egasiga keyin (ilova ochilganda) yetkaziladi. */
export async function addPlay(runId: string, play: DuelPlay): Promise<void> {
  if (!useMongo()) { const r = mem.get(runId); if (r) r.plays.push(structuredClone(play)); return; }
  await (await col()).updateOne({ _id: runId }, { $push: { plays: play } });
}

/** Ilovaga ko'rsatiladigan raqib: ism (yashirgan bo'lsa — yo'q), natija va "arvoh" vaqtlari. */
export const oppView = (r: { name?: string | null; score: number; time: number; times: number[] }, extra: Record<string, unknown> = {}) =>
  ({ name: r.name ?? null, score: r.score, time: r.time, times: r.times, ...extra });

/** Poygam natijalari: kimlar o'ynadi (egasiga hali aytilmaganlari — mukofot bilan). */
export async function untold(chatId: number): Promise<DuelRun[]> {
  if (!useMongo()) return [...mem.values()].filter((r) => r.chatId === chatId && r.plays.some((p) => !p.told)).map((r) => structuredClone(r));
  return (await col()).find({ chatId, plays: { $elemMatch: { told: { $ne: true } } } }).limit(10).toArray();
}
export async function markTold(runs: DuelRun[]): Promise<void> {
  for (const r of runs) {
    if (!useMongo()) { const m = mem.get(r._id); m?.plays.forEach((p) => (p.told = true)); continue; }
    await (await col()).updateOne({ _id: r._id }, { $set: { "plays.$[].told": true } });
  }
}

/** Mening oxirgi duellarim: o'zim yaratgan poygalar va ularga qarshi natijalar. */
export async function myRuns(chatId: number, limit = 10): Promise<DuelRun[]> {
  if (!useMongo()) return [...mem.values()].filter((r) => r.chatId === chatId).sort((a, b) => +b.createdAt - +a.createdAt).slice(0, limit);
  return (await col()).find({ chatId }).sort({ createdAt: -1 }).limit(limit).toArray();
}

/** O'yin sessiyasidagi duel holati. */
export interface DuelState {
  /** Raqib poygasi (null — robot). */
  runId: string | null;
  friend?: boolean;
  opp: { name: string | null; score: number; time: number; times: number[]; bot?: boolean; avatar?: string | null; frame?: string | null };
  /** "Boshlash" bosilgan vaqt (server). */
  goAt: number | null;
  /** Har quti ochilgan vaqt (goAt dan, ms). */
  at: (number | null)[];
  base: Lang; target: Lang; level: Level;
}

/** Duel natijasi: mening vaqtim va kim yutdi. */
export function duelResult(st: GameState & { duel?: DuelState }, score: number): { score: number; time: number; outcome: Outcome } | null {
  const d = st.duel;
  if (!d) return null;
  const time = Math.max(0, ...d.at.map((x) => x ?? 0));
  return { score, time, outcome: outcome({ score, time }, d.opp) };
}

export { flip };
