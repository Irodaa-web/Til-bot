import Anthropic from "@anthropic-ai/sdk";
import type { Age, Lang, Level, Segment } from "./types.js";
import { normalizeSegments, rankedCount } from "./render.js";
import { TOPIC_GUIDE } from "./syllabus.js";

/**
 * Hikoyachi agent.
 * Har safar tasodifiy kundalik vaziyat, qahramon va kayfiyat tanlaydi, so'ng AI'dan
 * o'zbekcha hikoyani so'zma-so'z inglizcha tarjimasi va har bir gapning to'g'ri
 * inglizcha tarjimasi bilan oladi.
 *
 * Qaysi AI ishlatiladi (.env / Vercel sozlamasi):
 *   GEMINI_API_KEY     — Google Gemini, BEPUL tarif (asosiy variant)
 *   ANTHROPIC_API_KEY  — Claude (pullik, ixtiyoriy)
 *   ikkalasi ham bo'lmasa — bot tayyor hikoyalar bilan ishlaydi.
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
const MOODS = [
  "oxirida kichik kutilmagan voqea bo'lsin",
  "biroz kulgili holat bo'lsin",
  "oddiy, xotirjam kun bo'lsin",
  "kichik muammo chiqib, hal bo'lsin",
  "oxiri iliq va yoqimli tugasin",
];

/**
 * Darajalar bo'yicha ko'rsatma. So'z boyligi ataylab darajaning YUQORI chegarasida
 * (keyingi darajadan ham bir oz) — o'quvchi faqat tanish so'zlarni o'qib qolmasin.
 */
const LEVEL_GUIDE: Record<Level, string> = {
  // A1 — boshlovchi: bu yerda yuqori chegara emas, eng kerakli oddiy so'zlar (o'quvchi qiynalib qolmasin)
  A1: "Short simple sentences (4-8 words) that together tell one small connected event. Use only common A1 words that a beginner meets first: family, home, food, work, school, days, time, colours, numbers, and simple verbs (go, come, eat, drink, buy, like, have, work, live). Present simple and a little past simple. No phrasal verbs, idioms or rare words.",
  A2: "Simple sentences (6-10 words). Use A2-B1 vocabulary: everyday words plus common collocations and a few phrasal verbs (pick up, look for, run out of), past and future forms.",
  B1: "Normal sentences (8-13 words). Use B1-B2 vocabulary: less common everyday words, phrasal verbs, linking words (although, however, unless), present perfect and conditionals.",
  B2: "Longer, varied sentences (9-15 words). Use B2-C1 vocabulary: precise verbs and adjectives, idioms and fixed expressions, passive voice and mixed tenses.",
  C1: "Natural, rich sentences (10-18 words). Use C1-C2 vocabulary: nuanced and less frequent words, idiomatic and figurative expressions, complex grammar.",
};

const LANG_EN: Record<Lang, string> = { uz: "Uzbek", ru: "Russian", en: "English" };

/** Lug'at shakli qoidasi (so'z qo'shimchasiz: tarjimani top va poyga o'yinlari uchun). */
const LEMMA_RULE: Record<Lang, string> = {
  uz: "verbs as the -moq infinitive (uyg'ondim -> uyg'onmoq, o'qiyapti -> o'qimoq, ko'rmadi -> ko'rmoq); nouns singular without case, possessive or plural endings (maktabga -> maktab, sumkamni -> sumka, kitoblarimiz -> kitob)",
  ru: "verbs as the infinitive (проснулся -> проснуться), nouns in the nominative singular (в школу -> школа), adjectives in the masculine nominative (красивую -> красивый)",
  en: "verbs in the base form without \"to\" (went -> go, woke up -> wake up, was reading -> read), nouns singular without articles or possessive words (the children -> child, my bag -> bag), adjectives positive (bigger -> big)",
};

