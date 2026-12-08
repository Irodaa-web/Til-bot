import { getDb, useMongo } from "./mongo.js";
import { tashkentDate } from "./store.js";
import type { Lang } from "./types.js";

/**
 * 🔁 Qiyin so'zlar — har bir o'quvchi uchun alohida tahlil.
 *
 * Har bir o'yin tugaganda (gameEnd) birinchi urinish natijalari yoziladi:
 *   - xato topilgan so'z "qiyin so'zlar" ro'yxatiga tushadi (necha marta xato qilingani hisoblanadi);
 *   - qiyin so'z IKKI XIL KUNDA birinchi urinishda to'g'ri topilsa — o'rganildi, ro'yxatdan chiqadi.
 * O'quvchining oxirgi javoblari bo'yicha aniqligi hisoblanadi va takrorlash oralig'i shunga qarab tanlanadi:
 *   ko'p xato qiladigan — har kuni, o'rtacha — 3 kunda bir, yaxshi topadigan — haftada 2 marta (4 kunda bir).
 */
export interface WeakWord {
  chatId: number;
  target: Lang;
  /** Solishtirish kaliti — o'rganilayotgan tildagi so'z (kichik harf). */
  key: string;
  tr: string;
  src: string;
  /** Necha marta xato qilingan. */
  wrong: number;
  /** Oxirgi xatodan keyin birinchi urinishda to'g'ri topilgan kunlar. */
  okDays: string[];
  lastWrong: Date;
  updatedAt: Date;
}

export interface Learner {
  _id: string;
  chatId: number;
  target: Lang;
  /** Oxirgi javoblar: 1 — birinchi urinishda to'g'ri, 0 — xato (eng ko'pi RECENT ta). */
  recent: number[];
  /** Oxirgi "Qiyin so'zlar" takrorlashi. */
  lastReview?: Date;
  /** Oxirgi eslatma (Telegram xabari). */
  lastNotify?: Date;
}

export const RECENT = 60;
/** Ro'yxatdan chiqishi uchun necha xil kunda to'g'ri topishi kerak. */
export const LEARNED_DAYS = 2;
/** Takrorlash boshlanishi uchun kamida shuncha qiyin so'z. */
export const MIN_WEAK = 3;
const DAY = 86400_000;

