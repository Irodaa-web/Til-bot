export const LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;
export type Level = (typeof LEVELS)[number];

/** Bot tillari: asosiy til (hikoya shu tilda) va o'rganiladigan til. */
export const LANGS = ["uz", "ru", "en"] as const;
export type Lang = (typeof LANGS)[number];
export function isLang(x: unknown): x is Lang {
  return typeof x === "string" && (LANGS as readonly string[]).includes(x);
}

export function isLevel(x: unknown): x is Level {
  return typeof x === "string" && (LEVELS as readonly string[]).includes(x);
}

/**
 * Matn bo'laklari. `text` — asosiy tildagi so'z, `en` — o'rganilayotgan tildagi tarjimasi
 * (nomi tarixiy: endi ruscha yoki o'zbekcha ham bo'lishi mumkin). `en` bo'sh — oddiy bo'lak.
 * `rank` — qaysi bosqichda tarjimaga aylanishi (1 = birinchi bo'lib).
 */
export interface Segment {
  text: string;
  en: string;
  rank: number;
  /** Qaysi gapga tegishli (0 dan). Bo'lsa, gap to'liq inglizchaga o'tganda to'g'ri tarjimasi ko'rsatiladi. */
  s?: number;
  /** O'rganilayotgan tildagi so'zning lug'at shakli (went -> go) — o'zlashtirishni kuzatish uchun. */
  lm?: string;
  /** Asosiy tildagi so'zning lug'at shakli (uyg'ondim -> uyg'onmoq); `lm` bilan bir-birining tarjimasi. */
  sl?: string;
}

export interface Story {
  id: string;
  level: Level;
  /** Asosiy til (hikoya shu tilda). Bo'lmasa — "uz". */
  base?: Lang;
  /** O'rganilayotgan til. Bo'lmasa — "en". */
  target?: Lang;
  title: string;
  segments: Segment[];
  /** O'rganilayotgan tildagi to'liq tarjima (ixtiyoriy). */
  full?: string;
  /** Har bir gapning o'rganilayotgan tildagi to'g'ri tarjimasi (segment.s bo'yicha). */
  sentences?: string[];
}

/** Har bosqichda nechta yangi so'z inglizchaga o'tadi. */
export const STEPS = [3, 5, 8, 12, 20] as const;
export const DEFAULT_STEP = 5;
export function parseStep(x: unknown): number {
  const n = Number(x);
  return (STEPS as readonly number[]).includes(n) ? n : DEFAULT_STEP;
}

/** Yosh guruhi — faqat hikoya qahramonlarini o'zgartiradi (til darajasi o'zgarmaydi). */
export const AGES = ["teen", "young", "adult", "mature"] as const;
export type Age = (typeof AGES)[number];
export const isAge = (x: unknown): x is Age => typeof x === "string" && (AGES as readonly string[]).includes(x);

/** Foydalanuvchi sozlamalari. */
export interface Prefs {
  level: Level;
  step: number;
  base: Lang;
  target: Lang;
  age?: Age;
}