function systemPrompt(base: Lang, target: Lang): string {
  const B = LANG_EN[base];
  const T = LANG_EN[target];
  const script =
    base === "uz" ? "Uzbek in Latin script with the apostrophe ' (o', g')" : base === "ru" ? "Russian (Cyrillic)" : "English";
  const ex = (en: string, ru: string) => (target === "ru" ? ru : en);
  const targetForm =
    base === "uz"
      ? `Uzbek case suffixes (-ga, -da, -dan, -ni, -ning, -ka, -qa, -ta, -tan): translate ONLY the stem and keep the Uzbek suffix unchanged, in Latin letters, after a hyphen: ` +
        `maktabga -> ${ex("school-ga", "школа-ga")}, samolyotda -> ${ex("plane-da", "самолёт-da")}, bozordan -> ${ex("market-dan", "рынок-dan")}, kitobni -> ${ex("book-ni", "книга-ni")}. ` +
        `NEVER translate the suffix itself (wrong: ${ex("plane-on, clouds-to", "самолёт-на, аптека-га")}). ` +
        `Possessive endings are translated as words, without a hyphen: do'stim -> ${ex("my friend", "мой друг")}, uyimiz -> ${ex("our house", "наш дом")}, onasi -> ${ex("her mother", "её мама")}.`
      : `Give the ${T} form that fits this sentence${target === "uz" ? " (with the right Uzbek suffix, correct Latin-script spelling with ')" : target === "ru" ? " (the right Russian case)" : ""}. If a word has no ${T} equivalent (e.g. an English article), give "" as "tr".`;
  return `You write short everyday stories in ${B} for a language-learning Telegram bot.
The reader knows ${B} and is learning ${T}. ${T} words gradually replace the ${B} words one by one, and when every word of a sentence is replaced, the bot shows your natural ${T} translation of that sentence.

Output rules:
- 5-6 sentences, first person or about one character, ordinary daily life, warm and slightly interesting. Correct, natural ${script}.
- The story MUST make sense as a whole, like a tiny real event someone would tell a friend. First decide "plot": who, what they want or need, what happens, how it ends.
  - Sentences 1-2: the situation and a reason or goal (why the character is there / what they want).
  - Sentences 3-4: something happens — a small problem, surprise or decision — that follows from the goal.
  - Sentences 5-6: the result and how the character feels about it.
  - Every sentence continues the previous one (simple links are fine: and, but, so, because, then). Never a list of unrelated facts or descriptions. Simple language is fine — nonsense is not.
  - Good (A1): "I want tea, but there is no milk. I go to the shop. The shop is closed! My neighbour gives me milk. We drink tea together. I am happy."
  - Bad: "I am at the market. I wait next to a grey truck. I buy a yellow banana. My banana is on a plate." (no reason, nothing happens, sentences are not connected)
- The reader is a teenager or an adult. Characters and situations come from real adult life (work, study, family, money, friends, travel). Never childish: no fairy tales, no talking animals, no cartoon tone. Keep the LANGUAGE at the reader's level, not the content.
- Spelling matters: double-check every ${B} word and every ${T} word (for example Uzbek "uchyapmiz", not "ucyapmiz"; words separated by spaces).
- The ${T} translation must say exactly the same as the ${B} sentence: the same facts, the same tense, nothing added, removed or changed.
- "sentences": one item per ${B} sentence, in order.
  - "tr": a natural, grammatically correct ${T} translation of the whole sentence.
  - "words": EVERY word of the ${B} sentence, in the original order, nothing skipped.
    - "src": the ${B} word exactly as written in the sentence (no punctuation inside).
    - "tr": its ${T} meaning, usually 1 word (max 3). ${targetForm}
    - "lemma": the dictionary form of that ${T} word, lowercase: ${LEMMA_RULE[target]}. A phrasal verb or fixed expression stays whole. "" if "tr" is "".
    - "srcLemma": the dictionary form of the ${B} word "src", lowercase: ${LEMMA_RULE[base]}. "lemma" and "srcLemma" must be exact translations of each other${base === "uz" && target === "en" ? " (sumkamni / my bag -> sumka / bag; uyg'ondim / woke up -> uyg'onmoq / wake up)" : ""}. "" if "tr" is "".
    - "tier": 1 = very easy to guess (concrete nouns, numbers, colors, pronouns, "and"), 2 = normal, 3 = hard (grammar words, idioms, auxiliary verbs).
    - "punct": punctuation that comes right after this word in the ${B} text ("", ",", ".", "!", "?"). The last word of a sentence must carry the sentence's final punctuation.
- "plot": one short English sentence written BEFORE the story: who, what they want, what happens, how it ends.
- "title": 2-4 ${B} words starting with one fitting emoji.`;
}

