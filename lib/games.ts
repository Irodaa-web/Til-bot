import { randomBytes } from "node:crypto";
import { checkAnswer, type PracticeItem } from "./practice.js";

/**
 * Mashq o'yinlari — serverda tekshiriladi. Ilova faqat savolni ko'radi (to'g'ri javob yo'q),
 * har bir javobni serverga yuboradi; ball va takrorlash jadvali faqat server hisobidan yoziladi.
 */
export const GAMES = ["match", "cloze", "car"] as const;
export type Game = (typeof GAMES)[number];
export const isGame = (x: unknown): x is Game => (GAMES as readonly unknown[]).includes(x);

export interface GameItem {
  tr: string;
  src: string;
  wordId?: string;
  /** cloze: gapning bo'sh joygacha va keyingi qismi. */
  before?: string;
  after?: string;
  /** match: o'ng ustundagi plitkaning yashirin id si (tartib raqamini bildirmaydi). */
  rid?: string;
}

export interface GameState {
  game: Game;
  items: GameItem[];
  /** Har bir so'z bo'yicha birinchi urinish natijasi: true/false; yo'q — hali javob berilmagan. */
  first: (boolean | null)[];
  /** match: topilgan juftliklar. */
  solved: boolean[];
  mistakes: number;
  done: boolean;
  result?: { score: number; total: number; mistakes: number };
}

const shuffle = <T>(a: T[]): T[] => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Gapdagi so'zni bo'sh joyga aylantiradi (katta-kichik harfi bilan aynan gapdagidek javob). */
export function splitCloze(sentence: string, word: string): { before: string; answer: string; after: string } | null {
  const m = new RegExp(`(^|[^\\p{L}'])(${escRe(word)})(?=$|[^\\p{L}'])`, "iu").exec(sentence);
  if (!m) return null;
  const start = m.index + m[1].length;
  return { before: sentence.slice(0, start), answer: m[2], after: sentence.slice(start + m[2].length) };
}

/** O'yin uchun so'zlarni tanlaydi. Kam bo'lsa — null. */
export function buildGame(game: Game, items: PracticeItem[]): GameState | null {
  let picked: GameItem[];
  if (game === "match") {
    // saqlangan so'zlar ustun, ko'pi bilan 15 ta
    picked = shuffle(items).sort((a, b) => (b.saved ? 1 : 0) - (a.saved ? 1 : 0)).slice(0, 15)
      .map((x) => ({ tr: x.tr, src: x.src, wordId: x.wordId, rid: "r" + randomBytes(6).toString("hex") }));
    if (picked.length < 4) return null;
  } else if (game === "cloze") {
    picked = shuffle(items.filter((x) => x.sentence)).flatMap((x) => {
      const c = splitCloze(x.sentence!, x.tr);
      return c ? [{ tr: c.answer, src: x.src, wordId: x.wordId, before: c.before, after: c.after }] : [];
    }).slice(0, 8);
    if (picked.length < 2) return null;
  } else {
    // poyga: eng qiyin 10 ta so'z
    picked = shuffle([...items].sort((a, b) => b.hard - a.hard).slice(0, 10)).map((x) => ({ tr: x.tr, src: x.src, wordId: x.wordId }));
    if (picked.length < 4) return null;
  }
  return { game, items: picked, first: picked.map(() => null), solved: picked.map(() => false), mistakes: 0, done: false };
}

/** Ilovaga ko'rsatiladigan qism — to'g'ri javobsiz. */
export function gameView(st: GameState) {
  if (st.game === "match") {
    const n = Math.min(5, st.items.length);
    return {
      left: st.items.map((x, i) => ({ id: i, text: x.tr })),
      // o'ng ustun: dastlabki 5 tasi aralashtirilgan, qolganlari kelish tartibida; id — yashirin
      right: [...shuffle(st.items.slice(0, n)), ...st.items.slice(n)].map((x) => ({ id: x.rid!, text: x.src })),
      rows: n,
    };
  }
  if (st.game === "cloze") return { qs: st.items.map((x, i) => ({ id: i, before: x.before, after: x.after, src: x.src })) };
  return { qs: st.items.map((x, i) => ({ id: i, src: x.src })) };
}

/** match: juftlik to'g'rimi. */
export function checkPair(st: GameState, left: number, rid: string): { ok: boolean } | null {
  const li = st.items[left];
  const ri = st.items.findIndex((x) => x.rid === rid);
  if (!li || ri < 0 || st.solved[left] || st.solved[ri]) return null;
  const ok = ri === left;
  if (ok) {
    st.solved[left] = true;
    if (st.first[left] === null) st.first[left] = true;
  } else {
    st.mistakes++;
    // ikkala so'z ham "birinchi urinishda topilmadi" deb belgilanadi
    if (st.first[left] === null) st.first[left] = false;
    if (st.first[ri] === null) st.first[ri] = false;
  }
  return { ok };
}

/** cloze / poyga: yozilgan javobni tekshiradi. Har savolga faqat bitta javob hisoblanadi. */
export function checkTyped(st: GameState, id: number, answer: string): { result: "ok" | "close" | "wrong"; answer: string } | null {
  const it = st.items[id];
  if (!it || typeof answer !== "string") return null;
  const result = checkAnswer(answer.slice(0, 100), it.tr);
  if (st.first[id] === null) {
    st.first[id] = result === "ok";
    if (result !== "ok") st.mistakes++;
  }
  return { result, answer: it.tr };
}

/** O'yin natijasi: birinchi urinishda to'g'ri topilgan so'zlar soni. */
export function finishGame(st: GameState): { score: number; total: number; mistakes: number } {
  const answered = st.first.filter((x) => x !== null).length;
  const score = st.first.filter((x) => x === true).length;
  return { score, total: st.game === "match" ? st.items.length : Math.max(answered, 1), mistakes: st.mistakes };
}