const norm = (s: string) => s.toLowerCase().normalize("NFC").replace(/[ʻ’`‘]/g, "'").replace(/\s+/g, " ").trim().slice(0, 60);
const lid = (chatId: number, target: Lang) => `${chatId}:${target}`;

const memWeak = new Map<string, WeakWord>();
const memLearner = new Map<string, Learner>();
const wkey = (chatId: number, target: Lang, key: string) => `${chatId}:${target}:${key}`;

async function weakCol() { return (await getDb()).collection<WeakWord>("weak"); }
async function learnerCol() { return (await getDb()).collection<Learner>("learners"); }

async function getLearner(chatId: number, target: Lang): Promise<Learner> {
  const id = lid(chatId, target);
  const d = !useMongo() ? memLearner.get(id) ?? null : await (await learnerCol()).findOne({ _id: id });
  return d ? { ...d, recent: [...(d.recent ?? [])] } : { _id: id, chatId, target, recent: [] };
}
async function putLearner(l: Learner): Promise<void> {
  if (!useMongo()) { memLearner.set(l._id, structuredClone(l)); return; }
  const { _id, ...rest } = l;
  await (await learnerCol()).updateOne({ _id }, { $set: rest }, { upsert: true });
}

/** Aniqlik (0..1) va unga qarab takrorlash oralig'i (kun). Javoblar kam bo'lsa — o'rtacha (3 kun). */
export function reviewPlan(recent: number[]): { accuracy: number | null; days: number; size: number; tier: "weak" | "mid" | "strong" } {
  if (recent.length < 10) return { accuracy: null, days: 3, size: 8, tier: "mid" }; // javoblar kam — xulosa qilish erta
  const accuracy = recent.reduce((a, b) => a + b, 0) / recent.length;
  if (accuracy < 0.6) return { accuracy, days: 1, size: 10, tier: "weak" };
  if (accuracy < 0.85) return { accuracy, days: 3, size: 8, tier: "mid" };
  return { accuracy, days: 4, size: 6, tier: "strong" };
}

/** Bitta so'z bo'yicha yangi holat (sof funksiya — test uchun). null — o'rganildi, ro'yxatdan chiqadi. */
export function applyWeak(w: WeakWord | null, ok: boolean, today: string, base: { chatId: number; target: Lang; key: string; tr: string; src: string }): WeakWord | null | undefined {
  if (!ok) {
    return { ...(w ?? { ...base, wrong: 0, okDays: [], lastWrong: new Date(), updatedAt: new Date() }), tr: base.tr, src: base.src,
      wrong: (w?.wrong ?? 0) + 1, okDays: [], lastWrong: new Date(), updatedAt: new Date() };
  }
  if (!w) return undefined; // qiyin so'z emas — o'zgarish yo'q
  const okDays = w.okDays.includes(today) ? w.okDays : [...w.okDays, today];
  if (okDays.length >= LEARNED_DAYS) return null;
  return { ...w, okDays, updatedAt: new Date() };
}

/**
 * O'yin natijalari (birinchi urinish): qiyin so'zlar ro'yxatini va o'quvchi aniqligini yangilaydi.
 * `review` — bu "Qiyin so'zlar" takrorlashi edi (oxirgi takrorlash vaqti yoziladi).
 */
export async function recordWeak(
  chatId: number, target: Lang, results: { tr: string; src: string; ok: boolean }[], opts: { review?: boolean; today?: string } = {},
): Promise<void> {
  const today = opts.today ?? tashkentDate();
  const rs = results.map((r) => ({ ...r, key: norm(r.tr) })).filter((r) => r.key && r.src).slice(0, 40);
  const l = await getLearner(chatId, target);
  l.recent = [...l.recent, ...rs.map((r) => (r.ok ? 1 : 0))].slice(-RECENT);
  if (opts.review) l.lastReview = new Date();
  await putLearner(l);
  if (!rs.length) return;
  const keys = [...new Set(rs.map((r) => r.key))];
  const cur = new Map<string, WeakWord>();
  if (!useMongo()) for (const k of keys) { const w = memWeak.get(wkey(chatId, target, k)); if (w) cur.set(k, structuredClone(w)); }
  else for (const d of await (await weakCol()).find({ chatId, target, key: { $in: keys } }, { projection: { _id: 0 } }).toArray()) cur.set(d.key, d);
  const changed = new Map<string, WeakWord | null>();
  for (const r of rs) {
    const prev = changed.has(r.key) ? changed.get(r.key)! : cur.get(r.key) ?? null;
    const next = applyWeak(prev, r.ok, today, { chatId, target, key: r.key, tr: r.tr, src: r.src });
    if (next !== undefined) changed.set(r.key, next);
  }
  if (!changed.size) return;
  if (!useMongo()) {
    for (const [k, w] of changed) { if (w) memWeak.set(wkey(chatId, target, k), structuredClone(w)); else memWeak.delete(wkey(chatId, target, k)); }
    return;
  }
  await (await weakCol()).bulkWrite([...changed].map(([k, w]) => w
    ? { updateOne: { filter: { chatId, target, key: k }, update: { $set: w }, upsert: true } }
    : { deleteOne: { filter: { chatId, target, key: k } } }));
}

/** Eng qiyin so'zlar: ko'p xato qilinganlari va yaqinda xato qilinganlari birinchi. */
export async function weakWords(chatId: number, target: Lang, limit = 10): Promise<WeakWord[]> {
  const sort = (a: WeakWord, b: WeakWord) => b.wrong - a.wrong || +new Date(b.lastWrong) - +new Date(a.lastWrong);
  if (!useMongo()) return [...memWeak.values()].filter((w) => w.chatId === chatId && w.target === target).sort(sort).slice(0, limit);
  return (await (await weakCol()).find({ chatId, target }, { projection: { _id: 0 } }).sort({ wrong: -1, lastWrong: -1 }).limit(limit).toArray());
}

export async function countWeak(chatId: number, target: Lang): Promise<number> {
  if (!useMongo()) return [...memWeak.values()].filter((w) => w.chatId === chatId && w.target === target).length;
  return (await weakCol()).countDocuments({ chatId, target });
}

export interface WeakStatus {
  count: number;
  /** Aniqlik foizda (javoblar kam bo'lsa — null). */
  accuracy: number | null;
  /** Necha kunda bir takrorlanadi. */
  days: number;
  tier: "weak" | "mid" | "strong";
  /** Takrorlash vaqti keldimi. */
  due: boolean;
  /** Bitta takrorlashda nechta so'z. */
  size: number;
}

/** Takrorlash vaqti keldimi: qiyin so'zlar yetarli va oxirgi takrorlashdan beri oraliq o'tgan. */
export async function weakStatus(chatId: number, target: Lang, now = Date.now()): Promise<WeakStatus & { lastNotify?: Date }> {
  const [l, count] = await Promise.all([getLearner(chatId, target), countWeak(chatId, target)]);
  const plan = reviewPlan(l.recent);
  const since = l.lastReview ? now - +new Date(l.lastReview) : Infinity;
  const due = count >= MIN_WEAK && since >= plan.days * DAY - 3 * 3600_000; // 3 soat oldin — kunlik eslatmaga sig'sin
  return {
    count, accuracy: plan.accuracy === null ? null : Math.round(plan.accuracy * 100), days: plan.days, tier: plan.tier,
    due, size: plan.size, lastNotify: l.lastNotify,
  };
}

/** Eslatma yuborishga arziydimi: takrorlash vaqti kelgan va oxirgi eslatmadan beri oraliq o'tgan. */
export function shouldNotify(s: WeakStatus & { lastNotify?: Date }, now = Date.now()): boolean {
  if (!s.due) return false;
  return !s.lastNotify || now - +new Date(s.lastNotify) >= s.days * DAY - 3 * 3600_000;
}

export async function markNotified(chatId: number, target: Lang, now = new Date()): Promise<void> {
  const l = await getLearner(chatId, target);
  l.lastNotify = now;
  await putLearner(l);
}
