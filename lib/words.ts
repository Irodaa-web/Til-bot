import { MongoClient, ObjectId, type Collection } from "mongodb";
import type { Lang } from "./types.js";

/**
 * Saqlangan so'zlar (⭐) va takrorlash kartochkalari (🃏).
 * MONGODB_URI bo'lsa — MongoDB, bo'lmasa — xotira (faqat kompyuterda sinash uchun).
 *
 * Takrorlash (Leitner usuli): har bir so'zning "qutisi" bor. "Bilaman" — keyingi qutiga
 * o'tadi va keyinroq chiqadi; "Esimda yo'q" — boshiga qaytadi va ertaga yana chiqadi.
 */
export const INTERVAL_DAYS = [1, 3, 7, 14, 30, 60];

export interface Word {
  id: string;
  chatId: number;
  base: Lang;
  target: Lang;
  /** O'rganilayotgan tildagi so'z (masalan "window"). */
  tr: string;
  /** Asosiy tildagi so'z (masalan "derazadan"). */
  src: string;
  /** Hikoyadagi gap (asosiy tilda) va uning tarjimasi — misol uchun. */
  example: string;
  exampleTr: string;
  storyId: string;
  box: number;
  due: Date;
  createdAt: Date;
}

export type NewWord = Pick<Word, "chatId" | "base" | "target" | "tr" | "src" | "example" | "exampleTr" | "storyId">;

const DAY = 86400_000;
/** "Bilaman"dan keyin keyingi takrorlash vaqti. */
export function nextDue(box: number, known: boolean, now = Date.now()): { box: number; due: Date } {
  const nb = known ? Math.min(box + 1, INTERVAL_DAYS.length - 1) : 0;
  const days = known ? INTERVAL_DAYS[nb] : INTERVAL_DAYS[0];
  return { box: nb, due: new Date(now + days * DAY - 3600_000) }; // 1 soat oldin — kunlik takrorlashga sig'sin
}

/** O'zbekcha qo'shimchani (school-ga) olib tashlaydi — kartochkada toza so'z. */
export function cleanTr(tr: string, base: Lang): string {
  return (base === "uz" ? tr.replace(/-(ga|ka|qa|da|ta|dan|tan|ni|ning)$/, "") : tr).trim();
}

// ---------------- MongoDB ----------------

type WordDoc = Omit<Word, "id"> & { _id?: ObjectId };

let clientPromise: Promise<MongoClient> | null = null;
async function collection(): Promise<Collection<WordDoc>> {
  clientPromise ??= (async () => {
    const client = new MongoClient(process.env.MONGODB_URI!, { maxPoolSize: 5, serverSelectionTimeoutMS: 8000 });
    await client.connect();
    const col = client.db("tilbot").collection<WordDoc>("words");
    await col.createIndex({ chatId: 1, base: 1, target: 1, tr: 1 }, { unique: true });
    await col.createIndex({ chatId: 1, due: 1 });
    return client;
  })().catch((e) => {
    clientPromise = null; // keyingi so'rovda qayta urinamiz
    throw e;
  });
  return (await clientPromise).db("tilbot").collection<WordDoc>("words");
}

const toWord = (d: WordDoc & { _id: ObjectId }): Word => {
  const { _id, ...rest } = d;
  return { id: _id.toHexString(), ...rest };
};

// ---------------- xotira (MONGODB_URI yo'q bo'lsa) ----------------

const mem = new Map<string, Word>();
let memSeq = 0;

const useMongo = () => Boolean(process.env.MONGODB_URI);

// ---------------- umumiy funksiyalar ----------------

/** So'zni saqlaydi. Allaqachon bor bo'lsa — o'sha so'zni qaytaradi (takror qo'shilmaydi). */
export async function saveWord(w: NewWord): Promise<{ word: Word; created: boolean }> {
  const tr = cleanTr(w.tr, w.base);
  const doc: WordDoc = { ...w, tr, box: 0, due: new Date(Date.now() + DAY - 3600_000), createdAt: new Date() };
  if (!useMongo()) {
    const dup = [...mem.values()].find((x) => x.chatId === w.chatId && x.base === w.base && x.target === w.target && x.tr === tr);
    if (dup) return { word: dup, created: false };
    const word = { id: String(++memSeq), ...doc };
    mem.set(word.id, word);
    return { word, created: true };
  }
  const col = await collection();
  const res = await col.findOneAndUpdate(
    { chatId: w.chatId, base: w.base, target: w.target, tr },
    { $setOnInsert: doc },
    { upsert: true, returnDocument: "after", includeResultMetadata: true },
  );
  return { word: toWord(res.value as WordDoc & { _id: ObjectId }), created: !res.lastErrorObject?.updatedExisting };
}

export async function listWords(chatId: number, limit = 300): Promise<Word[]> {
  if (!useMongo()) return [...mem.values()].filter((x) => x.chatId === chatId).sort((a, b) => +b.createdAt - +a.createdAt);
  const col = await collection();
  return (await col.find({ chatId }).sort({ createdAt: -1 }).limit(limit).toArray()).map(toWord);
}

/** Bugun takrorlanadigan kartochkalar (eng eskisi birinchi). */
export async function dueWords(chatId: number, limit = 20, now = new Date()): Promise<Word[]> {
  if (!useMongo()) {
    return [...mem.values()].filter((x) => x.chatId === chatId && x.due <= now).sort((a, b) => +a.due - +b.due).slice(0, limit);
  }
  const col = await collection();
  return (await col.find({ chatId, due: { $lte: now } }).sort({ due: 1 }).limit(limit).toArray()).map(toWord);
}

export async function countWords(chatId: number, now = new Date()): Promise<{ total: number; due: number }> {
  if (!useMongo()) {
    const mine = [...mem.values()].filter((x) => x.chatId === chatId);
    return { total: mine.length, due: mine.filter((x) => x.due <= now).length };
  }
  const col = await collection();
  const [total, due] = await Promise.all([col.countDocuments({ chatId }), col.countDocuments({ chatId, due: { $lte: now } })]);
  return { total, due };
}

/** Kartochka javobi: "Bilaman" (true) yoki "Esimda yo'q" (false). */
export async function reviewWord(chatId: number, id: string, known: boolean): Promise<Word | null> {
  if (!useMongo()) {
    const w = mem.get(id);
    if (!w || w.chatId !== chatId) return null;
    Object.assign(w, nextDue(w.box, known));
    return w;
  }
  if (!ObjectId.isValid(id)) return null;
  const col = await collection();
  const cur = await col.findOne({ _id: new ObjectId(id), chatId });
  if (!cur) return null;
  const upd = nextDue(cur.box, known);
  await col.updateOne({ _id: cur._id }, { $set: upd });
  return toWord({ ...cur, ...upd } as WordDoc & { _id: ObjectId });
}

export async function deleteWord(chatId: number, id: string): Promise<boolean> {
  if (!useMongo()) {
    const w = mem.get(id);
    if (!w || w.chatId !== chatId) return false;
    return mem.delete(id);
  }
  if (!ObjectId.isValid(id)) return false;
  const col = await collection();
  return (await col.deleteOne({ _id: new ObjectId(id), chatId })).deletedCount === 1;
}
