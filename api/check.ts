import { agentName, generateStory, lastModel } from "../lib/agent.js";
import { rankedCount, renderText, stageCount } from "../lib/render.js";
import { isLang, isLevel } from "../lib/types.js";

/**
 * VAQTINCHALIK tekshiruv: agentdan bitta hikoya yozdirib, natijani JSON qaytaradi.
 * Ochiq manzilda (til-bot-one.vercel.app) ishlamaydi — faqat Vercel himoyasidagi
 * deploy manzilida (jamoa a'zolari uchun). Masalan: /api/check?dir=ruen&level=A2
 */
export async function GET(request: Request): Promise<Response> {
  const host = request.headers.get("x-forwarded-host") ?? new URL(request.url).host;
  if (host === process.env.VERCEL_PROJECT_PRODUCTION_URL || host.startsWith("til-bot-one")) {
    return new Response("not found", { status: 404 });
  }
  const url = new URL(request.url);
  // ?models=1 — kalit bilan ochiq Gemini modellari ro'yxati
  if (url.searchParams.get("models") && process.env.GEMINI_API_KEY) {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {
      headers: { "x-goog-api-key": process.env.GEMINI_API_KEY.trim() },
    });
    const data: any = await res.json().catch(() => ({}));
    const models = (data.models ?? [])
      .filter((m: any) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
      .map((m: any) => String(m.name).replace("models/", ""));
    return Response.json({ status: res.status, models });
  }
  const dir = url.searchParams.get("dir") ?? "uzen";
  const base = dir.slice(0, 2);
  const target = dir.slice(2, 4);
  const level = url.searchParams.get("level") ?? "A2";
  const topic = url.searchParams.get("topic") ?? undefined;
  if (!isLang(base) || !isLang(target) || base === target || !isLevel(level)) {
    return Response.json({ error: "dir=uzen|uzru|ruen|ruuz|enuz|enru, level=A1..C1" }, { status: 400 });
  }
  // ?model=... — faqat shu modelni sinash
  const only = url.searchParams.get("model");
  if (only) process.env.GEMINI_MODEL = only;
  const t0 = Date.now();
  const story = await generateStory(level, topic, undefined, base, target);
  const ms = Date.now() - t0;
  if (!story) return Response.json({ ok: false, agent: agentName(), ms, error: "agent hikoya qaytarmadi (loglarni ko'ring)" });

  const total = rankedCount(story.segments);
  const step = 5;
  const stages = stageCount(total, step);
  const sentencesInSegments = new Set(story.segments.map((s) => s.s)).size;
  const plain = (s: string) => s.replace(/<[^>]+>/g, "");
  return Response.json({
    ok: true,
    agent: agentName(),
    model: lastModel,
    ms,
    dir,
    level,
    title: story.title,
    source: story.segments.map((s) => s.text).join(""),
    translation: story.full,
    words: story.segments.filter((s) => s.rank > 0).map((s) => `${s.text} = ${s.en}`),
    checks: {
      totalWords: total,
      sentences: story.sentences.length,
      sentenceGroupsMatch: sentencesInSegments === story.sentences.length,
      emptyTranslations: story.segments.filter((s) => s.rank === 0 && /\p{L}/u.test(s.text)).map((s) => s.text),
      finalEqualsTranslation: plain(renderText(story.segments, 999, step, story.sentences)) === story.full,
    },
    stages: [1, Math.ceil(stages / 2), stages].map((st) => `[${st}/${stages}] ${plain(renderText(story.segments, st, step, story.sentences))}`),
  });
}
