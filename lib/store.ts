import { del, head, list, put } from "@vercel/blob";
import type { Level, Story } from "./types.js";
import { isAge, isLang, isLevel, parseStep, type Prefs } from "./types.js";

/**
 * Saqlash: Vercel Blob (agar ulangan bo'lsa), aks holda xotira (faqat sinov uchun).
 * - matnlar: t/<id>.json  (bir marta yoziladi, o'zgarmaydi)
 * - foydalanuvchi darajasi: u/<chatId>/<LEVEL> (nomining o'zida saqlanadi)
 */
const memTexts = new Map<string, Story>();
const memLevels = new Map<number, Level>();

const useBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export async function saveStory(story: Story): Promise<void> {
  memTexts.set(story.id, story);
  if (!useBlob()) return;
  await put(`t/${story.id}.json`, JSON.stringify(story), {
    access: "public",
    addRandomSuffix: false,
    contentType: "application/json",
  });
}

export async function loadStory(id: string): Promise<Story | null> {
  const cached = memTexts.get(id);
  if (cached) return cached;
  if (!useBlob()) return null;
  try {
    const meta = await head(`t/${id}.json`);
    const res = await fetch(meta.url);
    if (!res.ok) return null;
    const story = (await res.json()) as Story;
    memTexts.set(id, story);
    return story;
  } catch {
    return null;
  }
}

const memPrefs = new Map<number, Prefs>();

/**
 * Sozlamalar Blob'da fayl nomining o'zida saqlanadi: u/<chatId>/<LEVEL>-<step>-<base><target>
 * (masalan u/123/A2-5-uzen). Eski "A2-5" ko'rinishi o'zbekcha -> inglizcha deb o'qiladi.
 */
function prefsName(p: Prefs): string {
  return `${p.level}-${p.step}-${p.base}${p.target}${p.age ? "-" + p.age : ""}`;
}
function parsePrefsName(name: string): Prefs | null {
  const [level, step, pair = "uzen", age] = name.split("-");
  const base = pair.slice(0, 2);
  const target = pair.slice(2, 4);
  if (!isLevel(level) || !isLang(base) || !isLang(target) || base === target) return null;
  return { level, step: parseStep(step), base, target, ...(isAge(age) ? { age } : {}) };
}

export async function savePrefs(chatId: number, prefs: Prefs): Promise<void> {
  memPrefs.set(chatId, prefs);
  if (!useBlob()) return;
  const prefix = `u/${chatId}/`;
  const name = prefsName(prefs);
  const { blobs } = await list({ prefix });
  const old = blobs.filter((b) => b.pathname !== prefix + name).map((b) => b.url);
  if (!blobs.some((b) => b.pathname === prefix + name)) {
    await put(prefix + name, name, { access: "public", addRandomSuffix: false, allowOverwrite: true });
  }
  if (old.length) await del(old);
}

export async function loadPrefs(chatId: number): Promise<Prefs | null> {
  const cached = memPrefs.get(chatId);
  if (cached) return cached;
  if (!useBlob()) return null;
  try {
    const { blobs } = await list({ prefix: `u/${chatId}/` });
    for (const b of blobs) {
      const prefs = parsePrefsName(b.pathname.split("/").pop() ?? "");
      if (prefs) {
        memPrefs.set(chatId, prefs);
        return prefs;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/** Blob'dagi barcha fayllarni prefiks bo'yicha (sahifalab) ro'yxatlaydi. */
async function listAll(prefix: string): Promise<string[]> {
  const out: string[] = [];
  let cursor: string | undefined;
  do {
    const res = await list({ prefix, cursor, limit: 1000 });
    out.push(...res.blobs.map((b) => b.pathname));
    cursor = res.hasMore ? res.cursor : undefined;
  } while (cursor);
  return out;
}

/** Barcha foydalanuvchilar va ularning sozlamalari (eslatmalar uchun). */
export async function listUsers(): Promise<Map<number, Prefs>> {
  if (!useBlob()) return new Map(memPrefs);
  const users = new Map<number, Prefs>();
  for (const path of await listAll("u/")) {
    const [, id, name] = path.split("/");
    const prefs = parsePrefsName(name ?? "");
    if (prefs && Number(id)) users.set(Number(id), prefs);
  }
  return users;
}

// ---------------- kunlik faollik (eslatma uchun) ----------------

/** Toshkent vaqti bo'yicha sana: 2026-11-30. */
export function tashkentDate(offsetDays = 0, now = Date.now()): string {
  return new Date(now + 5 * 3600_000 - offsetDays * 86400_000).toISOString().slice(0, 10);
}

const memActive = new Set<string>();

/** Foydalanuvchi bugun shug'ullandi (kuniga bir marta yoziladi). */
export async function markActive(chatId: number): Promise<void> {
  const date = tashkentDate();
  const key = `a/${date}/${chatId}`;
  if (memActive.has(key)) return;
  memActive.add(key);
  if (!useBlob()) return;
  const opts = { access: "public", addRandomSuffix: false, allowOverwrite: true } as const;
  // a/<sana>/<id> — eslatma uchun (kun bo'yicha), s/<id>/<sana> — streak uchun (foydalanuvchi bo'yicha)
  await Promise.all([put(key, "1", opts), put(`s/${chatId}/${date}`, "1", opts)]);
}

/** Foydalanuvchi faol bo'lgan kunlar (streak va kalendar uchun). */
export async function activeDates(chatId: number): Promise<string[]> {
  if (!useBlob()) {
    return [...memActive].filter((k) => k.endsWith(`/${chatId}`)).map((k) => k.split("/")[1]);
  }
  return (await listAll(`s/${chatId}/`)).map((p) => p.split("/").pop() ?? "").filter(Boolean);
}

/** Berilgan kuni faol bo'lgan foydalanuvchilar. */
export async function activeOn(date: string): Promise<Set<number>> {
  const prefix = `a/${date}/`;
  const ids = useBlob()
    ? await listAll(prefix)
    : [...memActive].filter((k) => k.startsWith(prefix));
  return new Set(ids.map((p) => Number(p.split("/").pop())).filter(Boolean));
}

/** Bugungi eslatma yuborilganmi (kuniga bir marta). true qaytsa — hozir belgilandi. */
const memReminded = new Set<string>();
export async function claimReminderRun(date: string): Promise<boolean> {
  const key = `r/${date}`;
  if (memReminded.has(key)) return false;
  if (useBlob()) {
    try {
      await head(key);
      return false;
    } catch {
      /* hali yuborilmagan */
    }
    await put(key, "1", { access: "public", addRandomSuffix: false, allowOverwrite: true });
  }
  memReminded.add(key);
  return true;
}

/**
 * "To'xtatish" belgisi. Vercel'da to'xtatish bosilishi boshqa serverga tushishi mumkin,
 * shuning uchun belgi umumiy xotirada (Blob) ham saqlanadi.
 */
const memCancelled = new Set<string>();
const cancelKey = (chatId: number, messageId: number) => `x/${chatId}-${messageId}`;

export async function markCancelled(chatId: number, messageId: number): Promise<void> {
  memCancelled.add(cancelKey(chatId, messageId));
  if (!useBlob()) return;
  await put(cancelKey(chatId, messageId), "1", { access: "public", addRandomSuffix: false, allowOverwrite: true });
}

export async function isCancelled(chatId: number, messageId: number): Promise<boolean> {
  if (memCancelled.has(cancelKey(chatId, messageId))) return true;
  if (!useBlob()) return false;
  try {
    await head(cancelKey(chatId, messageId));
    return true;
  } catch {
    return false;
  }
}
