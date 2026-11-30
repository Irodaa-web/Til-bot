export const LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;
export type Level = (typeof LEVELS)[number];

export const LEVEL_LABELS: Record<Level, string> = {
  A1: "🌱 A1 — Boshlang'ich",
  A2: "🌿 A2 — Elementar",
  B1: "🌳 B1 — O'rta",
  B2: "🚀 B2 — O'rtadan yuqori",
  C1: "👑 C1 — Yuqori",
};

export function isLevel(x: unknown): x is Level {
  return typeof x === "string" && (LEVELS as readonly string[]).includes(x);
}

/**
 * Matn bo'laklari. `en` bo'sh bo'lsa — oddiy o'zbekcha bo'lak.
 * `rank` — qaysi bosqichda inglizchaga aylanishi (1 = birinchi bo'lib).
 */
export interface Segment {
  text: string;
  en: string;
  rank: number;
  /** Qaysi gapga tegishli (0 dan). Bo'lsa, gap to'liq inglizchaga o'tganda to'g'ri tarjimasi ko'rsatiladi. */
  s?: number;
}

export interface Story {
  id: string;
  level: Level;
  title: string;
  segments: Segment[];
  /** To'liq inglizcha tarjima (ixtiyoriy). */
  full?: string;
  /** Har bir gapning to'g'ri inglizcha tarjimasi (segment.s bo'yicha). */
  sentences?: string[];
}

/** Har bosqichda nechta yangi so'z inglizchaga o'tadi. */
export const STEPS = [3, 5, 8, 12, 20] as const;
export const DEFAULT_STEP = 5;
export function parseStep(x: unknown): number {
  const n = Number(x);
  return (STEPS as readonly number[]).includes(n) ? n : DEFAULT_STEP;
}
