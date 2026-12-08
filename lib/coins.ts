import { getDb, useMongo } from "./mongo.js";
import { tashkentDate } from "./store.js";
import { leaderboard, pastRows, prevWeek, prizeFor, rankOf, weekOf } from "./league.js";
import { flip, markTold, untold, type Outcome } from "./duel.js";

/**
 * 🪙 Tangalar — ⭐ balldan ALOHIDA.
 *   ⭐ ball (XP) — o'qish natijasi: statistika va haftalik liga uchun, sarflanmaydi.
 *   🪙 tanga — mukofot valyutasi: do'konda sarflanadi (avatar, ramka, mashina rangi, streak muzlatish).
 *
 * Tanga qanday olinadi (suiiste'mol bo'lmasligi uchun kunlik chegara bilan):
 *   - o'yin tugadi (kamida 1 ta to'g'ri javob) — +2, qiyin so'zlar takrorlashi — +3; o'yinlardan kuniga ko'pi bilan 20;
 *   - hikoya oxirigacha o'qildi (har hikoyaga bir marta) — +3;
 *   - tushunish savollari (har hikoyaga bir marta) — +2;
 *   - kunlik maqsad: bir kunda 1 hikoya + 2 o'yin — +5;
 *   - har 7 kunlik streak — +20;
 *   - haftalik ligada 1–3 o'rin — 50 / 30 / 20;
 *   - ⚔️ duel: g'alaba +10, durang +5, mag'lubiyat +2; 🟢 jonli duel: +15 / +7 / +3 (ikkalasi birga kuniga 6 ta duelgacha);
 *     yozib olingan poygangizga qarshi o'ynagan raqib yutqazsa — sizga +3.
 */
export const EARN = { game: 2, review: 3, story: 3, quiz: 2, goal: 5, streak7: 20, gameCap: 20 } as const;
export const MAX_FREEZES = 2;
export const DUEL_COINS = { win: 10, draw: 5, lose: 2, owner: 3, daily: 6, perFriend: 3 } as const;

export type ItemKind = "avatar" | "frame" | "car" | "freeze";
export interface ShopItem { id: string; kind: ItemKind; price: number; icon?: string }

/** Do'kon. Avatar — tayyor rasmlar (o'zboshimchalik bilan rasm yuklash yo'q). */
export const SHOP: ShopItem[] = [
  { id: "freeze", kind: "freeze", price: 50, icon: "🧊" },
  { id: "av_fox", kind: "avatar", price: 30, icon: "🦊" },
  { id: "av_panda", kind: "avatar", price: 30, icon: "🐼" },
  { id: "av_frog", kind: "avatar", price: 30, icon: "🐸" },
  { id: "av_lion", kind: "avatar", price: 40, icon: "🦁" },
  { id: "av_tiger", kind: "avatar", price: 40, icon: "🐯" },
  { id: "av_octopus", kind: "avatar", price: 50, icon: "🐙" },
  { id: "av_unicorn", kind: "avatar", price: 60, icon: "🦄" },
  { id: "av_rocket", kind: "avatar", price: 60, icon: "🚀" },
  { id: "av_crown", kind: "avatar", price: 80, icon: "👑" },
  { id: "fr_gold", kind: "frame", price: 60 },
  { id: "fr_fire", kind: "frame", price: 80 },
  { id: "fr_rainbow", kind: "frame", price: 120 },
  { id: "car_red", kind: "car", price: 0 },
  { id: "car_blue", kind: "car", price: 50 },
  { id: "car_green", kind: "car", price: 60 },
  { id: "car_black", kind: "car", price: 70 },
  { id: "car_white", kind: "car", price: 70 },
  { id: "car_gold", kind: "car", price: 150 },
];
const item = (id: unknown) => SHOP.find((x) => x.id === id);
/** Har doim tanlash mumkin (bepul): qizil mashina, harfli avatar, ramkasiz. */
const FREE = new Set(["car_red", "av_none", "fr_none"]);

