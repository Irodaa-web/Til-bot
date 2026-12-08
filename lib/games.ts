import { checkAnswer, type PracticeItem } from "./practice.js";

/**
 * Mashq o'yinlari — serverda tekshiriladi. Ilova faqat savolni ko'radi (to'g'ri javob yo'q),
 * har bir javobni serverga yuboradi; ball va takrorlash jadvali faqat server hisobidan yoziladi.
 */
export const GAMES = ["match", "listen", "cloze", "car", "review"] as const;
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
  /** match: 5 ta variant (o'rganilayotgan tilda), listen: 4 ta variant (asosiy tilda); to'g'risining o'rni — faqat serverda. */
  options?: string[];
  answer?: number;
  /** cloze: gapning asosiy tildagi tarjimasi (javobdan keyin "Tarjima" tugmasida ko'rsatiladi). */
  trans?: string;
  /** Juftlikning lug'at shakli (qiyin so'zlar ro'yxatiga shu shaklda yoziladi). */
  base?: { src: string; tr: string };
}

export interface GameState {
  game: Game;
  items: GameItem[];
  /** Har bir so'z bo'yicha birinchi urinish natijasi: true/false; yo'q — hali javob berilmagan. */
  first: (boolean | null)[];
  /** To'g'ri topilgan savollar (xato topilganlari oxirida qayta so'raladi). */
  solved: boolean[];
  mistakes: number;
  /** review: "saved" — ⭐ saqlangan so'zlar takrorlashi (aks holda — qiyin so'zlar). */
  mode?: "saved";
  /** Har savolda nechta xato urinish (poyga va takrorlashda yordam harflari shunga qarab ochiladi). */
  tries?: number[];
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

/** Ustunlik: o'zlashtirishga yaqin so'zlar (kecha to'g'ri topilgan), keyin saqlangan (⭐) so'zlar. */
const prio = (x: PracticeItem) => (x.due ? 2 : 0) + (x.saved ? 1 : 0);
const savedFirst = (a: PracticeItem, b: PracticeItem) => prio(b) - prio(a);

/**
 * Tarjimani top va poyga so'zlarni lug'at shaklida beradi (turadi → turmoq / wake up).
 * `min` — o'yin tuzish uchun kamida shuncha turli so'z, `want` — undan ko'pi kerak emas (AI so'ralmaydi).
 * `pickForAi` — lug'at shakli noma'lum so'zlardan AI'ga yuboriladiganlari (so'rov kichik bo'lsin).
 */
export const usesBaseForm = (game: Game) => game !== "cloze" && game !== "review";
export function baseOptions(game: Game) {
  return game === "match" || game === "listen"
    ? { min: 5, want: 12, pickForAi: (rest: PracticeItem[]) => shuffle(rest).sort(savedFirst).slice(0, 30) }
    : { min: 4, want: 12, pickForAi: (rest: PracticeItem[]) => [...rest].sort((a, b) => b.hard - a.hard).slice(0, 16) };
}

/** Bir xil tarjima yoki bir xil so'z ikki marta chiqmasin (went, goes → go; turmoq → stand / get up). */
function uniquePairs(items: PracticeItem[]): PracticeItem[] {
  const low = (s: string) => s.toLowerCase().trim();
  const tr = new Set<string>(), src = new Set<string>();
  return items.filter((x) => {
    if (tr.has(low(x.tr)) || src.has(low(x.src))) return false;
    tr.add(low(x.tr)); src.add(low(x.src));
    return true;
  });
}

/** O'yin uchun so'zlarni tanlaydi. Kam bo'lsa — null. */
export function buildGame(game: Game, items: PracticeItem[]): GameState | null {
  let picked: GameItem[];
  if (game === "match") {
    // chapda 1 ta so'z, o'ngda 5 ta variant; saqlangan so'zlar ustun, 10 ta savol
    const low = (s: string) => s.toLowerCase().trim();
    const pool = uniquePairs(shuffle(items).sort(savedFirst));
    if (pool.length < 5) return null;
    picked = shuffle(pool).sort(savedFirst).slice(0, 10).map((x) => {
      const wrong = shuffle(pool.filter((y) => low(y.tr) !== low(x.tr) && low(y.src) !== low(x.src))).slice(0, 4).map((y) => y.tr);
      const options = shuffle([x.tr, ...wrong]);
      return { tr: x.tr, src: x.src, wordId: x.wordId, lemma: x.lemma, options, answer: options.indexOf(x.tr) };
    }).filter((x) => x.options.length === 5);
    if (picked.length < 4) return null;
  } else if (game === "listen") {
    // so'z ovoz bilan aytiladi — 4 ta variantdan ma'nosini (asosiy tilda) topish; 8 ta savol
    const low = (s: string) => s.toLowerCase().trim();
    const pool = uniquePairs(shuffle(items).sort(savedFirst));
    if (pool.length < 4) return null;
    picked = shuffle(pool).sort(savedFirst).slice(0, 8).map((x) => {
      const wrong = shuffle(pool.filter((y) => low(y.tr) !== low(x.tr) && low(y.src) !== low(x.src))).slice(0, 3).map((y) => y.src);
      const options = shuffle([x.src, ...wrong]);
      return { tr: x.tr, src: x.src, wordId: x.wordId, lemma: x.lemma, options, answer: options.indexOf(x.src) };
    }).filter((x) => x.options.length === 4);
    if (picked.length < 4) return null;
  } else if (game === "cloze") {
    // javob ko'pi bilan 2 so'z ("in the daytime" kabi uzun iboralarni yozish boshlovchiga og'ir)
    picked = shuffle(items.filter((x) => x.sentence && x.tr.trim().split(/\s+/).length <= 2)).sort(savedFirst).flatMap((x) => {
      const c = splitCloze(x.sentence!, x.tr);
      return c ? [{ tr: c.answer, src: x.src, wordId: x.wordId, lemma: x.lemma, before: c.before, after: c.after,
        ...(x.sentenceSrc ? { trans: x.sentenceSrc } : {}), ...(x.base ? { base: x.base } : {}) }] : [];
    }).slice(0, 8);
    if (picked.length < 2) return null;
  } else if (game === "review") {
    // qiyin so'zlar takrorlashi: ro'yxat serverda tanlangan (eng ko'p xato qilinganlari birinchi)
    picked = shuffle(uniquePairs(items)).map((x) => ({ tr: x.tr, src: x.src, wordId: x.wordId, lemma: x.lemma }));
    if (picked.length < 1) return null;
  } else {
    // poyga: eng qiyin 10 ta so'z
    // lug'at shaklida ikki so'z bir xil bo'lib qolishi mumkin (went, goes → go) — takrorlanmasin
    const pool = uniquePairs([...items].sort((a, b) => prio(b) - prio(a) || b.hard - a.hard));
    picked = shuffle(pool.slice(0, 10)).map((x) => ({ tr: x.tr, src: x.src, wordId: x.wordId, lemma: x.lemma }));
    if (picked.length < 4) return null;
  }
  return { game, items: picked, first: picked.map(() => null), solved: picked.map(() => false), mistakes: 0, tries: picked.map(() => 0), done: false };
}

/** Tayyor so'zlar bilan poyga (duel: raqib bilan aynan bir xil so'zlar, bir xil tartibda). */
export function fixedCar(items: GameItem[]): GameState {
  const picked = items.map((x) => ({ tr: x.tr, src: x.src, lemma: x.lemma, ...(x.base ? { base: x.base } : {}) }));
  return { game: "car", items: picked, first: picked.map(() => null), solved: picked.map(() => false), mistakes: 0, tries: picked.map(() => 0), done: false };
}

/** To'ldirish uchun yordam: birinchi harf va qolgan harflar soni ("drink" → "d____", "my bag" → "m_ b__"). */
export const letterHint = (word: string) => revealHint(word, 1);

/** Har so'zning birinchi `n` harfi ochiq, qolgani "_" (so'z butunlay ochilib qolmaydi): "bread", 2 → "br___". */
export function revealHint(word: string, n: number): string {
  return word.replace(/\p{L}[\p{L}']*/gu, (w) => {
    const letters = [...w].filter((c) => /\p{L}/u.test(c)).length;
    let open = Math.max(1, Math.min(n, letters - 1));
    return [...w].map((c) => (/\p{L}/u.test(c) ? (open-- > 0 ? c : "_") : c)).join("");
  });
}

/** Yozma o'yinlar: xato yozilsa to'g'ri javob ko'rsatilmaydi (oxirida yordam harflari bilan yana so'raladi). */
export const hidesAnswer = (game: Game) => game === "car" || game === "review" || game === "cloze";
/** Shuncha xatodan keyin to'g'ri javob ko'rsatiladi (o'quvchi so'zni umuman bilmasa — tiqilib qolmasin). */
export const REVEAL_AFTER = 3;

/** Ilovaga ko'rsatiladigan qism — to'g'ri javobsiz. */
export function gameView(st: GameState) {
  if (st.game === "match") return { qs: st.items.map((x, i) => ({ id: i, src: x.src, options: x.options })) };
  // tinglash: aytiladigan so'z ilovaga kerak (ovoz uchun); to'g'ri variant raqami esa yo'q
  if (st.game === "listen") return { qs: st.items.map((x, i) => ({ id: i, say: x.tr, options: x.options })) };
  if (st.game === "cloze") return { qs: st.items.map((x, i) => ({ id: i, before: x.before, after: x.after, src: x.src, hint: letterHint(x.tr), ...(x.trans ? { trans: x.trans } : {}) })) };
  if (st.game === "review") return { qs: st.items.map((x, i) => ({ id: i, src: x.src, hint: letterHint(x.tr) })) };
  return { qs: st.items.map((x, i) => ({ id: i, src: x.src })) };
}

/**
 * match / listen: tanlangan variant to'g'rimi. Har savolga bir urinish: xato bo'lsa ham o'quvchi keyingisiga o'tadi,
 * xato topilgan so'z oxirida (variantlar aralashtirilib) qayta so'raladi — hammasi to'g'ri topilgach o'yin tugaydi.
 * Xato bo'lsa to'g'ri variant yuborilmaydi (answer: -1) — aks holda o'quvchi javobni yodlab, takrorda shunchaki bosib qo'yardi.
 * Faqat bir so'zda 3 marta xato qilinsa — to'g'ri variant ko'rsatiladi (so'zni umuman bilmasa, o'rganib olsin).
 */
export function checkChoice(st: GameState, id: number, choice: number): { ok: boolean; answer: number; left: number } | null {
  const it = st.items[id];
  if (!it || st.solved[id] || !Number.isInteger(choice) || choice < 0 || choice >= (it.options?.length ?? 0)) return null;
  const ok = choice === it.answer;
  if (st.first[id] === null) st.first[id] = ok;
  const left = () => st.solved.filter((x) => !x).length;
  if (ok) { st.solved[id] = true; return { ok, answer: it.answer!, left: left() }; }
  st.mistakes++;
  st.tries ??= st.items.map(() => 0);
  const n = ++st.tries[id];
  return { ok, answer: n >= REVEAL_AFTER ? it.answer! : -1, left: left() };
}

/**
 * cloze / poyga / qiyin so'zlar: yozilgan javobni tekshiradi. Ball faqat birinchi urinish bo'yicha.
 * Xato yozilgan so'z oxirida qayta so'raladi; to'g'ri (yoki bitta harf xato bilan) yozilgach — yechilgan.
 * Poyga va qiyin so'zlarda xato bo'lsa to'g'ri javob yuborilmaydi — o'rniga keyingi safar uchun yordam harflari
 * (har xatoda bittadan ko'proq harf ochiladi); 3 marta xato bo'lsa — to'g'ri javob ko'rsatiladi.
 */
export function checkTyped(st: GameState, id: number, answer: string): { result: "ok" | "close" | "wrong"; answer: string; hint?: string; left: number } | null {
  const it = st.items[id];
  if (!it || typeof answer !== "string" || st.solved[id]) return null;
  const result = checkAnswer(answer.slice(0, 100), it.tr);
  if (st.first[id] === null) st.first[id] = result === "ok";
  if (result !== "ok") st.mistakes++;
  if (result !== "wrong") st.solved[id] = true;
  const left = st.solved.filter((x) => !x).length;
  if (result === "wrong" && hidesAnswer(st.game)) {
    st.tries ??= st.items.map(() => 0);
    const n = ++st.tries[id];
    // to'ldirish va takrorlashda boshidan 1 harf ochiq — har xatoda yana bittadan; poygada boshida yordam yo'q
    return n >= REVEAL_AFTER ? { result, answer: it.tr, left } : { result, answer: "", hint: revealHint(it.tr, st.game === "car" ? n : n + 1), left };
  }
  return { result, answer: it.tr, left };
}

/** O'yin natijasi: birinchi urinishda to'g'ri topilgan so'zlar soni. */
export function finishGame(st: GameState): { score: number; total: number; mistakes: number } {
  const answered = st.first.filter((x) => x !== null).length;
  const score = st.first.filter((x) => x === true).length;
  return { score, total: st.game === "match" || st.game === "listen" ? st.items.length : Math.max(answered, 1), mistakes: st.mistakes };
}
