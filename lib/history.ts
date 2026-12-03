import { getDb, useMongo } from "./mongo.js";
import type { Lang, Level, Story } from "./types.js";

/** O'qilgan hikoyalar tarixi (📚). Har hikoya bir marta, oxirgi o'qilgan vaqti bilan. */
export interface HistoryItem {
  chatId: number;
  storyId: string;
  title: string;
  base: Lang;
  target: Lang;
  level: Level;
  readAt: Date;
}

const mem = new Map<string, HistoryItem>();

export async function addHistory(chatId: number, story: Story): Promise<void> {
  const item: HistoryItem = {
    chatId, storyId: story.id, title: story.title, level: story.level,
    base: story.base ?? "uz", target: story.target ?? "en", readAt: new Date(),
  };
  if (!useMongo()) {
    mem.set(`${chatId}:${story.id}`, item);
    return;
  }
  const col = (await getDb()).collection<HistoryItem>("history");
  await col.updateOne({ chatId, storyId: story.id }, { $set: item }, { upsert: true });
}

export async function listHistory(chatId: number, limit = 30): Promise<Omit<HistoryItem, "chatId">[]> {
  const strip = ({ chatId: _c, ...rest }: HistoryItem & { _id?: unknown }) => {
    const { _id, ...item } = rest as typeof rest & { _id?: unknown };
    return item;
  };
  if (!useMongo()) {
    return [...mem.values()].filter((x) => x.chatId === chatId).sort((a, b) => +b.readAt - +a.readAt).slice(0, limit).map(strip);
  }
  const col = (await getDb()).collection<HistoryItem>("history");
  return (await col.find({ chatId }).sort({ readAt: -1 }).limit(limit).toArray()).map(strip);
}