export interface Wallet {
  chatId: number;
  coins: number;
  /** Jami topilgan tangalar. */
  earned: number;
  owned: string[];
  equipped: { avatar?: string; frame?: string; car?: string };
  /** Sotib olingan streak muzlatishlar — har biri sotib olingan sana (faqat shundan KEYINGI kunni saqlaydi). */
  freezes: string[];
  /** Muzlatish bilan saqlangan kunlar (streakda faol hisoblanadi). */
  frozen: string[];
  /** Bugungi hisob (kunlik chegara va kunlik maqsad uchun). */
  day: { date: string; games: number; stories: number; gameCoins: number; goal: boolean; duels?: number; vs?: Record<string, number> };
  /** Oxirgi 7 kunlik streak mukofoti berilgan kun. */
  streakBonus?: string;
  /** Liga sovrinlari shu haftagacha tekshirilgan. */
  prizeChecked?: string;
  /** Ligada ko'rinadigan ism (Telegram'dagi ism). */
  name?: string;
  /** Ligada ismini yashirish. */
  hidden?: boolean;
  /** ⚔️ Do'st havolasi bilan kelgan, lekin hali sozlamalarni tanlamagan — tayyor bo'lgach shu duel ochiladi. */
  pendingDuel?: string | null;
  updatedAt: Date;
}

const mem = new Map<number, Wallet>();
async function col() { return (await getDb()).collection<Wallet>("wallets"); }

const fresh = (chatId: number, today: string): Wallet => ({
  chatId, coins: 0, earned: 0, owned: [], equipped: {}, freezes: [], frozen: [],
  day: { date: today, games: 0, stories: 0, gameCoins: 0, goal: false }, updatedAt: new Date(),
});

export async function getWallet(chatId: number, today = tashkentDate()): Promise<Wallet> {
  const w = !useMongo() ? (mem.has(chatId) ? structuredClone(mem.get(chatId)!) : null)
    : await (await col()).findOne({ chatId }, { projection: { _id: 0 } });
  const r = w ? { ...fresh(chatId, today), ...w } : fresh(chatId, today);
  if (r.day.date !== today) r.day = { date: today, games: 0, stories: 0, gameCoins: 0, goal: false };
  return r;
}
async function putWallet(w: Wallet): Promise<void> {
  w.updatedAt = new Date();
  if (!useMongo()) { mem.set(w.chatId, structuredClone(w)); return; }
  await (await col()).updateOne({ chatId: w.chatId }, { $set: w }, { upsert: true });
}

const give = (w: Wallet, n: number) => { w.coins += n; w.earned += n; return n; };

/** Kunlik maqsad: 1 hikoya + 2 o'yin. */
function goal(w: Wallet): number {
  if (w.day.goal || w.day.stories < 1 || w.day.games < 2) return 0;
  w.day.goal = true;
  return give(w, EARN.goal);
}

export interface Earned { earned: number; balance: number; goal: boolean }

/** O'yin tugadi. score — birinchi urinishda to'g'ri topilganlar (0 bo'lsa tanga yo'q). */
export async function earnGame(chatId: number, game: string, score: number, today = tashkentDate()): Promise<Earned> {
  const w = await getWallet(chatId, today);
  if (score < 1) return { earned: 0, balance: w.coins, goal: false };
  w.day.games++;
  const n = Math.max(0, Math.min(game === "review" ? EARN.review : EARN.game, EARN.gameCap - w.day.gameCoins));
  w.day.gameCoins += n;
  give(w, n);
  const g = goal(w);
  await putWallet(w);
  return { earned: n + g, balance: w.coins, goal: g > 0 };
}

/** ⚔️ Duel tugadi (kamida 1 to'g'ri javob). Kunlik o'yin hisobiga ham kiradi (kunlik maqsad). */
export async function earnDuel(
  chatId: number, result: Outcome, score: number, today = tashkentDate(), table: Record<Outcome, number> = DUEL_COINS, vs?: number,
): Promise<Earned> {
  const w = await getWallet(chatId, today);
  if (score < 1) return { earned: 0, balance: w.coins, goal: false };
  w.day.games++;
  w.day.duels = (w.day.duels ?? 0) + 1;
  // 👋 bir do'st bilan kuniga ko'pi bilan 3 ta duelga tanga (ikki akkaunt bilan tanga "ishlab olish"ning oldini olish)
  let friendOk = true;
  if (vs) {
    w.day.vs ??= {};
    w.day.vs[vs] = (w.day.vs[vs] ?? 0) + 1;
    friendOk = w.day.vs[vs] <= DUEL_COINS.perFriend;
  }
  const n = w.day.duels <= DUEL_COINS.daily && friendOk ? give(w, table[result]) : 0;
  const g = goal(w);
  await putWallet(w);
  return { earned: n + g, balance: w.coins, goal: g > 0 };
}

