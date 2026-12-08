import { getDb, useMongo } from "./mongo.js";
import { newRunId, outcome, type Outcome } from "./duel.js";
import type { GameItem } from "./games.js";
import type { Lang, Level } from "./types.js";

/**
 * 🟢 Jonli duel — ikki o'quvchi bir vaqtda, real vaqtda poyga qiladi.
 *
 * Navbat: o'quvchi "Jonli raqib"ni bosadi → shu tillar va darajada kutayotgan bo'lsa — darhol juftlanadi,
 * aks holda navbatga turadi (ilova har 1.5 soniyada so'rab turadi — WebSocket'siz, serverless'ga mos).
 * Juftlangach ikkalasiga bir xil so'zlar va bir xil boshlanish vaqti (startAt) beriladi: 3-2-1 va poyga.
 * Poyga paytida har biri raqibining nechta qutini ochganini ko'rib turadi.
 * G'olib — duel qoidasi bilan (ko'proq birinchi urinishda to'g'ri, teng bo'lsa — tezroq).
 * Raqib chiqib ketsa (20 soniya javob bermasa) yoki juda cho'zilsa — qolgan o'quvchi yutadi.
 */
export interface LiveWait {
  _id: number; // chatId
  base: Lang; target: Lang; level: Level;
  name: string | null; avatar: string | null; frame: string | null;
  items: Pick<GameItem, "tr" | "src" | "lemma" | "base">[];
  /** Oxirgi so'rov (ms) — ilova yopilgan bo'lsa navbatdan chiqadi. */
  seen: number;
  joinedAt: number;
  status: "waiting" | "claimed" | "matched";
  matchId?: string;
  sid?: string;
  expireAt: Date;
}

export interface LivePlayer {
  chatId: number;
  name: string | null; avatar: string | null; frame: string | null;
  sid: string;
  /** Ochilgan qutilar va birinchi urinishda to'g'rilar (jonli ko'rsatish uchun). */
  solved: number;
  score: number;
  seen: number;
  done?: { score: number; time: number };
  /** Tanga berildimi (natija bir marta). */
  paid?: boolean;
}

export interface LiveMatch {
  _id: string;
  base: Lang; target: Lang; level: Level;
  total: number;
  startAt: number;
  players: [LivePlayer, LivePlayer];
  expireAt: Date;
}

/** Sessiyadagi jonli duel holati. */
export interface LiveState { matchId: string; idx: 0 | 1; startAt: number; at: (number | null)[] }

/** Navbatdagi o'quvchi shu vaqtdan beri so'ramasa — ilovani yopgan hisoblanadi. */
export const WAIT_STALE = 8000;
/** Poyga paytida raqib shuncha javob bermasa — chiqib ketgan. */
export const GONE_AFTER = 20000;
/** Juftlangandan keyin 3-2-1 gacha vaqt (ikkinchi o'quvchi ham bilib olishi uchun). */
export const START_DELAY = 5000;
/** Poyga ko'pi bilan shuncha davom etadi (keyin tugatmagan — yutqazgan). */
export const MAX_RACE = 6 * 60_000;
export const LIVE_COINS = { win: 15, draw: 7, lose: 3 } as const;

const memWait = new Map<number, LiveWait>();
const memMatch = new Map<string, LiveMatch>();
async function waits() { return (await getDb()).collection<LiveWait>("livewait"); }
async function matches() { return (await getDb()).collection<LiveMatch>("livematch"); }
const exp = (ms: number) => new Date(Date.now() + ms);

/** Kutayotgan raqibni egallash (bir vaqtda ikki kishi olib ketmasligi uchun — atomik). */
export async function claimWaiting(chatId: number, base: Lang, target: Lang, level: Level, now = Date.now()): Promise<LiveWait | null> {
  if (!useMongo()) {
    const w = [...memWait.values()].filter((x) => x._id !== chatId && x.status === "waiting" && x.base === base && x.target === target
      && x.level === level && x.seen >= now - WAIT_STALE).sort((a, b) => a.joinedAt - b.joinedAt)[0];
    if (!w) return null;
    w.status = "claimed";
    return structuredClone(w);
  }
  return (await waits()).findOneAndUpdate(
    { _id: { $ne: chatId }, status: "waiting", base, target, level, seen: { $gte: now - WAIT_STALE } },
    { $set: { status: "claimed" } }, { sort: { joinedAt: 1 }, returnDocument: "after" },
  );
}

export async function putWaiting(w: Omit<LiveWait, "expireAt" | "status">): Promise<void> {
  const doc: LiveWait = { ...w, status: "waiting", expireAt: exp(120_000) };
  if (!useMongo()) { memWait.set(w._id, structuredClone(doc)); return; }
  const { _id, ...rest } = doc;
  await (await waits()).replaceOne({ _id }, { _id, ...rest } as LiveWait, { upsert: true });
}

