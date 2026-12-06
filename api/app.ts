import { waitUntil } from "@vercel/functions";
import { sendStoryFromApp } from "../lib/bot.js";
import { offlineStory } from "../lib/offline.js";
import { activeDates, loadPrefs, loadStory, markActive, savePrefs, tashkentDate } from "../lib/store.js";
import { DEFAULT_STEP, isLang, isLevel, parseStep, type Prefs, type Story } from "../lib/types.js";
import { streak, verifyInitData } from "../lib/webapp.js";
import { countWords, deleteWord, dueWords, listWords, reviewWord, saveWord } from "../lib/words.js";
import { addHistory, listHistory } from "../lib/history.js";
import { generateStory } from "../lib/agent.js";
import { randomOfflineStory } from "../lib/offline.js";
import { newId, saveStory } from "../lib/store.js";
import { itemsFromStory, itemsFromWords, mergeItems } from "../lib/practice.js";
import { CAT, estimate, IRT, makeTest } from "../lib/leveltest.js";
import { addProgress, getProgress, LEVEL_UP, nextLevel, POINTS, type Activity } from "../lib/progress.js";
import { LEVELS } from "../lib/types.js";

/**
 * Mini App API. Har so'rovda Telegram bergan initData `X-Init-Data` sarlavhasida keladi.
 *   GET  ?action=me            — ism, sozlamalar, streak, oxirgi 14 kun
 *   GET  ?action=story&id=...  — hikoya (interaktiv o'quvchi uchun)
 *   GET  ?action=words         — bugungi kartochkalar va barcha saqlangan so'zlar
 *   GET  ?action=history       — o'qilgan hikoyalar (oxirgi 30 ta)
 *   GET  ?action=practice[&story=id] — mashq uchun so'zlar (saqlanganlar + o'qilgan hikoyalar)
 *   POST {action:"practiced", results:[{wordId, ok}]} — mashq natijasi (saqlangan so'zlar jadvali)
 *   GET  ?action=test          — darajani aniqlash testi (15 savol)
 *   POST {action:"testResult", levels, correct} — test natijasi -> daraja
 *   POST {action:"progress", activity, count} — ball (match/cloze/car/story); yetsa — daraja ko'tariladi
 *   POST {action:"save", storyId, i} — hikoyadagi i-bo'lakni saqlash (⭐)
 *   POST {action:"review", id, known} — kartochka javobi
 *   POST {action:"delete", id}  — so'zni o'chirish
 *   POST {action:"prefs", ...} — sozlamalarni saqlash
 *   POST {action:"generate", topic?, prefetch?} — ilovaning o'zida yangi hikoya (3–15 s)
 *   POST {action:"open", id}   — oldindan tayyorlangan hikoya ochildi (tarixga yoziladi)
 *   POST {action:"new", topic} — yangi hikoyani chatga yuborish (zaxira)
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
    const [prefs, dates, words] = await Promise.all([
      loadPrefs(user.id), activeDates(user.id), countWords(user.id).catch(() => ({ total: 0, due: 0 })),
    ]);
    const today = tashkentDate();
    const set = new Set(dates);
    const last14 = Array.from({ length: 14 }, (_, i) => {
      const d = tashkentDate(13 - i);
      return { date: d, active: set.has(d) };
    });
    const progress = prefs ? await getProgress(user.id, prefs.level).catch(() => null) : null;
    const level = progress
      ? { xp: progress.xp, need: Number.isFinite(LEVEL_UP[progress.level]) ? LEVEL_UP[progress.level] : null, next: nextLevel(progress.level), totals: progress.totals, points: POINTS }
      : null;
    return json({ name: user.first_name ?? "", prefs, streak: streak(dates, today), totalDays: set.size, last14, words, level });
  }

  if (action === "story") {
    const id = url.searchParams.get("id") ?? "";
    const story = await getStory(id);
    if (!story) return json({ error: "not_found" }, 404);
    void markActive(user.id).catch((e) => console.error("store: markActive failed", e));
    void addHistory(user.id, story).catch((e) => console.error("history: add failed", e));
    return json({
      id: story.id, title: story.title, level: story.level,
      base: story.base ?? "uz", target: story.target ?? "en",
      segments: story.segments, sentences: story.sentences ?? [], step: (await loadPrefs(user.id))?.step ?? DEFAULT_STEP,
    });
  }

  if (action === "history") {
    return json({ items: await listHistory(user.id).catch(() => []) });
  }

  if (action === "practice") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    const only = url.searchParams.get("story");
    let lists;
    if (only) {
      const story = await getStory(only);
      lists = [story ? itemsFromStory(story) : []];
    } else {
      // avval takrorlash vaqti kelgan saqlangan so'zlar, keyin qolganlari, keyin oxirgi hikoyalar
      const [due, all, hist] = await Promise.all([
        dueWords(user.id, 40).catch(() => []), listWords(user.id, 200).catch(() => []), listHistory(user.id, 10).catch(() => []),
      ]);
      const pair = (x: { base: string; target: string }) => x.base === prefs.base && x.target === prefs.target;
      const stories = await Promise.all(hist.filter(pair).slice(0, 8).map((h) => getStory(h.storyId).catch(() => null)));
      lists = [
        itemsFromWords(due.filter(pair)),
        itemsFromWords(all.filter(pair)),
        ...stories.filter((x): x is Story => Boolean(x)).map(itemsFromStory),
      ];
    }
    return json({ base: prefs.base, target: prefs.target, items: mergeItems(lists) });
  }

  if (action === "test") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    const test = await makeTest(prefs.base, prefs.target);
    if (!test) return json({ error: "busy" }, 503);
    return json({ ...test, target: prefs.target, base: prefs.base, irt: IRT, cat: CAT });
  }

  if (action === "words") {
    const [due, all] = await Promise.all([dueWords(user.id), listWords(user.id)]);
    return json({ due, all });
  }

  return json({ error: "unknown_action" }, 400);
}

async function getStory(id: string): Promise<Story | null> {
  return /^o\d+$/.test(id) ? offlineStory(Number(id.slice(1))) : loadStory(id);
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

  if (body.action === "generate") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    const topic = typeof body.topic === "string" ? body.topic.trim().slice(0, 200) || undefined : undefined;
    // foydalanuvchi ilovada "To'xtatish"ni bossa, so'rov uziladi — AI ham to'xtaydi
    const gen = await generateStory(prefs.level, topic, request.signal, prefs.base, prefs.target);
    if (request.signal.aborted) return json({ error: "aborted" }, 499);
    let story: Story | null = null;
    if (gen) {
      story = {
        id: newId(), level: prefs.level, base: prefs.base, target: prefs.target,
        title: gen.title, segments: gen.segments, sentences: gen.sentences, full: gen.full,
      };
      await saveStory(story);
    } else if (!topic && prefs.base === "uz" && prefs.target === "en") {
      // AI band: o'zbekcha -> inglizcha uchun tayyor hikoyalar bor (o'qilganlari takrorlanmaydi)
      const read = new Set((await listHistory(user.id, 100).catch(() => [])).map((h) => h.storyId));
      story = { ...randomOfflineStory(prefs.level, read), level: prefs.level };
    }
    if (!story) return json({ error: "busy" }, 503);
    if (!body.prefetch) {
      void addHistory(user.id, story).catch(() => {});
      void markActive(user.id).catch(() => {});
    }
    return json({
      id: story.id, title: story.title, level: story.level, base: story.base ?? "uz", target: story.target ?? "en",
      segments: story.segments, sentences: story.sentences ?? [], step: prefs.step,
    });
  }

  if (body.action === "open") {
    const story = await getStory(String(body.id ?? ""));
    if (!story) return json({ error: "not_found" }, 404);
    void addHistory(user.id, story).catch(() => {});
    void markActive(user.id).catch(() => {});
    return json({ ok: true });
  }

  if (body.action === "save") {
    const story = await getStory(String(body.storyId ?? ""));
    const seg = story?.segments[Number(body.i)];
    if (!story || !seg || seg.rank === 0) return json({ error: "not_found" }, 404);
    const base = story.base ?? "uz";
    const target = story.target ?? "en";
    const example = story.segments.filter((x) => x.s === seg.s).map((x) => x.text).join("").trim();
    const exampleTr = seg.s !== undefined ? story.sentences?.[seg.s] ?? "" : "";
    const { word, created } = await saveWord({
      chatId: user.id, base, target, tr: seg.en, src: seg.text, example, exampleTr, storyId: story.id,
    });
    void markActive(user.id).catch(() => {});
    return json({ ok: true, created, word });
  }

  if (body.action === "practiced") {
    const results = Array.isArray(body.results) ? body.results.slice(0, 100) : [];
    await Promise.all(results.map((r: any) =>
      typeof r?.wordId === "string" ? reviewWord(user.id, r.wordId, r.ok === true).catch(() => null) : null));
    void markActive(user.id).catch(() => {});
    return json({ ok: true });
  }

  if (body.action === "testResult") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    const levels = Array.isArray(body.levels) ? body.levels.slice(0, 30) : [];
    const correct = Array.isArray(body.correct) ? body.correct.slice(0, 30).map((x: unknown) => x === true) : [];
    if (!levels.length || levels.length !== correct.length || !levels.every((l: unknown) => (LEVELS as readonly unknown[]).includes(l))) {
      return json({ error: "bad_request" }, 400);
    }
    const est = estimate(levels.map((l: string, i: number) => ({ level: l as (typeof LEVELS)[number], correct: correct[i] })));
    await savePrefs(user.id, { ...prefs, level: est.level });
    void markActive(user.id).catch(() => {});
    return json({
      ok: true, level: est.level, near: est.near, sure: Math.round(est.probs[LEVELS.indexOf(est.level)] * 100),
      correct: correct.filter(Boolean).length, total: correct.length,
    });
  }

  if (body.action === "progress") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    const activity = String(body.activity) as Activity;
    if (!(activity in POINTS)) return json({ error: "bad_request" }, 400);
    const { progress, levelUp } = await addProgress(user.id, prefs.level, activity, Number(body.count) || 0);
    if (levelUp) await savePrefs(user.id, { ...prefs, level: levelUp });
    return json({
      ok: true, levelUp, level: progress.level, xp: progress.xp,
      need: Number.isFinite(LEVEL_UP[progress.level]) ? LEVEL_UP[progress.level] : null,
    });
  }

  if (body.action === "review") {
    const word = await reviewWord(user.id, String(body.id ?? ""), body.known === true);
    if (!word) return json({ error: "not_found" }, 404);
    void markActive(user.id).catch(() => {});
    return json({ ok: true, word });
  }

  if (body.action === "delete") {
    return json({ ok: await deleteWord(user.id, String(body.id ?? "")) });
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
