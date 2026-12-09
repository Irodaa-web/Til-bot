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
 *
 * 👋 Do'st bilan: o'quvchi "xona" ochadi (6 belgili kod + t.me havola) — u umumiy navbatda ko'rinmaydi.
 * Do'st havola yoki kod bilan kiradi → xona "claimed". Poyga faqat ikkalasi ham ilovada bo'lganda boshlanadi
 * (ikkalasi ham so'nggi 4 soniyada so'ragan): do'stini chaqirish uchun Telegram'ga chiqib ketgan o'quvchi
 * qaytib kelguncha do'sti "kutilmoqda" oynasida turadi. Boshlashni kim birinchi ko'rsa (atomik) — o'sha yaratadi.
 */
/** Xonaga kirgan do'st. */
export interface LiveGuest {
  chatId: number;
  name: string | null; avatar: string | null; frame: string | null;
  seen: number;
  /** Poyga boshlangach — do'stning o'yin sessiyasi. */
  sid?: string;
}

export interface LiveWait {
  _id: number; // chatId
  base: Lang; target: Lang; level: Level;
  name: string | null; avatar: string | null; frame: string | null;
  items: Pick<GameItem, "tr" | "src" | "lemma" | "base">[];
  /** Oxirgi so'rov (ms) — ilova yopilgan bo'lsa navbatdan chiqadi. */
  seen: number;
  joinedAt: number;
  status: "waiting" | "claimed" | "starting" | "matched";
  matchId?: string;
  sid?: string;
  /** 👋 Do'st xonasi kodi (bo'lsa — umumiy navbatda ko'rinmaydi). */
  room?: string;
  guest?: LiveGuest | null;
  /** Shu duelning qayta o'yini (ikkalasi "Yana" bosganda bitta xona). */
  rematchOf?: string;
  /** 🟢 Bot orqali yuborilgan takliflar: havoladagi belgi va yuborilgan xabarlar (poyga boshlansa — yopiladi). */
  invite?: string;
  invites?: { c: number; m: number }[];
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
  /** 👋 Do'st bilan (xona orqali). */
  friend?: boolean;
  /** Qayta o'yin xonasi kodi (birinchi "Yana" bosgan ochadi, ikkinchisi kiradi). */
  rematch?: string;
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
/** Xona shuncha turadi (do'st havolani ochguncha). */
export const ROOM_TTL = 15 * 60_000;
/** Xona egasi shuncha vaqt so'ramasa — xonani tashlab ketgan (do'st kira olmaydi). */
export const ROOM_STALE = 3 * 60_000;
/** Poyga boshlanishi uchun ikkalasi ham shu vaqt ichida so'ragan bo'lishi kerak. */
export const ROOM_FRESH = 4000;

const memWait = new Map<number, LiveWait>();
const memMatch = new Map<string, LiveMatch>();
async function waits() { return (await getDb()).collection<LiveWait>("livewait"); }
async function matches() { return (await getDb()).collection<LiveMatch>("livematch"); }
const exp = (ms: number) => new Date(Date.now() + ms);

/** Kutayotgan raqibni egallash (bir vaqtda ikki kishi olib ketmasligi uchun — atomik). */
export async function claimWaiting(chatId: number, base: Lang, target: Lang, level: Level, now = Date.now()): Promise<LiveWait | null> {
  if (!useMongo()) {
    const w = [...memWait.values()].filter((x) => x._id !== chatId && !x.room && x.status === "waiting" && x.base === base && x.target === target
      && x.level === level && x.seen >= now - WAIT_STALE).sort((a, b) => a.joinedAt - b.joinedAt)[0];
    if (!w) return null;
    w.status = "claimed";
    return structuredClone(w);
  }
  return (await waits()).findOneAndUpdate(
    { _id: { $ne: chatId }, status: "waiting", room: { $exists: false }, base, target, level, seen: { $gte: now - WAIT_STALE } },
    { $set: { status: "claimed" } }, { sort: { joinedAt: 1 }, returnDocument: "after" },
  );
}

export async function putWaiting(w: Omit<LiveWait, "expireAt" | "status">): Promise<void> {
  const doc: LiveWait = { ...w, status: "waiting", expireAt: exp(w.room ? ROOM_TTL : 120_000) };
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
  // xona uzoqroq turadi — muddatini qisqartirmaymiz ($max)
  await (await waits()).updateOne({ _id: chatId }, { $set: { seen: now }, $max: { expireAt: exp(120_000) } });
}

export async function setMatched(chatId: number, matchId: string, sid: string): Promise<void> {
  if (!useMongo()) { const w = memWait.get(chatId); if (w) Object.assign(w, { status: "matched", matchId, sid }); return; }
  await (await waits()).updateOne({ _id: chatId }, { $set: { status: "matched", matchId, sid } });
}

/** Navbatdan chiqish (faqat hali juftlanmagan bo'lsa). Xonani esa do'st kirgan bo'lsa ham yopish mumkin (poyga boshlanmagan). */
export async function leaveWaiting(chatId: number): Promise<void> {
  if (!useMongo()) {
    const w = memWait.get(chatId);
    if (w && (w.status === "waiting" || (w.room && w.status === "claimed"))) memWait.delete(chatId);
    return;
  }
  await (await waits()).deleteOne({ _id: chatId, $or: [{ status: "waiting" }, { status: "claimed", room: { $exists: true } }] });
}
export async function dropWaiting(chatId: number): Promise<void> {
  if (!useMongo()) { memWait.delete(chatId); return; }
  await (await waits()).deleteOne({ _id: chatId });
}

/** Hozir shu tillarda raqib kutayotganlar soni (o'zidan tashqari). */
export async function waitingCount(chatId: number, base: Lang, target: Lang, now = Date.now()): Promise<number> {
  if (!useMongo()) return [...memWait.values()].filter((x) => x._id !== chatId && !x.room && x.status === "waiting" && x.base === base && x.target === target && x.seen >= now - WAIT_STALE).length;
  return (await waits()).countDocuments({ _id: { $ne: chatId }, status: "waiting", room: { $exists: false }, base, target, seen: { $gte: now - WAIT_STALE } });
}

/** 🟢 Taklif havolasi orqali kelgan o'quvchi aynan shu kutayotganni egallaydi (darajasi boshqa bo'lsa ham). */
export async function claimInvite(token: string, chatId: number, base: Lang, target: Lang, now = Date.now()): Promise<LiveWait | null> {
  if (!useMongo()) {
    const w = [...memWait.values()].find((x) => x.invite === token);
    if (!w || w._id === chatId || w.room || w.status !== "waiting" || w.base !== base || w.target !== target || w.seen < now - WAIT_STALE) return null;
    w.status = "claimed";
    return structuredClone(w);
  }
  return (await waits()).findOneAndUpdate(
    { invite: token, _id: { $ne: chatId }, room: { $exists: false }, status: "waiting", base, target, seen: { $gte: now - WAIT_STALE } },
    { $set: { status: "claimed" } }, { returnDocument: "after" },
  );
}

/** Yuborilgan taklif xabarlarini yozib qo'yamiz. false — kutish allaqachon tugagan (xabarlarni darhol yopish kerak). */
export async function setInvites(chatId: number, token: string, invites: { c: number; m: number }[]): Promise<boolean> {
  if (!useMongo()) {
    const w = memWait.get(chatId);
    if (!w || w.invite !== token || w.status !== "waiting") return false;
    w.invites = structuredClone(invites);
    return true;
  }
  const r = await (await waits()).updateOne({ _id: chatId, invite: token, status: "waiting" }, { $set: { invites } });
  return r.modifiedCount === 1;
}

/** Hozir navbatda, xonada yoki jonli poygada turganlar (ularga taklif yubormaymiz). */
export async function busyIds(ids: number[], now = Date.now()): Promise<Set<number>> {
  const since = now - 6 * 60_000; // poyga shundan uzoq cho'zilmaydi
  if (!useMongo()) {
    const racing = [...memMatch.values()].filter((m) => m.startAt >= since).flatMap((m) => m.players.map((p) => p.chatId));
    return new Set(ids.filter((id) => memWait.has(id) || racing.includes(id)));
  }
  const [w, m] = await Promise.all([
    (await waits()).find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray(),
    (await matches()).find({ "players.chatId": { $in: ids }, startAt: { $gte: since } }, { projection: { players: 1 } }).toArray(),
  ]);
  const out = new Set(w.map((x) => x._id));
  for (const x of m) for (const p of x.players) if (ids.includes(p.chatId)) out.add(p.chatId);
  return out;
}

export const newMatchId = newRunId;

// ---------- 👋 do'st xonasi ----------
const ROOM_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 0/O, 1/I adashmasin
export function newRoomCode(rnd = Math.random): string {
  return Array.from({ length: 6 }, () => ROOM_ABC[Math.floor(rnd() * ROOM_ABC.length)]).join("");
}
export const normRoom = (x: unknown): string | null => {
  const c = typeof x === "string" ? x.trim().toUpperCase() : "";
  return /^[A-Z0-9]{6}$/.test(c) ? c : null;
};

export async function getRoom(code: string): Promise<LiveWait | null> {
  if (!useMongo()) { const w = [...memWait.values()].find((x) => x.room === code); return w ? structuredClone(w) : null; }
  return (await waits()).findOne({ room: code });
}

/** Do'st xonaga kiradi (bo'sh, egasi yaqinda shu yerda bo'lgan, o'ziniki emas) — atomik. */
export async function claimRoom(code: string, guest: LiveGuest, now = Date.now()): Promise<LiveWait | null> {
  if (!useMongo()) {
    const w = [...memWait.values()].find((x) => x.room === code);
    if (!w || w._id === guest.chatId || w.status !== "waiting" || w.seen < now - ROOM_STALE) return null;
    Object.assign(w, { status: "claimed", guest: structuredClone(guest) });
    return structuredClone(w);
  }
  return (await waits()).findOneAndUpdate(
    { room: code, _id: { $ne: guest.chatId }, status: "waiting", seen: { $gte: now - ROOM_STALE } },
    { $set: { status: "claimed", guest } }, { returnDocument: "after" },
  );
}

/** Do'st "kutilmoqda" oynasida — "hali shu yerdaman". */
export async function touchGuest(code: string, chatId: number, now = Date.now()): Promise<void> {
  if (!useMongo()) { const w = [...memWait.values()].find((x) => x.room === code); if (w?.guest?.chatId === chatId) w.guest.seen = now; return; }
  await (await waits()).updateOne({ room: code, "guest.chatId": chatId }, { $set: { "guest.seen": now } });
}

/** Do'st chiqib ketdi (poyga hali boshlanmagan) — xona yana bo'sh. */
export async function releaseRoom(code: string, chatId: number): Promise<void> {
  if (!useMongo()) {
    const w = [...memWait.values()].find((x) => x.room === code);
    if (w && w.status === "claimed" && w.guest?.chatId === chatId) Object.assign(w, { status: "waiting", guest: null });
    return;
  }
  await (await waits()).updateOne({ room: code, status: "claimed", "guest.chatId": chatId }, { $set: { status: "waiting", guest: null } });
}

/** Holatni atomik o'zgartirish (bir vaqtda ikki so'rov poygani ikki marta yaratmasin). */
export async function transition(chatId: number, from: LiveWait["status"], to: LiveWait["status"]): Promise<LiveWait | null> {
  if (!useMongo()) {
    const w = memWait.get(chatId);
    if (!w || w.status !== from) return null;
    w.status = to;
    return structuredClone(w);
  }
  return (await waits()).findOneAndUpdate({ _id: chatId, status: from }, { $set: { status: to } }, { returnDocument: "after" });
}

export async function setRoomMatched(chatId: number, matchId: string, sid: string, guestSid: string): Promise<void> {
  if (!useMongo()) {
    const w = memWait.get(chatId);
    if (w) { Object.assign(w, { status: "matched", matchId, sid }); if (w.guest) w.guest.sid = guestSid; }
    return;
  }
  await (await waits()).updateOne({ _id: chatId }, { $set: { status: "matched", matchId, sid, "guest.sid": guestSid } });
}

/** Xona poygaga tayyormi: do'st kirgan va ikkalasi ham hozir ilovada. */
export const roomReady = (w: LiveWait, now = Date.now()) =>
  w.status === "claimed" && Boolean(w.guest) && now - w.seen <= ROOM_FRESH && now - w.guest!.seen <= ROOM_FRESH;

/** Qayta o'yin: birinchi "Yana" bosgan xona kodini yozadi (true), ikkinchisi tayyor kodni oladi. */
export async function claimRematch(matchId: string, code: string): Promise<boolean> {
  if (!useMongo()) {
    const m = memMatch.get(matchId);
    if (!m || m.rematch) return false;
    m.rematch = code;
    return true;
  }
  const r = await (await matches()).updateOne({ _id: matchId, rematch: { $exists: false } }, { $set: { rematch: code } });
  return r.modifiedCount === 1;
}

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