const SCHEMA = {
  type: "object",
  properties: {
    // avval reja: AI hikoyani bog'langan voqea sifatida o'ylab olsin (saqlanmaydi)
    plot: { type: "string" },
    title: { type: "string" },
    sentences: {
      type: "array",
      items: {
        type: "object",
        properties: {
          tr: { type: "string" },
          words: {
            type: "array",
            items: {
              type: "object",
              properties: {
                src: { type: "string" },
                tr: { type: "string" },
                lemma: { type: "string" },
                srcLemma: { type: "string" },
                tier: { type: "integer" },
                punct: { type: "string" },
              },
              required: ["src", "tr", "lemma", "srcLemma", "tier", "punct"],
              additionalProperties: false,
            },
          },
        },
        required: ["tr", "words"],
        additionalProperties: false,
      },
    },
  },
  required: ["plot", "title", "sentences"],
  additionalProperties: false,
} as const;

interface AgentOutput {
  plot?: string;
  title: string;
  sentences: { tr: string; words: { src: string; tr: string; lemma?: string; srcLemma?: string; tier: number; punct: string }[] }[];
}

export interface GeneratedStory {
  title: string;
  segments: Segment[];
  sentences: string[];
  full: string;
}

const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];

export function agentName(): "gemini" | "claude" | null {
  if (process.env.GEMINI_API_KEY?.trim()) return "gemini";
  if (process.env.ANTHROPIC_API_KEY?.trim()) return "claude";
  return null;
}
export const hasAgent = () => agentName() !== null;
/** Oxirgi javob bergan model (tekshiruv uchun). */
export let lastModel = "";

export interface StoryPlan {
  /** Dasturdan shu hikoyada o'rgatiladigan so'zlar (o'rganilayotgan tilda, lug'at shaklida). */
  focus?: string[];
  /** Shu hikoyada ishlatiladigan grammatika (ingliz tili uchun). */
  grammar?: string;
  /** Yosh guruhi — faqat qahramonlar va ularning hayoti. */
  age?: Age;
}

/** Yosh guruhi — faqat qahramonlar va ularning hayoti; til murakkabligi darajaga bog'liq qoladi. */
export const AGE_GUIDE: Record<Age, string> = {
  teen: "The main character is a teenager (14-17): school or college, classmates, parents, hobbies, sport, a first part-time job, phones and social media.",
  young: "The main character is a young adult (18-25): university or a first job, flatmates, friends, dating, moving to a new city, travelling on a budget.",
  adult: "The main character is an adult (26-45): colleagues and a manager, a partner and young children, renting or buying a home, career decisions, family budget.",
  mature: "The main character is an older adult (46+): an experienced professional or recently retired, grown-up children and grandchildren, health, neighbours, community, travel.",
};