/** Hikoya oxirigacha o'qildi yoki tushunish savollari yechildi (har hikoyaga bir marta — buni chaqiruvchi tekshiradi). */
export async function earnStory(chatId: number, kind: "story" | "quiz", today = tashkentDate()): Promise<Earned> {
  const w = await getWallet(chatId, today);
  if (kind === "story") w.day.stories++;
  const n = give(w, kind === "story" ? EARN.story : EARN.quiz);
  const g = goal(w);
  await putWallet(w);
  return { earned: n + g, balance: w.coins, goal: g > 0 };
}

const back = (iso: string, n: number) => new Date(Date.parse(iso) - n * 86400_000).toISOString().slice(0, 10);

/**
 * 🧊 Streak muzlatish (sof funksiya): kecha (va undan oldin) o'tkazib yuborilgan kunlarni muzlatish bilan saqlaydi.
 * Har o'tkazib yuborilgan kun uchun o'sha kundan OLDIN sotib olingan bitta muzlatish sarflanadi (orqaga qarab sotib olib bo'lmaydi).
 * Muzlatish yetmasa — streak uziladi, muzlatishlar qoladi.
 */
export function applyFreezes(active: Set<string>, frozen: string[], freezes: string[], today: string): { frozen: string[]; freezes: string[]; used: string[] } {
  const on = (d: string) => active.has(d) || frozen.includes(d);
  const none = { frozen, freezes, used: [] as string[] };
  if (!freezes.length) return none;
  const missed: string[] = [];
  for (let i = 1; ; i++) {
    const d = back(today, i);
    if (on(d)) break;
    missed.push(d);
    if (missed.length > freezes.length) return none; // yetmaydi
  }
  if (!missed.length) return none;
  const left = [...freezes].sort();
  for (const d of [...missed].sort()) {
    const k = left.findIndex((b) => b < d);
    if (k < 0) return none;
    left.splice(k, 1);
  }
  return { frozen: [...frozen, ...missed].sort().slice(-60), freezes: left, used: missed };
}

export interface News {
  kind: "streak" | "prize" | "freeze" | "duel"; coins?: number; streak?: number; rank?: number; days?: number;
  /** duel: kim o'ynadi va natija (poyga egasi nuqtai nazaridan). */
  name?: string | null; outcome?: Outcome;
}

/**
 * Ilova ochilganda (me): muzlatishni qo'llash, 7 kunlik streak mukofoti, o'tgan hafta liga sovrini, ism.
 * `streakOf` — faol + muzlatilgan kunlar bo'yicha streakni hisoblaydi.
 */
export async function syncWallet(
  chatId: number, opts: { active: Set<string>; today?: string; name?: string; streakOf: (days: Set<string>) => number; now?: number },
): Promise<{ wallet: Wallet; news: News[]; streak: number; days: Set<string> }> {
  const today = opts.today ?? tashkentDate(0, opts.now);
  const w = await getWallet(chatId, today);
  const news: News[] = [];
  let dirty = false;
  const fz = applyFreezes(opts.active, w.frozen, w.freezes, today);
  if (fz.used.length) {
    w.frozen = fz.frozen; w.freezes = fz.freezes; dirty = true;
    news.push({ kind: "freeze", days: fz.used.length });
  }
  const days = new Set([...opts.active, ...w.frozen]);
  const streak = opts.streakOf(days);
  if (opts.active.has(today) && streak > 0 && streak % 7 === 0 && w.streakBonus !== today) {
    w.streakBonus = today; dirty = true;
    news.push({ kind: "streak", coins: give(w, EARN.streak7), streak });
  }
  // o'tgan hafta(lar) liga sovrini — tugagan haftalar uchun bir marta
  const prev = prevWeek(weekOf(opts.now));
  if ((w.prizeChecked ?? "") < prev) {
    const rows = await pastRows(chatId, w.prizeChecked ?? "", weekOf(opts.now)).catch(() => []);
    for (const r of rows) {
      const rank = await rankOf(r);
      const prize = prizeFor(rank, r.xp);
      if (prize) news.push({ kind: "prize", coins: give(w, prize), rank });
    }
    w.prizeChecked = prev; dirty = true;
  }
  // ⚔️ yozib olingan poygamga qarshi o'ynaganlar: natija va (yutgan bo'lsam) tanga
  const runs = await untold(chatId).catch(() => []);
  if (runs.length) {
    const hidden = await profiles(runs.flatMap((r) => r.plays.filter((p) => !p.told).map((p) => p.chatId))).catch(() => new Map());
    for (const r of runs) for (const p of r.plays.filter((x) => !x.told)) {
      const outcome = flip(p.result);
      const coins = outcome === "win" ? give(w, DUEL_COINS.owner) : 0;
      if (news.filter((x) => x.kind === "duel").length < 5) news.push({ kind: "duel", name: hidden.get(p.chatId)?.hidden ? null : p.name ?? null, outcome, coins });
    }
    await markTold(runs).catch((e) => console.error("duel: told failed", e));
    dirty = true;
  }
  const name = (opts.name ?? "").trim().slice(0, 32);
  if (name && name !== w.name) { w.name = name; dirty = true; }
  if (dirty) await putWallet(w);
  return { wallet: w, news, streak, days };
}