export async function getWaiting(chatId: number): Promise<LiveWait | null> {
  if (!useMongo()) return memWait.has(chatId) ? structuredClone(memWait.get(chatId)!) : null;
  return (await waits()).findOne({ _id: chatId });
}

/** Navbatda turibdi — "hali shu yerdaman". */
export async function touchWaiting(chatId: number, now = Date.now()): Promise<void> {
  if (!useMongo()) { const w = memWait.get(chatId); if (w) w.seen = now; return; }
  await (await waits()).updateOne({ _id: chatId }, { $set: { seen: now, expireAt: exp(120_000) } });
}

export async function setMatched(chatId: number, matchId: string, sid: string): Promise<void> {
  if (!useMongo()) { const w = memWait.get(chatId); if (w) Object.assign(w, { status: "matched", matchId, sid }); return; }
  await (await waits()).updateOne({ _id: chatId }, { $set: { status: "matched", matchId, sid } });
}

/** Navbatdan chiqish (faqat hali juftlanmagan bo'lsa). */
export async function leaveWaiting(chatId: number): Promise<void> {
  if (!useMongo()) { if (memWait.get(chatId)?.status === "waiting") memWait.delete(chatId); return; }
  await (await waits()).deleteOne({ _id: chatId, status: "waiting" });
}
export async function dropWaiting(chatId: number): Promise<void> {
  if (!useMongo()) { memWait.delete(chatId); return; }
  await (await waits()).deleteOne({ _id: chatId });
}

/** Hozir shu tillarda raqib kutayotganlar soni (o'zidan tashqari). */
export async function waitingCount(chatId: number, base: Lang, target: Lang, now = Date.now()): Promise<number> {
  if (!useMongo()) return [...memWait.values()].filter((x) => x._id !== chatId && x.status === "waiting" && x.base === base && x.target === target && x.seen >= now - WAIT_STALE).length;
  return (await waits()).countDocuments({ _id: { $ne: chatId }, status: "waiting", base, target, seen: { $gte: now - WAIT_STALE } });
}

export const newMatchId = newRunId;

export async function saveMatch(m: Omit<LiveMatch, "expireAt">): Promise<void> {
  const doc = { ...m, expireAt: exp(86400_000) };
  if (!useMongo()) { memMatch.set(m._id, structuredClone(doc)); return; }
  await (await matches()).insertOne(doc);
}

export async function getMatch(id: string): Promise<LiveMatch | null> {
  if (!useMongo()) return memMatch.has(id) ? structuredClone(memMatch.get(id)!) : null;
  return (await matches()).findOne({ _id: id });
}

/** Bitta o'yinchining maydonlarini yangilash (ikkinchisinikiga tegmaydi). */
export async function updatePlayer(id: string, idx: 0 | 1, set: Partial<LivePlayer>): Promise<void> {
  if (!useMongo()) { const m = memMatch.get(id); if (m) Object.assign(m.players[idx], structuredClone(set)); return; }
  await (await matches()).updateOne({ _id: id }, { $set: Object.fromEntries(Object.entries(set).map(([k, v]) => [`players.${idx}.${k}`, v])) });
}

/** Tangani bir marta berish uchun: paid false bo'lsa true qiladi va true qaytaradi. */
export async function claimPay(id: string, idx: 0 | 1): Promise<boolean> {
  if (!useMongo()) {
    const p = memMatch.get(id)?.players[idx];
    if (!p || p.paid) return false;
    p.paid = true;
    return true;
  }
  const r = await (await matches()).updateOne({ _id: id, [`players.${idx}.paid`]: { $ne: true } }, { $set: { [`players.${idx}.paid`]: true } });
  return r.modifiedCount === 1;
}

export interface LiveOutcome { outcome: Outcome; forfeit: boolean }

/**
 * Natija aniqmi (sof funksiya): ikkalasi tugatgan bo'lsa — duel qoidasi;
 * raqib chiqib ketgan yoki vaqt tugagan bo'lsa (o'zi tugatgan) — o'zi yutadi; aks holda — hali kutiladi (null).
 */
export function resolve(m: LiveMatch, idx: 0 | 1, now = Date.now()): LiveOutcome | null {
  const me = m.players[idx], op = m.players[1 - idx];
  if (!me.done) return null;
  if (op.done) return { outcome: outcome(me.done, op.done), forfeit: false };
  if (now - op.seen > GONE_AFTER || now > m.startAt + MAX_RACE) return { outcome: "win", forfeit: true };
  return null;
}

/** Raqib haqida ilovaga ko'rsatiladigan jonli ma'lumot. */
export function oppLive(m: LiveMatch, idx: 0 | 1, now = Date.now()) {
  const op = m.players[1 - idx];
  return { solved: op.solved, total: m.total, done: Boolean(op.done), gone: !op.done && now - op.seen > GONE_AFTER };
}