function buildPrompt(level: Level, target: Lang, userTopic?: string, plan: StoryPlan = {}): string {
  const T = LANG_EN[target];
  const brief = userTopic
    ? `Topic requested by the reader (in their words): "${userTopic.slice(0, 200)}". Keep it a simple everyday story; if the topic needs special vocabulary above the level, tell it with simpler words.`
    : plan.age
      ? `Scene (described in Uzbek, adapt it to the character): ${pick(SCENES)}. Mood: ${pick(MOODS)}. Suitable topics at this level: ${TOPIC_GUIDE[level]}.`
      : `Scene (described in Uzbek): ${pick(SCENES)}. Main character: ${pick(HEROES)}. Mood: ${pick(MOODS)}. Suitable topics at this level: ${TOPIC_GUIDE[level]}.`;
  const lines = [`Reader's ${T} level: ${level}. ${LEVEL_GUIDE[level]}`, brief];
  // yosh guruhi faqat qahramonni o'zgartiradi; til darajasi yuqoridagi ko'rsatma bo'yicha qoladi
  if (plan.age) lines.push(`${AGE_GUIDE[plan.age]} This changes only WHO the story is about — keep the language exactly at ${level}.`);
  if (plan.focus?.length) {
    lines.push(`Useful ${T} words from the ${level} syllabus: ${plan.focus.join(", ")}. Use one or two of them ONLY if they fit this story's plot naturally; skip the rest. A logical, connected story is far more important than these words — never add a sentence just to use a word.`);
  }
  if (plan.grammar) lines.push(`Grammar to practise in the ${T} translation: ${plan.grammar} (in 1-2 sentences, only where it fits the story naturally).`);
  lines.push("Write the story now.");
  return lines.join("\n");
}

// ---------------- Google Gemini (bepul) ----------------

/** Gemini JSON sxemasi (OpenAPI uslubi, katta harfli turlar). */
function toGeminiSchema(s: any): any {
  const out: any = { type: String(s.type).toUpperCase() };
  if (s.properties) {
    out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toGeminiSchema(v)]));
    out.required = s.required;
    out.propertyOrdering = Object.keys(s.properties);
  }
  if (s.items) out.items = toGeminiSchema(s.items);
  return out;
}

/**
 * Bepul modellar ro'yxati: biri band bo'lsa (503) yoki limiti tugasa (429), keyingisi sinaladi.
 * GEMINI_MODEL berilsa, u birinchi sinaladi.
 */
/** Kuchli modellar (sifatli, lekin bepul tarifda ko'pincha band). GEMINI_MODEL berilsa — birinchi. */
function strongModels(): string[] {
  const list = [
    process.env.GEMINI_MODEL?.trim(),
    // Ro'yxatni yangilash: /api/check?models=1 (kalit bilan ochiq modellar).
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-flash-latest",
    "gemini-3.5-flash",
  ].filter((m): m is string => Boolean(m));
  return [...new Set(list)];
}
/** Tez zaxira modellar (deyarli doim bo'sh, lekin sifati pastroq). */
const LITE_MODELS = ["gemini-3.1-flash-lite", "gemini-flash-lite-latest"];

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((r) => {
    const t = setTimeout(r, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), r()));
  });

/** Bir guruh modelni navbat bilan sinaydi; birinchi yaroqli javobni qaytaradi. */
async function geminiChain(
  label: string, models: string[], body: string, deadline: number,
  signal: AbortSignal, accept: (raw: string) => boolean,
): Promise<{ model: string; text: string } | null> {
  for (const model of models) {
    const left = deadline - Date.now();
    if (left < 4_000 || signal.aborted) return null;
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY!.trim() },
        body,
        signal: AbortSignal.any([AbortSignal.timeout(Math.min(30_000, left)), signal]),
      });
      const data: any = await res.json().catch(() => ({}));
      if (res.ok) {
        const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
        if (text && accept(text)) return { model, text };
        console.warn(`agent(gemini/${label}): ${model} sifatsiz javob berdi — rad etildi`);
        continue;
      }
      console.warn(`agent(gemini/${label}): ${model} HTTP ${res.status}: ${data?.error?.message ?? ""}`);
      // kalit noto'g'ri yoki ruxsat yo'q — boshqa model ham yordam bermaydi
      if ((res.status === 400 || res.status === 401 || res.status === 403) &&
        !/model|not found|not supported/i.test(data?.error?.message ?? "")) return null;
    } catch (e) {
      if (signal.aborted) return null;
      console.warn(`agent(gemini/${label}): ${model} ulanmadi: ${(e as Error).message}`);
    }
  }
  return null;
}

