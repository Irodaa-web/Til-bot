import { randomBytes } from "node:crypto";
import { getDb, useMongo } from "./mongo.js";

/**
 * Test va mashq sessiyalari. To'g'ri javoblar faqat shu yerda (serverda) saqlanadi —
 * ilovaga hech qachon yuborilmaydi. Sessiya 1 kundan keyin o'zi o'chadi (MongoDB TTL).
 */
export interface Session<T> {
  _id: string;
  chatId: number;
  kind: string;
  data: T;
  createdAt: Date;
}

const mem = new Map<string, Session<unknown>>();
export const sessionId = () => randomBytes(12).toString("hex");

async function col() {
  return (await getDb()).collection<Session<unknown>>("sessions");
}

export async function createSession<T>(chatId: number, kind: string, data: T): Promise<string> {
  const s: Session<T> = { _id: sessionId(), chatId, kind, data, createdAt: new Date() };
  if (!useMongo()) mem.set(s._id, s);
  else await (await col()).insertOne(s as Session<unknown>);
  return s._id;
}

/** Faqat shu foydalanuvchining shu turdagi sessiyasi. */
export async function loadSession<T>(chatId: number, kind: string, id: unknown): Promise<Session<T> | null> {
  if (typeof id !== "string" || !/^[0-9a-f]{24}$/.test(id)) return null;
  const s = !useMongo() ? mem.get(id) ?? null : await (await col()).findOne({ _id: id });
  return s && s.chatId === chatId && s.kind === kind ? (s as Session<T>) : null;
}

export async function saveSession<T>(s: Session<T>): Promise<void> {
  if (!useMongo()) { mem.set(s._id, s as Session<unknown>); return; }
  await (await col()).replaceOne({ _id: s._id }, s as Session<unknown>);
}
