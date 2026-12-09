import { getDb, useMongo } from "./mongo.js";
import { loadPrefs, tashkentDate } from "./store.js";
import type { Lang } from "./types.js";

/**
 * 🟢 Jonli duelga taklif: kimdir raqib kutayotganda, hozir "onlayn" o'quvchilarga bot xabar yuboradi.
 *
 * Telegram botga foydalanuvchining onlaynligini ko'rsatmaydi — shuning uchun o'zimiz belgilaymiz:
 * ilova yoki botdan oxirgi marta qachon foydalangani (presence.seen). Oxirgi ONLINE daqiqa ichida
 * faol bo'lganlar "onlayn" hisoblanadi.
 *
 * Bezovta qilmaslik uchun:
 *   - bitta o'quvchiga kuniga ko'pi bilan PER_DAY ta taklif, oralarida kamida GAP;
 *   - bir kutishda ko'pi bilan MAX kishiga; bitta o'quvchi kuniga HOST_PER_DAY marta taklif tarqata oladi;
 *   - tunda (Toshkent 23:00–08:00) yuborilmaydi;
 *   - xabardagi "🔕" tugmasi yoki Duel bo'limidagi belgi bilan butunlay o'chiriladi.
 */
export const INVITE = {
  online: 15 * 60_000,
  max: 5,
  perDay: 2,
  gap: 3 * 3600_000,
  hostPerDay: 3,
  quietFrom: 23,
  quietTo: 8,
} as const;

/** Testlar uchun yoqib-o'chirish (ishlab turgan botda doim yoqiq). */
export const inviteSettings = { enabled: true, quietHours: true };

interface Presence {
  _id: number;
  base: Lang; target: Lang;
  /** Ilova yoki botdan oxirgi foydalanish (ms). */
  seen: number;
  /** Takliflarni o'chirgan. */
  off?: boolean;
  /** Olingan takliflar: kun, shu kundagi soni, oxirgisi (ms). */
  inv?: { d: string; n: number; at: number };
  /** O'zi tarqatgan takliflar: kun va soni. */
  host?: { d: string; n: number };
  expireAt: Date;
}

const mem = new Map<number, Presence>();
const lastTouch = new Map<number, number>();
async function col() { return (await getDb()).collection<Presence>("presence"); }

/** "Shu yerdaman" — ilova yoki botdan foydalanildi (bir daqiqada ko'pi bilan bir marta yoziladi). */
export async function touchPresence(chatId: number, now = Date.now()): Promise<void> {
  if (now - (lastTouch.get(chatId) ?? 0) < 60_000) return;
  lastTouch.set(chatId, now);
  const p = await loadPrefs(chatId);
  if (!p) return;
  const set = { base: p.base, target: p.target, seen: now, expireAt: new Date(now + 30 * 86400_000) };
  if (!useMongo()) { mem.set(chatId, { ...(mem.get(chatId) ?? { _id: chatId }), ...set }); return; }
  await (await col()).updateOne({ _id: chatId }, { $set: set }, { upsert: true });
}

/** Toshkentda tun — taklif yubormaymiz. */
export function quietNow(now = Date.now()): boolean {
  const h = new Date(now + 5 * 3600_000).getUTCHours();
  return h >= INVITE.quietFrom || h < INVITE.quietTo;
}

export async function inviteOff(chatId: number): Promise<boolean> {
  if (!useMongo()) return Boolean(mem.get(chatId)?.off);
  return Boolean((await (await col()).findOne({ _id: chatId }, { projection: { off: 1 } }))?.off);
}

export async function setInviteOff(chatId: number, off: boolean): Promise<void> {
  if (!useMongo()) {
    const p = mem.get(chatId);
    if (p) p.off = off;
    else { const pr = await loadPrefs(chatId); if (pr) mem.set(chatId, { _id: chatId, base: pr.base, target: pr.target, seen: 0, off, expireAt: new Date() }); }
    return;
  }
  const pr = off ? await loadPrefs(chatId) : null;
  await (await col()).updateOne({ _id: chatId },
    { $set: { off }, ...(pr ? { $setOnInsert: { base: pr.base, target: pr.target, seen: 0, expireAt: new Date(Date.now() + 365 * 86400_000) } } : {}) },
    { upsert: off });
}

