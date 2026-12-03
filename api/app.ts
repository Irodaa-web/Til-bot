import { waitUntil } from "@vercel/functions";
import { sendStoryFromApp } from "../lib/bot.js";
import { offlineStory } from "../lib/offline.js";
import { activeDates, loadPrefs, loadStory, markActive, savePrefs, tashkentDate } from "../lib/store.js";
import { DEFAULT_STEP, isLang, isLevel, parseStep, type Prefs, type Story } from "../lib/types.js";
import { streak, verifyInitData } from "../lib/webapp.js";

/**
 * Mini App API. Har so'rovda Telegram bergan initData `X-Init-Data` sarlavhasida keladi.
 *   GET  ?action=me            — ism, sozlamalar, streak, oxirgi 14 kun
 *   GET  ?action=story&id=...  — hikoya (interaktiv o'quvchi uchun)
 *   POST {action:"prefs", ...} — sozlamalarni saqlash
 *   POST {action:"new", topic} — yangi hikoyani chatga yuborish
 */
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

function auth(request: Request) {
  return verifyInitData(request.headers.get("x-init-data") ?? "");
}

export async function GET(request: Request): Promise<Response> {
  const user = auth(request);
  if (!user) return json({ error: "unauthorized" }, 401);
  const url = new URL(request.url);
  const action = url.searchParams.get("action");

  if (action === "me") {
    const [prefs, dates] = await Promise.all([loadPrefs(user.id), activeDates(user.id)]);
    const today = tashkentDate();
    const set = new Set(dates);
    const last14 = Array.from({ length: 14 }, (_, i) => {
      const d = tashkentDate(13 - i);
      return { date: d, active: set.has(d) };
    });
    return json({ name: user.first_name ?? "", prefs, streak: streak(dates, today), totalDays: set.size, last14 });
  }

  if (action === "story") {
    const id = url.searchParams.get("id") ?? "";
    const story: Story | null = /^o\d+$/.test(id) ? offlineStory(Number(id.slice(1))) : await loadStory(id);
    if (!story) return json({ error: "not_found" }, 404);
    void markActive(user.id).catch((e) => console.error("store: markActive failed", e));
    return json({
      id: story.id, title: story.title, level: story.level,
      base: story.base ?? "uz", target: story.target ?? "en",
      segments: story.segments, sentences: story.sentences ?? [],
    });
  }

  return json({ error: "unknown_action" }, 400);
}

export async function POST(request: Request): Promise<Response> {
  const user = auth(request);
  if (!user) return json({ error: "unauthorized" }, 401);
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

  if (body.action === "prefs") {
    const old = await loadPrefs(user.id);
    const base = isLang(body.base) ? body.base : old?.base ?? "uz";
    const target = isLang(body.target) ? body.target : old?.target ?? "en";
    if (base === target) return json({ error: "same_language" }, 400);
    const prefs: Prefs = {
      base, target,
      level: isLevel(body.level) ? body.level : old?.level ?? "A2",
      step: body.step !== undefined ? parseStep(body.step) : old?.step ?? DEFAULT_STEP,
    };
    await savePrefs(user.id, prefs);
    return json({ ok: true, prefs });
  }

  if (body.action === "new") {
    const topic = typeof body.topic === "string" ? body.topic.slice(0, 200) : undefined;
    if (!(await loadPrefs(user.id))) return json({ error: "no_prefs" }, 409);
    // hikoya chatga fonda yuboriladi (AI 3–15 soniya yozadi), ilova esa darhol yopiladi
    waitUntil(sendStoryFromApp(user.id, user.first_name ?? "", topic).catch((e) => console.error("app: new story failed", e)));
    return json({ ok: true });
  }

  return json({ error: "unknown_action" }, 400);
}
