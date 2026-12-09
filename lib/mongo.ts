import { MongoClient, type Db } from "mongodb";

/** Bitta umumiy MongoDB ulanishi (serverless'da qayta ishlatiladi). */
let clientPromise: Promise<MongoClient> | null = null;

export const useMongo = () => Boolean(process.env.MONGODB_URI);

export async function getDb(): Promise<Db> {
  clientPromise ??= (async () => {
    const client = new MongoClient(process.env.MONGODB_URI!, { maxPoolSize: 5, serverSelectionTimeoutMS: 8000 });
    await client.connect();
    const db = client.db("tilbot");
    await Promise.all([
      db.collection("words").createIndex({ chatId: 1, base: 1, target: 1, tr: 1 }, { unique: true }),
      db.collection("words").createIndex({ chatId: 1, due: 1 }),
      db.collection("history").createIndex({ chatId: 1, storyId: 1 }, { unique: true }),
      db.collection("history").createIndex({ chatId: 1, readAt: -1 }),
      db.collection("progress").createIndex({ chatId: 1 }, { unique: true }),
      db.collection("vocab").createIndex({ chatId: 1, target: 1, lemma: 1 }, { unique: true }),
      db.collection("wallets").createIndex({ chatId: 1 }, { unique: true }),
      db.collection("duels").createIndex({ base: 1, target: 1, level: 1, createdAt: -1 }),
      db.collection("duels").createIndex({ chatId: 1, createdAt: -1 }),
      db.collection("livewait").createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 }),
      db.collection("livewait").createIndex({ base: 1, target: 1, level: 1, status: 1, joinedAt: 1 }),
      db.collection("livewait").createIndex({ room: 1 }, { sparse: true }),
      db.collection("livematch").createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 }),
      db.collection("presence").createIndex({ base: 1, target: 1, seen: -1 }),
      db.collection("presence").createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 }),
      db.collection("sessions").createIndex({ createdAt: 1 }, { expireAfterSeconds: 86400 }),
    ]);
    return client;
  })().catch((e) => {
    clientPromise = null; // keyingi so'rovda qayta urinamiz
    throw e;
  });
  return (await clientPromise).db("tilbot");
}
