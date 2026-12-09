import type { Lang, Story } from "./types.js";
import { cleanTr, type Word } from "./words.js";

/**
 * Mashqlar uchun so'zlar: o'qilgan hikoyalardan va saqlangan (⭐) so'zlardan.
 * Har bir so'zda: o'rganilayotgan tildagi so'z (tr), asosiy tildagi so'z (src),
 * qiyinligi (0..1, hikoyadagi tartibga qarab) va iloji bo'lsa — shu so'z turgan gap (cloze uchun).
 */
export interface PracticeItem {
  key: string;
  tr: string;
  src: string;
  /** 0 — oson, 1 — eng qiyin. */
  hard: number;
  /** O'rganilayotgan tildagi gap (so'z shu gapda aynan bor bo'lsa). */
  sentence?: string;
  /** Shu gapning asosiy tildagi asli (gapni to'ldirishda "Tarjima" uchun). */
  sentenceSrc?: string;
  /** Saqlangan so'z bo'lsa — uning id si (natija takrorlash jadvaliga yoziladi). */
  wordId?: string;
  saved?: boolean;
  /** Lug'at shakli (so'zni o'zlashtirish hisobi uchun). */
  lemma?: string;
  /** O'zlashtirishga yaqin (o'rganilmoqda, bugun hali to'g'ri topilmagan) — mashqda birinchi chiqadi. */
  due?: boolean;
  /** Juftlikning lug'at shakli (uyg'ondim — woke up → uyg'onmoq — wake up), hikoya yaratilganda AI bergan bo'lsa. */
  base?: { src: string; tr: string };
}

const norm = (s: string) => s.toLowerCase().normalize("NFC").replace(/[ʻ’`‘]/g, "'").trim();

/** Gapda so'z alohida so'z bo'lib turibdimi (katta-kichik harf farqsiz). */
export function containsWord(sentence: string, word: string): boolean {
  const esc = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}'])${esc}(?=$|[^\\p{L}'])`, "iu").test(sentence);
}

/**
 * Mashqqa yaramaydigan yordamchi so'zlar (artikl, bog'lovchi, olmosh, yordamchi fe'l).
 * Ular so'zma-so'z tarjimada ma'nosini yo'qotadi ("turardi = was") va o'rganishga foyda bermaydi.
 */
export const STOP = new Set([
  // en
  "a", "an", "the", "to", "of", "in", "on", "at", "by", "for", "with", "and", "but", "or", "so", "that", "this", "it", "its",
  "i", "me", "my", "you", "your", "he", "him", "his", "she", "her", "we", "us", "our", "they", "them", "their",
  "is", "am", "are", "was", "were", "be", "been", "being", "do", "does", "did", "have", "has", "had", "will", "would",
  "can", "could", "made", "got", "became", "went", "came", "make", "get", "very", "just", "also", "not",
  // ru
  "и", "а", "но", "в", "во", "на", "с", "со", "к", "по", "за", "из", "у", "о", "об", "от", "до", "что", "это", "как",
  "я", "ты", "он", "она", "оно", "мы", "вы", "они", "меня", "мне", "его", "её", "ее", "нас", "их", "был", "была", "было", "были", "быть", "есть", "очень", "не",
  // uz
  "va", "bilan", "uchun", "ham", "edi", "ekan", "bo'ldi", "bo'lib", "u", "men", "sen", "biz", "siz", "ular", "uni", "unga", "menga", "bu", "shu", "juda", "emas",
]);

/** Tarjimadan lug'at shakli: kichik harf, artikl/"to"siz. */
export const lemmaOf = (tr: string) => norm(tr).replace(/^(the|a|an|to) /, "").slice(0, 40);

function usable(tr: string, src: string): boolean {
  const t = norm(tr).replace(/^(the|a|an|to) /, "");
  return t.length >= 2 && /\p{L}/u.test(t) && t !== norm(src) && !STOP.has(t) && !STOP.has(norm(src));
}

/** 💬 Eshit va yoz: hikoyaning gaplari (o'rganilayotgan tilda) va ularning asosiy tildagi tarjimasi. */
export function sentencesFromStory(story: Story): { tr: string; src: string }[] {
  return (story.sentences ?? []).flatMap((tr, i) => {
    const src = story.segments.filter((x) => x.s === i).map((x) => x.text).join("").trim();
    return tr && src ? [{ tr, src }] : [];
  });
}