/**
 * Kuchli va tez (lite) modellar BIR VAQTDA ishga tushadi.
 * Kuchli model ~12 soniyada javob bersa — u olinadi (sifatliroq), bo'lmasa lite'niki.
 */
export async function callGemini(
  system: string, prompt: string, stop: AbortSignal | undefined, accept: (raw: string) => boolean, schema: object = SCHEMA,
  maxMs = 45_000,
): Promise<string | null> {
  const start = Date.now();
  const deadline = start + maxMs; // Vercel funksiyasi 60 soniyada tugaydi
  // kuchli modelni shuncha kutamiz; keyin tayyor turgan lite javob olinadi
  const preferStrongUntil = start + Math.min(12_000, maxMs / 2);
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: toGeminiSchema(schema) },
  });
  const all = new AbortController();
  stop?.addEventListener("abort", () => all.abort());
  const strongP = geminiChain("kuchli", strongModels(), body, deadline, all.signal, accept);
  const liteP = geminiChain("lite", LITE_MODELS, body, deadline, all.signal, accept);

  const finish = (r: { model: string; text: string }) => {
    all.abort(); // qolgan so'rovlarni to'xtatamiz
    lastModel = r.model;
    console.log(`agent(gemini): ${r.model} yozdi (${Date.now() - start} ms)`);
    return r.text;
  };

  // 1) kuchli modelni 12 soniyagacha kutamiz
  const waitStrong = new AbortController();
  const strongFirst = await Promise.race([strongP, sleep(preferStrongUntil - Date.now(), waitStrong.signal).then(() => null)]);
  waitStrong.abort();
  if (strongFirst) return finish(strongFirst);
  // 2) lite tayyor bo'lsa (yoki tayyor bo'lganda) — uni olamiz
  const lite = await liteP;
  if (lite) return finish(lite);
  // 3) lite ham bo'lmadi — kuchli model qolgan vaqtda javob berishi mumkin
  const strongLate = await strongP;
  if (strongLate) return finish(strongLate);
  if (!stop?.aborted) console.error("agent(gemini): barcha modellar band yoki javob bermadi");
  return null;
}

// ---------------- Claude (pullik, ixtiyoriy) ----------------

let claude: Anthropic | null = null;
async function callClaude(system: string, prompt: string, stop?: AbortSignal): Promise<string | null> {
  claude ??= new Anthropic({ timeout: 45_000, maxRetries: 1 });
  try {
    const response = await claude.beta.messages.create({
      model: process.env.CLAUDE_MODEL || "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system,
      messages: [{ role: "user", content: prompt }],
    }, { signal: stop });
    if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
      console.warn("agent(claude): stop_reason", response.stop_reason);
      return null;
    }
    const block = response.content.find((b) => b.type === "text");
    return block && block.type === "text" ? block.text : null;
  } catch (err) {
    if (err instanceof Anthropic.APIError) console.error(`agent(claude): API error ${err.status}:`, err.message);
    else console.error("agent(claude): error", err);
    return null;
  }
}

// ---------------- sifat tekshiruvi ----------------