/** Kunlik hisoblagich: bugun hali limitga yetmagan bo'lsa — bittaga oshiradi (atomik). */
async function bump(chatId: number, field: "inv" | "host", limit: number, today: string, now: number, gap = 0): Promise<boolean> {
  if (!useMongo()) {
    const p = mem.get(chatId);
    if (!p || (field === "inv" && p.off)) return false;
    const c = p[field];
    const n = c?.d === today ? c.n : 0;
    if (n >= limit) return false;
    if (field === "inv" && gap && p.inv && p.inv.at > now - gap) return false;
    if (field === "inv") p.inv = { d: today, n: n + 1, at: now };
    else p.host = { d: today, n: n + 1 };
    return true;
  }
  const filter: Record<string, unknown> = { _id: chatId, $or: [{ [`${field}.d`]: { $ne: today } }, { [`${field}.n`]: { $lt: limit } }] };
  if (field === "inv") {
    filter.off = { $ne: true };
    if (gap) filter.$and = [{ $or: [{ "inv.at": { $exists: false } }, { "inv.at": { $lt: now - gap } }] }];
  }
  const n = { $cond: [{ $eq: [`$${field}.d`, today] }, { $add: [`$${field}.n`, 1] }, 1] };
  const value = field === "inv" ? { d: today, n, at: now } : { d: today, n };
  const r = await (await col()).updateOne(filter, [{ $set: { [field]: value } }]);
  return r.modifiedCount === 1;
}

/**
 * Raqib kutayotgan `host` uchun taklif oladiganlarni tanlaydi: shu tillarda, hozir onlayn,
 * navbatda/poygada emas (`busy`), limiti tugamagan. Har biriga taklif hisoblanadi (atomik).
 */
export async function pickInvitees(
  host: number, base: Lang, target: Lang, busy: (ids: number[]) => Promise<Set<number>>, now = Date.now(),
): Promise<number[]> {
  if (!inviteSettings.enabled || (inviteSettings.quietHours && quietNow(now))) return [];
  const since = now - INVITE.online;
  let ids: number[];
  if (!useMongo()) {
    ids = [...mem.values()].filter((p) => p._id !== host && !p.off && p.base === base && p.target === target && p.seen >= since)
      .sort((a, b) => b.seen - a.seen).map((p) => p._id);
  } else {
    const list = await (await col()).find({ _id: { $ne: host }, base, target, seen: { $gte: since }, off: { $ne: true } }, { projection: { _id: 1 } })
      .sort({ seen: -1 }).limit(30).toArray();
    ids = list.map((p) => p._id);
  }
  if (!ids.length) return [];
  const taken = await busy(ids);
  ids = ids.filter((id) => !taken.has(id));
  if (!ids.length) return [];
  const today = tashkentDate(0, now);
  if (!useMongo() && !mem.has(host)) mem.set(host, { _id: host, base, target, seen: now, expireAt: new Date() });
  if (useMongo()) await (await col()).updateOne({ _id: host }, { $setOnInsert: { base, target, seen: now, expireAt: new Date(now + 30 * 86400_000) } }, { upsert: true });
  if (!(await bump(host, "host", INVITE.hostPerDay, today, now))) return [];
  const out: number[] = [];
  for (const id of ids) {
    if (out.length >= INVITE.max) break;
    if (await bump(id, "inv", INVITE.perDay, today, now, INVITE.gap)) out.push(id);
  }
  return out;
}

/** Testlar uchun: xotiradagi holatni tozalash. */
export function _resetPresence(): void { mem.clear(); lastTouch.clear(); }
