import Anthropic from "@anthropic-ai/sdk";
import type { Level, Segment } from "./types.js";
import { normalizeSegments, rankedCount } from "./render.js";

/**
 * "Hikoyachi agent": har safar tasodifiy kundalik vaziyat, qahramon va
 * kichik burilish tanlaydi, so'ng Claude'dan o'zbekcha matn + inglizcha
 * almashtiriladigan bo'laklarni oladi.
 */

const SCENES = [
  "ertalab uyg'onib, nonushta qilish", "maktabga yoki ishga yo'l", "bozorga borish", "do'konda xarid",
  "avtobusda ketish", "taksi chaqirish", "do'st bilan choyxonada o'tirish", "tug'ilgan kun",
  "oshxonada ovqat pishirish", "osh tayyorlash", "dam olish kuni parkda sayr", "yomg'irli kun",
  "qorli qish kuni", "issiq yoz kuni", "kasal bo'lib shifokorga borish", "dorixonaga borish",
  "sartaroshxonaga borish", "kutubxonada kitob o'qish", "imtihonga tayyorlanish", "uy vazifasini qilish",
  "telefon buzilib qolishi", "internet o'chib qolishi", "mehmon kelishi", "bayram tayyorgarligi",
  "to'yga borish", "qishloqqa buvinikiga borish", "futbol o'ynash", "sport zalga borish",
  "mushuk yoki it bilan o'ynash", "uyni tozalash", "kir yuvish", "kino ko'rish",
  "restoranda ovqatlanish", "poyezdda sayohat", "samolyotda uchish", "yangi do'st orttirish",
  "ish suhbati", "birinchi ish kuni", "ukasiga yordam berish", "onasi bilan suhbat",
  "kechki sayr", "uxlashdan oldin", "velosiped haydash", "bog'da ishlash",
];
const HEROES = ["men (birinchi shaxsda)", "men (birinchi shaxsda)", "do'stim Aziz", "opam Madina", "ukam Sardor", "qo'shnimiz Karim aka", "buvim"];
const TWISTS = [
  "oxirida kichik kutilmagan voqea bo'lsin",
  "biroz kulgili holat bo'lsin",
  "oddiy, xotirjam kun bo'lsin",
  "kichik muammo chiqib, hal bo'lsin",
  "oxiri iliq va yoqimli tugasin",
];

const LEVEL_GUIDE: Record<Level, string> = {
  A1: "8-10 swappable items. Only very common single words: concrete nouns (sun, tea, bread, school), colors, numbers, very basic adjectives (big, happy).",
  A2: "10-12 swappable items. Common nouns, simple verbs (went, ate, saw), adjectives, time words (today, in the morning).",
  B1: "12-15 swappable items. Nouns, verbs, adverbs and short phrases (on the way, at home, decided to).",
  B2: "14-18 swappable items. Include phrasal verbs and collocations (ran out of, picked up, made a decision), plus everyday vocabulary.",
  C1: "16-20 swappable items. Richer vocabulary, idiomatic chunks and longer phrases; by the last item most of the text should be English.",
};

const SYSTEM = `You write short, easy, everyday stories in Uzbek (Latin script) for a "diglot weave" language-learning bot.
The reader reads Uzbek and, inside the Uzbek text, meets English words. From context they understand the English without translating.

Rules:
- 4-6 short, simple Uzbek sentences about ordinary daily life. Natural, warm, a little interesting. Use the apostrophe ' for o' and g'.
- Return the story as an ordered list of segments. Concatenating every segment's "text" in order must give the full Uzbek story exactly (keep spaces and punctuation inside plain segments).
- Plain segments: "en" = "" and "rank" = 0.
- Swappable segments: one Uzbek word or short phrase WITH its suffixes (e.g. "maktabga", "sumkamni", "uyg'ondim"), and "en" = the English that can be dropped in its place so the sentence still reads naturally (e.g. "to school", "my bag", "woke up"). Never split a word into stem and suffix. Do not put punctuation inside swappable segments.
- "rank" orders swappable segments 1..N: rank 1 is swapped first. Give low ranks to the words whose meaning is easiest to guess from context, higher ranks to harder ones.
- Never put two swappable segments directly next to each other without a plain segment (at least a space) between them.
- "title": a 2-4 word Uzbek title starting with one fitting emoji.`;

const SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    segments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          text: { type: "string" },
          en: { type: "string" },
          rank: { type: "integer" },
        },
        required: ["text", "en", "rank"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "segments"],
  additionalProperties: false,
} as const;

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function hasAgent(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  client ??= new Anthropic({ timeout: 45_000, maxRetries: 1 });
  return client;
}

export interface GeneratedStory {
  title: string;
  segments: Segment[];
}

/** Agent: yangi matn yaratadi. Xato bo'lsa null qaytaradi (bot oflayn matnga o'tadi). */
export async function generateStory(level: Level, userTopic?: string): Promise<GeneratedStory | null> {
  if (!hasAgent()) return null;

  const brief = userTopic
    ? `Topic requested by the reader (in their words): "${userTopic.slice(0, 200)}". Keep it a simple everyday story.`
    : `Scene: ${pick(SCENES)}. Main character: ${pick(HEROES)}. Mood: ${pick(TWISTS)}.`;

  const prompt = `Reader's English level: ${level}.
${LEVEL_GUIDE[level]}
${brief}
Write the story now.`;

  try {
    const response = await getClient().beta.messages.create({
      model: process.env.CLAUDE_MODEL || "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "low",
        format: { type: "json_schema", schema: SCHEMA },
      },
      system: SYSTEM,
      messages: [{ role: "user", content: prompt }],
    });

    if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
      console.warn("agent: stop_reason", response.stop_reason);
      return null;
    }
    const textBlock = response.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") return null;

    const data = JSON.parse(textBlock.text) as GeneratedStory;
    const segments = normalizeSegments(data.segments ?? []);
    if (rankedCount(segments) < 4 || !data.title) {
      console.warn("agent: weak output, ranked =", rankedCount(segments));
      return null;
    }
    return { title: data.title.slice(0, 80), segments };
  } catch (err) {
    if (err instanceof Anthropic.APIError) {
      console.error(`agent: API error ${err.status}:`, err.message);
    } else {
      console.error("agent: error", err);
    }
    return null;
  }
}
