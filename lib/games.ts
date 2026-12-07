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
  lemma?: string;
  /** cloze: gapning bo'sh joygacha va keyingi qismi. */
  before?: string;
  after?: string;
  /** match: 5 ta variant (o'rganilayotgan tilda) va to'g'risining o'rni — faqat serverda. */
  options?: string[];
  answer?: number;
}

export interface GameState {
  game: Game;
  items: GameItem[];
  /** Har bir so'z bo'yicha birinchi urinish natijasi: true/false; yo'q — hali javob berilmagan. */
  first: (boolean | null)[];
  /** match: to'g'ri topilgan savollar (keyingisiga shundan keyin o'tiladi). */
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

const savedFirst = (a: PracticeItem, b: PracticeItem) => (b.saved ? 1 : 0) - (a.saved ? 1 : 0);

/**
 * Tarjimani top va poyga so'zlarni lug'at shaklida beradi (turadi → turmoq / wake up).
 * Shu o'yinlar uchun lug'at shakliga keltiriladigan nomzodlar — AI so'rovi kichik bo'lsin.
 */
export const usesBaseForm = (game: Game) => game !== "cloze";
export function baseCandidates(game: Game, items: PracticeItem[]): PracticeItem[] {
  if (game === "match") return shuffle(items).sort(savedFirst).slice(0, 30);
  if (game === "car") return [...items].sort((a, b) => b.hard - a.hard).slice(0, 16);
  return items;
}

/** O'yin uchun so'zlarni tanlaydi. Kam bo'lsa — null. */
export function buildGame(game: Game, items: PracticeItem[]): GameState | null {
  let picked: GameItem[];
  if (game === "match") {
    // chapda 1 ta so'z, o'ngda 5 ta variant; saqlangan so'zlar ustun, 10 ta savol
    const low = (s: string) => s.toLowerCase().trim();
    const pool = [...new Map(items.map((x) => [low(x.tr), x])).values()];
    if (pool.length < 5) return null;
    picked = shuffle(pool).sort(savedFirst).slice(0, 10).map((x) => {
      const wrong = shuffle(pool.filter((y) => low(y.tr) !== low(x.tr) && low(y.src) !== low(x.src))).slice(0, 4).map((y) => y.tr);
      const options = shuffle([x.tr, ...wrong]);
      return { tr: x.tr, src: x.src, wordId: x.wordId, lemma: x.lemma, options, answer: options.indexOf(x.tr) };
    }).filter((x) => x.options.length === 5);
    if (picked.length < 4) return null;
  } else if (game === "cloze") {
    picked = shuffle(items.filter((x) => x.sentence)).flatMap((x) => {
      const c = splitCloze(x.sentence!, x.tr);
      return c ? [{ tr: c.answer, src: x.src, wordId: x.wordId, lemma: x.lemma, before: c.before, after: c.after }] : [];
    }).slice(0, 8);
    if (picked.length < 2) return null;
  } else {
    // poyga: eng qiyin 10 ta so'z
    // lug'at shaklida ikki so'z bir xil bo'lib qolishi mumkin (went, goes → go) — takrorlanmasin
    const low = (s: string) => s.toLowerCase().trim();
    const pool = [...new Map([...items].sort((a, b) => b.hard - a.hard).map((x) => [low(x.tr), x])).values()];
    picked = shuffle(pool.slice(0, 10)).map((x) => ({ tr: x.tr, src: x.src, wordId: x.wordId, lemma: x.lemma }));
    if (picked.length < 4) return null;
  }
  return { game, items: picked, first: picked.map(() => null), solved: picked.map(() => false), mistakes: 0, done: false };
}

/** Ilovaga ko'rsatiladigan qism — to'g'ri javobsiz. */
export function gameView(st: GameState) {
  if (st.game === "match") return { qs: st.items.map((x, i) => ({ id: i, src: x.src, options: x.options })) };
  if (st.game === "cloze") return { qs: st.items.map((x, i) => ({ id: i, before: x.before, after: x.after, src: x.src })) };
  return { qs: st.items.map((x, i) => ({ id: i, src: x.src })) };
}

/** match: tanlangan variant to'g'rimi. Xato bo'lsa to'g'risi aytilmaydi — o'quvchi o'zi topadi. */
export function checkChoice(st: GameState, id: number, choice: number): { ok: boolean } | null {
  const it = st.items[id];
  if (!it || st.solved[id] || !Number.isInteger(choice) || choice < 0 || choice >= (it.options?.length ?? 0)) return null;
  // oldingi savol yechilmaguncha keyingisiga o'tib bo'lmaydi
  if (id > 0 && !st.solved[id - 1]) return null;
  const ok = choice === it.answer;
  if (st.first[id] === null) st.first[id] = ok;
  if (ok) st.solved[id] = true; else st.mistakes++;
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
