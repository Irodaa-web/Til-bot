import { getDb, useMongo } from "./mongo.js";

/**
 * 📊 Savollar statistikasi (klassik test nazariyasi).
 * Har savol uchun:
 *   p   — qiyinlik: to'g'ri javob berganlar ulushi;
 *   rpb — ajrata olish (point-biserial): savolni to'g'ri yechganlar qolgan savollarda ham yaxshiroqmi.
 *         Manfiy bo'lsa — kuchli o'quvchilar shu savolda ko'proq adashmoqda: javob kaliti noto'g'ri yoki savol noaniq.
 * Yetarli javob yig'ilgach (n ≥ 20) yomon savollar avtomatik chetlatiladi.
 */
export interface ItemDoc {
  _id: string;
  kind: string;
  /** Qisqa matn (statistika sahifasida ko'rsatish uchun, javobsiz). */
  label: string;
  n: number;
  /** To'g'ri javoblar soni. */
  n1: number;
  /** "Qolgan ball" (0..1) yig'indisi, kvadratlari yig'indisi va to'g'ri yechganlarniki. */
  sT: number;
  sT2: number;
  sT1: number;
}
export interface ItemStat { key: string; kind: string; label: string; n: number; p: number; rpb: number | null }

export const MIN_N = 20;
const mem = new Map<string, ItemDoc>();

async function col() {
  return (await getDb()).collection<ItemDoc>("itemstats");
}

export interface Response1 { key: string; kind: string; label: string; correct: boolean; /** Qolgan savollardagi natija (0..1). */ rest: number }

/** Bir urinishdagi javoblarni qo'shadi. */
export async function recordItems(rs: Response1[]): Promise<void> {
  const list = rs.filter((r) => r.key && Number.isFinite(r.rest)).slice(0, 60);
  if (!list.length) return;
  if (!useMongo()) {
    for (const r of list) {
      const d = mem.get(r.key) ?? { _id: r.key, kind: r.kind, label: r.label, n: 0, n1: 0, sT: 0, sT2: 0, sT1: 0 };
      d.n++; d.sT += r.rest; d.sT2 += r.rest * r.rest;
      if (r.correct) { d.n1++; d.sT1 += r.rest; }
      mem.set(r.key, d);
    }
    return;
  }
  await (await col()).bulkWrite(list.map((r) => ({
    updateOne: {
      filter: { _id: r.key },
      update: {
        $setOnInsert: { kind: r.kind, label: r.label.slice(0, 120) },
        $inc: { n: 1, n1: r.correct ? 1 : 0, sT: r.rest, sT2: r.rest * r.rest, sT1: r.correct ? r.rest : 0 },
      },
      upsert: true,
    },
  })));
}

/** p va point-biserial korrelyatsiya. */
export function computeStat(d: ItemDoc): ItemStat {
  const p = d.n ? d.n1 / d.n : 0;
  let rpb: number | null = null;
  const n0 = d.n - d.n1;
  if (d.n >= 2 && d.n1 > 0 && n0 > 0) {
    const mean = d.sT / d.n;
    const sd = Math.sqrt(Math.max(0, d.sT2 / d.n - mean * mean));
    if (sd > 1e-9) {
      const m1 = d.sT1 / d.n1;
      const m0 = (d.sT - d.sT1) / n0;
      rpb = ((m1 - m0) / sd) * Math.sqrt(p * (1 - p));
    }
  }
  return { key: d._id, kind: d.kind, label: d.label, n: d.n, p, rpb };
}

/**
 * Yomon savol: yetarli javob bor va
 *  - ajrata olish manfiy (kuchlilar ko'proq adashadi — kalit xato/savol noaniq), yoki
 *  - taxmin qilishdan ham past natija (p < `floor`, masalan 3 variantda 0.2) — kalit xato bo'lishi ehtimoli katta.
 */
export function isBad(s: ItemStat, floor = 0.2): boolean {
  if (s.n < MIN_N) return false;
  return (s.rpb !== null && s.rpb < 0) || s.p < floor;
}

export async function getStats(keys: string[]): Promise<Map<string, ItemStat>> {
  if (!keys.length) return new Map();
  const docs = !useMongo()
    ? keys.flatMap((k) => (mem.has(k) ? [mem.get(k)!] : []))
    : await (await col()).find({ _id: { $in: keys } }).toArray();
  return new Map(docs.map((d) => [d._id, computeStat(d)]));
}

/** Kalitlar ichidan yomonlarini qaytaradi. */
export async function badKeys(keys: string[], floor = 0.2): Promise<Set<string>> {
  const st = await getStats(keys).catch(() => new Map<string, ItemStat>());
  return new Set([...st.values()].filter((s) => isBad(s, floor)).map((s) => s.key));
}

/** Umumiy ko'rinish (statistika sahifasi uchun): turi bo'yicha. */
export async function allStats(kind?: string, limit = 2000): Promise<ItemStat[]> {
  const docs = !useMongo()
    ? [...mem.values()].filter((d) => !kind || d.kind === kind)
    : await (await col()).find(kind ? { kind } : {}).limit(limit).toArray();
  return docs.map(computeStat);
}

/** Bir urinish natijalaridan "qolgan ball" (shu savolsiz) bilan javoblar ro'yxatini tuzadi. */
export function withRest(items: { key: string; kind: string; label: string; correct: boolean }[]): Response1[] {
  const total = items.length;
  const right = items.filter((x) => x.correct).length;
  return items.map((x) => ({ ...x, rest: total > 1 ? (right - (x.correct ? 1 : 0)) / (total - 1) : 0 }));
}