export function itemsFromStory(story: Story): PracticeItem[] {
  const base: Lang = story.base ?? "uz";
  const ranked = story.segments.filter((s) => s.rank > 0);
  const total = ranked.length || 1;
  const out: PracticeItem[] = [];
  for (const seg of ranked) {
    const tr = cleanTr(seg.en, base);
    if (!usable(tr, seg.text)) continue;
    const sent = seg.s !== undefined ? story.sentences?.[seg.s] : undefined;
    const srcSent = seg.s !== undefined ? story.segments.filter((x) => x.s === seg.s).map((x) => x.text).join("").trim() : "";
    const bf = seg.sl && seg.lm ? { src: seg.sl, tr: seg.lm } : undefined;
    out.push({
      key: norm(tr), tr, src: seg.text, hard: seg.rank / total, lemma: seg.lm ? norm(seg.lm) : lemmaOf(tr),
      sentence: sent && containsWord(sent, tr) ? sent : undefined, ...(bf ? { base: bf } : {}),
      ...(sent && srcSent ? { sentenceSrc: srcSent } : {}),
    });
  }
  return out;
}

/**
 * Saqlangan so'zlardan mashq. `all` — ⭐ takrorlash: o'quvchi o'zi saqlagan har bir so'z (qisqa yoki "va", "I" kabi
 * yordamchi so'z bo'lsa ham) takrorlanadi, aks holda u vaqti kelgan bo'lib qolaveradi va raqam hech qachon tushmaydi.
 */
export function itemsFromWords(words: Word[], all = false): PracticeItem[] {
  return words
    .filter((w) => (all ? /\p{L}/u.test(w.tr) && /\p{L}/u.test(w.src) : usable(w.tr, w.src)))
    .map((w) => ({
      key: norm(w.tr), tr: w.tr, src: w.src, hard: 0.7, wordId: w.id, saved: true, lemma: lemmaOf(w.tr),
      sentence: w.exampleTr && containsWord(w.exampleTr, w.tr) ? w.exampleTr : undefined,
      ...(w.example ? { sentenceSrc: w.example } : {}),
    }));
}

/** Takrorlarni olib tashlaydi (saqlangan so'z ustun), ko'pi bilan `limit` ta. */
export function mergeItems(lists: PracticeItem[][], limit = 80): PracticeItem[] {
  const map = new Map<string, PracticeItem>();
  const srcSeen = new Map<string, string>(); // bir xil asosiy so'z ikki xil tarjima bilan chiqmasin
  for (const list of lists) {
    for (const it of list) {
      const s = norm(it.src);
      const owner = srcSeen.get(s);
      if (owner && owner !== it.key) continue;
      srcSeen.set(s, it.key);
      const old = map.get(it.key);
      if (!old) map.set(it.key, it);
      else if (it.saved && !old.saved) map.set(it.key, { ...it, sentence: it.sentence ?? old.sentence, sentenceSrc: it.sentence ? it.sentenceSrc : old.sentenceSrc, lemma: old.lemma ?? it.lemma, base: it.base ?? (norm(it.src) === norm(old.src) ? old.base : undefined) });
      else {
        if (!old.sentence && it.sentence) { old.sentence = it.sentence; old.sentenceSrc = it.sentenceSrc; }
        // saqlangan so'zning lug'at shakli — shu so'z turgan hikoyadan
        if (!old.base && it.base && norm(old.src) === norm(it.src)) old.base = it.base;
      }
    }
  }
  return [...map.values()].slice(0, limit);
}

// ---------------- javobni tekshirish (ilova bilan bir xil qoida) ----------------

/** Javobni solishtirish uchun: kichik harf, tinish belgisiz, artikllarsiz. */
export function normalizeAnswer(s: string): string {
  return norm(s)
    .replace(/[.,!?;:«»"()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(the|a|an|to) /, ""); // "to wake up" = "wake up"
}

export function levenshtein(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** "ok" — to'g'ri, "close" — bitta harf xato (5+ harfli so'zda), "wrong" — xato. */
export function checkAnswer(input: string, expected: string): "ok" | "close" | "wrong" {
  const a = normalizeAnswer(input);
  const b = normalizeAnswer(expected);
  if (!a) return "wrong";
  if (a === b) return "ok";
  return b.length >= 5 && levenshtein(a, b) === 1 ? "close" : "wrong";
}