/** Ilovaga yuboriladigan qisqa ko'rinish. */
export const walletView = (w: Wallet) => ({
  coins: w.coins, earned: w.earned, owned: w.owned, equipped: w.equipped, freezes: w.freezes.length, hidden: Boolean(w.hidden),
  goal: { games: w.day.games, stories: w.day.stories, done: w.day.goal, gameCoins: w.day.gameCoins, gameCap: EARN.gameCap },
});

export type ShopError = "bad_item" | "owned" | "poor" | "max" | "not_owned";

export async function buy(chatId: number, id: unknown, today = tashkentDate()): Promise<{ wallet: Wallet } | { error: ShopError }> {
  const it = item(id);
  if (!it || it.price <= 0) return { error: "bad_item" };
  const w = await getWallet(chatId, today);
  if (it.kind === "freeze") { if (w.freezes.length >= MAX_FREEZES) return { error: "max" }; }
  else if (w.owned.includes(it.id)) return { error: "owned" };
  if (w.coins < it.price) return { error: "poor" };
  w.coins -= it.price;
  if (it.kind === "freeze") w.freezes = [...w.freezes, today];
  else {
    w.owned = [...w.owned, it.id];
    w.equipped = { ...w.equipped, [it.kind]: it.id }; // sotib olingani darhol qo'yiladi
  }
  await putWallet(w);
  return { wallet: w };
}

export async function equip(chatId: number, id: unknown): Promise<{ wallet: Wallet } | { error: ShopError }> {
  const kind = typeof id === "string" ? ({ av: "avatar", fr: "frame", car: "car" } as const)[id.split("_")[0] as "av"] : undefined;
  if (!kind || typeof id !== "string") return { error: "bad_item" };
  if (!FREE.has(id) && !item(id)) return { error: "bad_item" };
  const w = await getWallet(chatId);
  if (!FREE.has(id) && !w.owned.includes(id)) return { error: "not_owned" };
  w.equipped = { ...w.equipped, [kind]: id.endsWith("_none") ? undefined : id };
  await putWallet(w);
  return { wallet: w };
}

export async function setPendingDuel(chatId: number, runId: string | null): Promise<string | null> {
  const w = await getWallet(chatId);
  const prev = w.pendingDuel ?? null;
  if (prev === runId) return prev;
  w.pendingDuel = runId;
  await putWallet(w);
  return prev;
}

export async function setHidden(chatId: number, hidden: boolean): Promise<void> {
  const w = await getWallet(chatId);
  w.hidden = hidden;
  await putWallet(w);
}

/** Bir nechta o'quvchining ligada ko'rinadigan ma'lumoti. */
export async function profiles(ids: number[]): Promise<Map<number, Pick<Wallet, "name" | "hidden" | "equipped">>> {
  const list = !useMongo() ? ids.flatMap((id) => (mem.has(id) ? [mem.get(id)!] : []))
    : await (await col()).find({ chatId: { $in: ids } }, { projection: { _id: 0, chatId: 1, name: 1, hidden: 1, equipped: 1 } }).toArray();
  return new Map(list.map((w) => [w.chatId, { name: w.name, hidden: w.hidden, equipped: w.equipped ?? {} }]));
}

/** Haftalik liga jadvali (ismi yashirilganlar — nomsiz). */
export async function leagueTable(chatId: number, level: Parameters<typeof leaderboard>[1], week: string) {
  const rows = await leaderboard(week, level, 50);
  const ps = await profiles(rows.map((r) => r.chatId));
  let rank = 0, prevXp = Infinity;
  return rows.map((r, i) => {
    if (r.xp < prevXp) { rank = i + 1; prevXp = r.xp; }
    const p = ps.get(r.chatId);
    const me = r.chatId === chatId;
    const hide = p?.hidden && !me;
    return {
      rank, xp: r.xp, me,
      name: hide ? null : p?.name ?? null,
      avatar: hide ? null : p?.equipped?.avatar ?? null,
      frame: hide ? null : p?.equipped?.frame ?? null,
    };
  });
}
