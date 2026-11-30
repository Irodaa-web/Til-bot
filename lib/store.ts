import { del, head, list, put } from "@vercel/blob";
import type { Level, Story } from "./types.js";
import { isLevel, parseStep } from "./types.js";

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

/** Foydalanuvchi sozlamalari: daraja va har bosqichdagi so'z soni. */
export interface Prefs { level: Level; step: number }
const memPrefs = new Map<number, Prefs>();

/** Blob'da fayl nomining o'zida saqlanadi: u/<chatId>/<LEVEL>-<step> */
export async function savePrefs(chatId: number, prefs: Prefs): Promise<void> {
  memPrefs.set(chatId, prefs);
  if (!useBlob()) return;
  const prefix = `u/${chatId}/`;
  const name = `${prefs.level}-${prefs.step}`;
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
      const [level, step] = (b.pathname.split("/").pop() ?? "").split("-");
      if (isLevel(level)) {
        const prefs = { level, step: parseStep(step) };
        memPrefs.set(chatId, prefs);
        return prefs;
      }
    }
    return null;
  } catch {
    return null;
  }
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
