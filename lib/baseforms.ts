import { agentName, callGemini } from "./agent.js";
import { UZ_EN_BASE } from "./baseforms-uz-en.js";
import { getDb, useMongo } from "./mongo.js";
import type { PracticeItem } from "./practice.js";
import type { Lang } from "./types.js";

/**
 * So'z juftligini lug'at shakliga keltirish: hikoyadagi "turadi — wakes up" → "turmoq — wake up",
 * "bozorga — to the market" → "bozor — market". Tarjimani top va mashina poygasida so'z qo'shimchasiz
 * beriladi — o'quvchi zamon va kelishik qo'shimchalarini taxmin qilishga majbur bo'lmasin.
 * Natija bazada saqlanadi (har juftlik bir marta so'raladi).
 */
export interface Pair { src: string; tr: string }

const LANG_EN: Record<Lang, string> = { uz: "Uzbek", ru: "Russian", en: "English" };
const norm = (s: string) => s.toLowerCase().normalize("NFC").replace(/[ʻ’`‘]/g, "'").replace(/\s+/g, " ").trim();
export const pairKey = (base: Lang, target: Lang, p: Pair) => `${base}|${target}|${norm(p.src)}|${norm(p.tr)}`;

const SCHEMA = {
  type: "object",
  properties: {
    items: { type: "array", items: { type: "object", properties: { src: { type: "string" }, tr: { type: "string" } }, required: ["src", "tr"] } },
  },
  required: ["items"],
};

function system(base: Lang, target: Lang): string {
  const B = LANG_EN[base], T = LANG_EN[target];
  const bVerb = base === "uz" ? "infinitive ending in -moq (turadi -> turmoq, uyg'ondim -> uyg'onmoq, o'qiyapti -> o'qimoq)"
    : base === "ru" ? "infinitive (встаёт -> вставать, пошёл -> пойти)" : "base form without \"to\" (wakes up -> wake up, went -> go)";
  const tVerb = target === "uz" ? "infinitive ending in -moq" : target === "ru" ? "infinitive" : "base form without \"to\" (wakes up -> wake up, went -> go, was reading -> read)";
  return `You turn word pairs from a language-learning story into dictionary (base) form.
Each pair is a ${B} word or short phrase exactly as it appeared in the story ("src") and its ${T} translation in that context ("tr").
Return both words in dictionary form so that they still translate each other exactly:
- verbs: ${B} ${bVerb}; ${T} ${tVerb}. Remove tense, person and negation.
- nouns: singular, no case or possessive endings${base === "uz" ? " (bozorga -> bozor, kitoblarimni -> kitob, uyda -> uy)" : ""}; drop articles (the/a/an) in English.
- adjectives and adverbs: positive form (bigger -> big, eng katta -> katta).
- a phrasal verb or fixed expression stays whole (wake up, look for); do not add words that are not needed.
- use correct spelling${base === "uz" || target === "uz" ? "; Uzbek in Latin script with o' and g'" : ""}; lowercase, except proper names.
Return exactly one item per input pair, in the same order.`;
}

// ---------------- kesh ----------------
const mem = new Map<string, Pair>();
type Doc = { _id: string; src: string; tr: string; at: Date };
async function col() { return (await getDb()).collection<Doc>("baseforms"); }

async function loadCached(keys: string[]): Promise<Map<string, Pair>> {
  const out = new Map<string, Pair>();
  if (!keys.length) return out;
  if (!useMongo()) { for (const k of keys) { const v = mem.get(k); if (v) out.set(k, v); } return out; }
  for (const d of await (await col()).find({ _id: { $in: keys } }).toArray()) out.set(d._id, { src: d.src, tr: d.tr });
  return out;
}
async function saveCached(rows: [string, Pair][]): Promise<void> {
  if (!rows.length) return;
  if (!useMongo()) { for (const [k, v] of rows) mem.set(k, v); return; }
  await (await col()).bulkWrite(rows.map(([k, v]) => ({
    updateOne: { filter: { _id: k }, update: { $setOnInsert: { src: v.src, tr: v.tr, at: new Date() } }, upsert: true },
  })), { ordered: false });
}

/** AI javobini tekshiradi: har juftlikka bittadan, bo'sh emas, juda uzun emas. */
export function parseBase(raw: string, n: number): Pair[] | null {
  try {
    const items = JSON.parse(raw)?.items;
    if (!Array.isArray(items) || items.length !== n) return null;
    const out = items.map((x: any) => ({ src: String(x?.src ?? "").trim(), tr: String(x?.tr ?? "").trim() }));
    return out.every((p) => p.src && p.tr && p.src.length <= 40 && p.tr.length <= 40) ? out : null;
  } catch { return null; }
}

/** Testlar uchun: AI chaqiruvini almashtirish. */
export let askAi = async (base: Lang, target: Lang, pairs: Pair[]): Promise<Pair[] | null> => {
  if (agentName() !== "gemini") return null;
  const prompt = `Pairs:\n${JSON.stringify(pairs.map((p) => ({ src: p.src, tr: p.tr })))}`;
  const raw = await callGemini(system(base, target), prompt, undefined, (r) => parseBase(r, pairs.length) !== null, SCHEMA, 12_000);
  return raw ? parseBase(raw, pairs.length) : null;
};
export const setAskAi = (f: typeof askAi) => { askAi = f; aiDownUntil = 0; };

/** AI javob bermasa (kunlik limit, band) — 10 daqiqa so'ralmaydi: o'yin ochilishi kutib qolmasin. */
let aiDownUntil = 0;
const AI_PAUSE = 10 * 60_000;

/**
 * Juftliklarning lug'at shakli. Keshda yo'qlari bitta AI so'rovi bilan olinadi.
 * AI javob bermasa — o'sha juftliklar uchun natija bo'lmaydi (chaqiruvchi asl shaklni ishlatadi:
 * ikkala tomon ham bir xil zamonda qoladi, javob baribir to'g'ri).
 */
export async function baseForms(base: Lang, target: Lang, pairs: Pair[]): Promise<Map<string, Pair>> {
  const uniq = [...new Map(pairs.map((p) => [pairKey(base, target, p), p])).entries()];
  const found = await loadCached(uniq.map(([k]) => k)).catch(() => new Map<string, Pair>());
  const missing = uniq.filter(([k]) => !found.has(k));
  if (missing.length) {
    const res = Date.now() < aiDownUntil ? null : await askAi(base, target, missing.map(([, p]) => p)).catch(() => null);
    if (!res && Date.now() >= aiDownUntil) aiDownUntil = Date.now() + AI_PAUSE;
    if (res) {
      const rows = missing.map(([k], i) => [k, res[i]] as [string, Pair]);
      rows.forEach(([k, v]) => found.set(k, v));
      await saveCached(rows).catch((e) => console.error("baseforms: save failed", e));
    } else console.log(`baseforms: ${missing.length} ta so'z lug'at shakliga keltirilmadi (AI javob bermadi)`);
  }
  return found;
}

const low = (s: string) => norm(s);
/** Tayyor jadvaldan (oflayn hikoyalar, uz → en). */
function curated(base: Lang, target: Lang, it: Pair): Pair | undefined {
  return base === "uz" && target === "en" ? UZ_EN_BASE.get(`${norm(it.src)}|${norm(it.tr)}`) : undefined;
}

/**
 * Tarjimani top va poyga uchun so'zlarni lug'at shakliga keltiradi. Manba tartibi:
 * hikoya yaratilganda AI bergan shakl → tayyor jadval → kesh → AI (kerak bo'lsa, javob bermasa 10 daqiqa so'ralmaydi).
 * Lug'at shakli topilmagan so'zlar o'yinga olinmaydi; faqat topilganlari o'yin uchun yetmasa,
 * qolganlari asl shaklida qo'shiladi (ikkala tomon bir xil zamonda bo'lgani uchun javob baribir to'g'ri).
 * @param pickForAi AI'ga yuboriladigan nomzodlar (so'rov kichik bo'lsin).
 */
export async function toBaseForm(base: Lang, target: Lang, items: PracticeItem[], opts: {
  min: number; want: number; pickForAi: (rest: PracticeItem[]) => PracticeItem[];
}): Promise<PracticeItem[]> {
  const found = new Map<PracticeItem, Pair>();
  for (const it of items) {
    const b = it.base ?? curated(base, target, it);
    if (b?.src?.trim() && b.tr?.trim()) found.set(it, { src: b.src.trim(), tr: b.tr.trim() });
  }
  const distinct = () => new Set([...found.values()].map((p) => low(p.tr))).size;
  let rest = items.filter((x) => !found.has(x));
  if (rest.length) {
    const cached = await loadCached(rest.map((x) => pairKey(base, target, x))).catch(() => new Map<string, Pair>());
    for (const it of rest) { const b = cached.get(pairKey(base, target, it)); if (b) found.set(it, b); }
    rest = rest.filter((x) => !found.has(x));
  }
  if (rest.length && distinct() < opts.want) {
    const ask = opts.pickForAi(rest);
    const bf = await baseForms(base, target, ask).catch(() => new Map<string, Pair>());
    for (const it of ask) { const b = bf.get(pairKey(base, target, it)); if (b) found.set(it, b); }
  }
  const apply = (it: PracticeItem): PracticeItem => {
    const b = found.get(it);
    return b ? { ...it, key: low(b.tr), src: b.src, tr: b.tr, lemma: low(b.tr).replace(/^(the|a|an|to) /, ""), sentence: undefined } : it;
  };
  if (distinct() >= opts.min) return items.filter((x) => found.has(x)).map(apply);
  console.log(`baseforms: lug'at shakli ${distinct()} ta so'zda topildi — o'yin uchun asl shakldagi so'zlar ham qo'shildi`);
  return items.map(apply);
}