/** Lotin, kirill, raqamlar va oddiy tinish belgilaridan boshqa belgi bo'lmasligi kerak. */
const ALLOWED = /^[\p{Script=Latin}\p{Script=Cyrillic}\p{N}\s.,!?;:'"«»“”‘’ʻʼ`\-–—()…%]*$/u;
const EMOJI_TITLE = /^[\p{Extended_Pictographic}\uFE0F\u200D\s]*/u;

/** AI javobi sifatini tekshiradi: begona alifbo, tarjimasiz so'zlar ko'pligi. */
export function qualityProblem(raw: string, base: Lang): string | null {
  let data: AgentOutput;
  try {
    data = JSON.parse(raw);
  } catch {
    return "JSON emas";
  }
  const texts: string[] = [String(data.title ?? "").replace(EMOJI_TITLE, "")];
  let words = 0;
  let empty = 0;
  for (const s of data.sentences ?? []) {
    texts.push(String(s.tr ?? ""));
    for (const w of s.words ?? []) {
      texts.push(String(w.src ?? ""), String(w.tr ?? ""));
      words++;
      if (!String(w.tr ?? "").trim()) empty++;
    }
  }
  const bad = texts.find((t) => !ALLOWED.test(t));
  if (bad !== undefined) return `begona belgilar: ${bad.slice(0, 40)}`;
  // inglizcha asosiy matnda artikllar (the, a) tarjimasiz qolishi tabiiy
  const maxEmpty = base === "en" ? 0.35 : 0.15;
  if (words && empty / words > maxEmpty) return `tarjimasiz so'zlar ko'p: ${empty}/${words}`;
  return null;
}

// ---------------- natijani bot formatiga o'tkazish ----------------

/** AI javobini tekshiradi va bo'laklarga aylantiradi. Yaroqsiz bo'lsa — null. */
export function toStory(raw: string): GeneratedStory | null {
  let data: AgentOutput;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  const sentences = (data.sentences ?? []).filter((s) => s?.tr?.trim() && s.words?.length);
  if (sentences.length < 3 || !data.title?.trim()) return null;

  const segs: Segment[] = [];
  let i = 0;
  sentences.forEach((sent, si) => {
    if (si > 0) segs.push({ text: " ", en: "", rank: 0, s: si });
    sent.words.forEach((w, wi) => {
      const uz = String(w.src ?? "").replace(/[.,!?;:«»"]+$/g, "").replace(/^[«»"]+/g, "").trim();
      const en = String(w.tr ?? "").trim();
      if (!uz) return;
      if (wi > 0) segs.push({ text: " ", en: "", rank: 0, s: si });
      const tier = [1, 2, 3].includes(w.tier) ? w.tier : 2;
      const rank = en ? tier * 1000 + (Math.imul(++i, 2654435761) >>> 0) % 997 + 1 : 0;
      const lm = en ? String(w.lemma ?? "").trim().toLowerCase().slice(0, 40) : "";
      const sl = lm ? String(w.srcLemma ?? "").trim().toLowerCase().slice(0, 40) : "";
      segs.push(lm ? (sl ? { text: uz, en, rank, s: si, lm, sl } : { text: uz, en, rank, s: si, lm }) : { text: uz, en, rank, s: si });
      const punct = String(w.punct ?? "").trim();
      if (punct) segs.push({ text: punct, en: "", rank: 0, s: si });
    });
  });
  const segments = normalizeSegments(segs);
  if (rankedCount(segments) < 12) return null;
  const en = sentences.map((s) => s.tr.trim());
  return { title: data.title.trim().slice(0, 80), segments, sentences: en, full: en.join(" ") };
}

/** Agent: yangi hikoya yaratadi. Xato bo'lsa null qaytaradi (bot tayyor hikoyaga o'tadi). */
export async function generateStory(
  level: Level, userTopic?: string, stop?: AbortSignal, base: Lang = "uz", target: Lang = "en", plan: StoryPlan = {},
): Promise<GeneratedStory | null> {
  const name = agentName();
  if (!name) return null;
  const system = systemPrompt(base, target);
  const prompt = buildPrompt(level, target, userTopic, plan);
  try {
    const accept = (text: string) => {
      const problem = qualityProblem(text, base);
      if (problem) console.warn(`agent: ${problem}`);
      return !problem && toStory(text) !== null;
    };
    const raw = name === "gemini" ? await callGemini(system, prompt, stop, accept) : await callClaude(system, prompt, stop);
    if (stop?.aborted) return null;
    const story = raw ? toStory(raw) : null;
    if (!story) console.warn(`agent(${name}): javob yaroqsiz, tayyor hikoya ishlatiladi`);
    return story;
  } catch (e) {
    console.error(`agent(${name}): error`, e);
    return null;
  }
}

/** Testlar uchun: ko'rsatmalarni tekshirish. */
export const promptsForTest = { systemPrompt, buildPrompt, SCHEMA };
