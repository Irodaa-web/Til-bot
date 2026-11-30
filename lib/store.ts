import { del, head, list, put } from "@vercel/blob";
import type { Level, Story } from "./types.js";
import { isLevel } from "./types.js";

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

export async function saveLevel(chatId: number, level: Level): Promise<void> {
  memLevels.set(chatId, level);
  if (!useBlob()) return;
  const prefix = `u/${chatId}/`;
  const { blobs } = await list({ prefix });
  const old = blobs.filter((b) => b.pathname !== prefix + level).map((b) => b.url);
  if (!blobs.some((b) => b.pathname === prefix + level)) {
    await put(prefix + level, level, { access: "public", addRandomSuffix: false, allowOverwrite: true });
  }
  if (old.length) await del(old);
}

export async function loadLevel(chatId: number): Promise<Level | null> {
  const cached = memLevels.get(chatId);
  if (cached) return cached;
  if (!useBlob()) return null;
  try {
    const { blobs } = await list({ prefix: `u/${chatId}/` });
    const name = blobs.map((b) => b.pathname.split("/").pop()).find(isLevel);
    if (name) memLevels.set(chatId, name);
    return name ?? null;
  } catch {
    return null;
  }
}
