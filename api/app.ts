import { waitUntil } from "@vercel/functions";
import { sendStoryFromApp } from "../lib/bot.js";
import { offlineStory } from "../lib/offline.js";
import { activeDates, loadPrefs, loadStory, markActive, savePrefs, tashkentDate } from "../lib/store.js";
import { DEFAULT_STEP, isAge, isLang, isLevel, LEVELS, parseStep, type Lang, type Level, type Prefs, type Story } from "../lib/types.js";
import { streak, verifyInitData } from "../lib/webapp.js";
import { countWords, deleteWord, dueWords, listWords, reviewWord, saveWord } from "../lib/words.js";
import { addHistory, listHistory } from "../lib/history.js";
import { generateStory } from "../lib/agent.js";
import { answerQuiz, finishQuiz, getQuiz, quizKey, quizView, startQuiz, type QuizState } from "../lib/quiz.js";
import { badKeys, recordItems, withRest } from "../lib/itemstats.js";
import { markSeen, masteryDue, normLemma, recordResults, storyPlan, syllabusProgress } from "../lib/vocab.js";
import { GRAMMAR_EN, hasWordList } from "../lib/syllabus.js";
import { randomOfflineStory } from "../lib/offline.js";
import { newId, saveStory } from "../lib/store.js";
import { itemsFromStory, itemsFromWords, mergeItems, sentencesFromStory, type PracticeItem } from "../lib/practice.js";
import { answerQuestion, bankKey, estimate, finishTest, isBankQuestion, makeTest, nextQuestion, startTest, TIME_LIMIT, withoutBad, type TestState } from "../lib/leveltest.js";
import { baseOptions, buildDictation, buildGame, checkChoice, checkTyped, finishGame, fixedCar, gameView, isGame, usesBaseForm, type GameState } from "../lib/games.js";
import { addPlay, botRun, duelResult, findRun, getRun, myRuns, newRunId, oppView, saveRun, type DuelRun, type DuelState } from "../lib/duel.js";
import { appLink, botUsername, duelLink, tg } from "../lib/telegram.js";
import { t } from "../lib/i18n.js";
import { inviteOff, pickInvitees, setInviteOff, touchPresence } from "../lib/invite.js";
import {
  busyIds, claimInvite, claimPay, claimRematch, claimRoom, claimWaiting, setInvites, dropWaiting, getMatch, getRoom, getWaiting, leaveWaiting, LIVE_COINS, newMatchId, newRoomCode,
  normRoom, oppLive, putWaiting, releaseRoom, resolve, roomReady, saveMatch, setMatched, setRoomMatched, START_DELAY, touchGuest, touchWaiting,
  ROOM_FRESH, ROOM_STALE, transition, updatePlayer, waitingCount, type LiveMatch, type LiveState, type LiveWait,
} from "../lib/live.js";
import { toBaseForm } from "../lib/baseforms.js";
import { recordWeak, weakStatus, weakWords } from "../lib/weak.js";
import { buy, earnDuel, earnGame, getWallet, profiles, earnStory, equip, setHidden, SHOP, syncWallet, walletView, MAX_FREEZES, EARN } from "../lib/coins.js";
import { createSession, loadSession, saveSession } from "../lib/sessions.js";
import { addProgress, allowLevel, getProgress, POINTS, saveProgress, setUnlocked, unlockedLevel } from "../lib/progress.js";
import { answerExam, examStatus, examView, finishExam, makeExam, startExam, EXAM, type ExamState } from "../lib/exam.js";

/**
 * Mini App API. Har so'rovda Telegram bergan initData `X-Init-Data` sarlavhasida keladi.
 *   GET  ?action=me            — ism, sozlamalar, streak, oxirgi 14 kun
 *   GET  ?action=story&id=...  — hikoya (interaktiv o'quvchi uchun)
 *   GET  ?action=words         — bugungi kartochkalar va barcha saqlangan so'zlar
 *   GET  ?action=history       — o'qilgan hikoyalar (oxirgi 30 ta)
 *   GET  ?action=practice[&story=id] — mashq uchun so'zlar soni (so'zlarning o'zi o'yin boshlanganda)
 *   GET  ?action=shop           — 🛍 do'kon (narxlar, hamyon)
 *   ⚔️ duel (mashina poygasida, lib/duel.ts): POST {action:"duelStart", run?} — raqib (yozib olingan poyga yoki 🤖),
 *     {action:"duelGo", sid} — "Boshlash" bosildi (vaqt serverda); gameCheck/gameEnd — oddiy poygadek, gameEnd'da `duel` natijasi;
 *     GET ?action=duels — mening poygalarim va ularga qarshi natijalar (+ hozir jonli raqib kutayotganlar soni)
 *   🟢 jonli duel (lib/live.ts): POST {action:"liveJoin"} — navbatga turish yoki darhol juftlanish; {action:"livePoll"} — navbatda (har 1.5 s);
 *     {action:"liveLeave"}; {action:"liveState", sid} — raqib nechta qutini ochdi; {action:"liveResult", sid} — natija (ikkalasi tugatgach)
 *   👋 do'st bilan jonli: {action:"roomCreate"} — xona (kod + havola), egasi livePoll bilan kutadi; {action:"roomJoin", room} — do'st kiradi;
 *     {action:"roomPoll", room} — do'st kutmoqda (egasi ilovaga qaytguncha); {action:"roomLeave", room}; {action:"rematch", sid} — "Yana" (shu do'st bilan)
 *   POST {action:"buy", item} / {action:"equip", item} — sotib olish / qo'yish; {action:"hideName", hidden} — duelda ismimni yashirish; {action:"inviteOff", off} — 🟢 jonli duel takliflari (lib/invite.ts)
 *   🪙 tanga ⭐ balldan alohida: gameEnd, storyDone, quizEnd javobida `coins: {earned, balance, goal}` (lib/coins.ts)
 *
 *   Haqqoniylik: to'g'ri javoblar faqat serverda (sessiyada) turadi, ilovaga yuborilmaydi.
 *   POST {action:"gameStart", game, story?} — o'yin (match/listen/cloze/car/review): savollar javobsiz
 *     review — 🔁 qiyin so'zlar: shu o'quvchi ko'p xato qilgan so'zlar (lib/weak.ts);
 *     review + mode:"saved" — ⭐ saqlangan so'zlardan takrorlash vaqti kelganlari (pastki menyudagi raqam shular)
 *   POST {action:"gameCheck", sid, id, choice} | {sid, id, answer} — bitta javobni tekshirish
 *   POST {action:"gameEnd", sid} — natija, ball va takrorlash jadvali (server hisobidan)
 *   POST {action:"testStart"} / {action:"testNext", sid} — daraja testi: keyingi savol (javobsiz, vaqt bilan)
 *   POST {action:"testAnswer", sid, qi, choice} — javob; {action:"testFinish", sid} — natija -> daraja
 *   POST {action:"storyDone", storyId} — hikoya oxirigacha o'qildi (har hikoyaga bir marta ball)
 *   POST {action:"save", storyId, i} — hikoyadagi i-bo'lakni saqlash (⭐)
 *   POST {action:"review", id, known} — kartochka javobi
 *   POST {action:"delete", id}  — so'zni o'chirish
 *   POST {action:"prefs", ...} — sozlamalarni saqlash
 *   POST {action:"generate", topic?, prefetch?} — ilovaning o'zida yangi hikoya (3–15 s)
 *   POST {action:"open", id}   — oldindan tayyorlangan hikoya ochildi (tarixga yoziladi)
 *   POST {action:"new", topic} — yangi hikoyani chatga yuborish (zaxira)
 */
const TEST_COOLDOWN = 7 * 24 * 3600_000;
const nextLevelOf = (l: Level): Level | null => LEVELS[LEVELS.indexOf(l) + 1] ?? null;
/** Hozirgi versiya: ilova uni javoblardan ko'rib, yangilanish chiqqanini sezadi va o'zini qayta yuklaydi. */
const APP_V = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || process.env.VERCEL_DEPLOYMENT_ID?.slice(-7) || "";
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store", ...(APP_V ? { "x-app-v": APP_V } : {}) } });

function auth(request: Request) {
  return verifyInitData(request.headers.get("x-init-data") ?? "");
}

/** Mashq uchun so'zlar: bitta hikoyadan yoki saqlangan so'zlar + oxirgi hikoyalardan. */
/** 💬 Eshit va yoz uchun gaplar: shu hikoyadan yoki oxirgi o'qilgan hikoyalardan (shu tillarda). */
async function dictationSentences(userId: number, prefs: Prefs, only: string | null) {
  let stories: (Story | null)[];
  if (only) stories = [await getStory(only)];
  else {
    const hist = await listHistory(userId, 10).catch(() => []);
    stories = await Promise.all(hist.filter((h) => h.base === prefs.base && h.target === prefs.target).slice(0, 8).map((h) => getStory(h.storyId).catch(() => null)));
  }
  return stories.filter((x): x is Story => Boolean(x)).flatMap(sentencesFromStory);
}

async function practiceLists(userId: number, prefs: Prefs, only: string | null) {
    let lists;
    if (only) {
      const story = await getStory(only);
      lists = [story ? itemsFromStory(story) : []];
    } else {
      // avval takrorlash vaqti kelgan saqlangan so'zlar, keyin qolganlari, keyin oxirgi hikoyalar
      const [due, all, hist] = await Promise.all([
        dueWords(userId, 40).catch(() => []), listWords(userId, 200).catch(() => []), listHistory(userId, 10).catch(() => []),
      ]);
      const pair = (x: { base: string; target: string }) => x.base === prefs.base && x.target === prefs.target;
      const stories = await Promise.all(hist.filter(pair).slice(0, 8).map((h) => getStory(h.storyId).catch(() => null)));
      lists = [
        itemsFromWords(due.filter(pair)),
        itemsFromWords(all.filter(pair)),
        ...stories.filter((x): x is Story => Boolean(x)).map(itemsFromStory),
      ];
    }
  return lists;
}

export async function GET(request: Request): Promise<Response> {
  const user = auth(request);
  if (!user) return json({ error: "unauthorized" }, 401);
  waitUntil(touchPresence(user.id).catch((e) => console.error("presence failed", e))); // 🟢 "onlayn" belgisi
  const url = new URL(request.url);
  const action = url.searchParams.get("action");
  if (action === "ver") return json({ v: APP_V });

  if (action === "me") {
    const [prefs, dates, words] = await Promise.all([
      loadPrefs(user.id), activeDates(user.id), countWords(user.id).catch(() => ({ total: 0, due: 0 })),
    ]);
    const today = tashkentDate();
    const set = new Set(dates);
    // 🪙 hamyon: streak muzlatish, 7 kunlik streak mukofoti, duel natijalari
    const sync = await syncWallet(user.id, { active: set, today, name: user.first_name, streakOf: (d) => streak(d, today) }).catch((e) => {
      console.error("coins: sync failed", e); return null;
    });
    const frozen = new Set(sync?.wallet.frozen ?? []);
    const last14 = Array.from({ length: 14 }, (_, i) => {
      const d = tashkentDate(13 - i);
      return { date: d, active: set.has(d), frozen: !set.has(d) && frozen.has(d) };
    });
    const progress = prefs ? await getProgress(user.id, prefs.level).catch(() => null) : null;
    const level = progress
      ? { xp: progress.xp, totals: progress.totals, points: POINTS, reading: progress.reading ?? { right: 0, total: 0 } }
      : null;
    let syllabus = null, exam = null, unlocked = null, weak = null;
    if (prefs) {
      weak = await weakStatus(user.id, prefs.target).then(({ lastNotify: _, ...w }) => w).catch(() => null);
      const sp = await syllabusProgress(user.id, prefs.target, prefs.level).catch(() => ({ total: 0, mastered: 0, learning: 0, seen: 0 }));
      if (progress) {
        exam = examStatus(progress, sp); // sp.learning — "o'rganilmoqda" ham ko'rsatiladi
        unlocked = unlockedLevel(progress, prefs.target, prefs.level);
      }
      const lang = prefs.base === "en" ? "en" : prefs.base;
      syllabus = {
        ...sp, ready: hasWordList(prefs.target, prefs.level),
        grammar: prefs.target === "en" ? GRAMMAR_EN[prefs.level].map((g) => g[lang]) : [],
      };
    }
    return json({
      name: user.first_name ?? "", prefs, streak: sync?.streak ?? streak(dates, today), totalDays: set.size, last14, words, level, syllabus, exam, unlocked, weak,
      wallet: sync ? walletView(sync.wallet) : null, news: sync?.news ?? [],
    });
  }

  if (action === "shop") {
    return json({ items: SHOP, maxFreezes: MAX_FREEZES, earn: EARN, wallet: walletView(await getWallet(user.id)) });
  }

  if (action === "duels") {
    const prefs = await loadPrefs(user.id);
    const online = prefs ? await waitingCount(user.id, prefs.base, prefs.target).catch(() => 0) : 0;
    const runs = await myRuns(user.id, 10);
    const ps = await profiles([...new Set(runs.flatMap((r) => r.plays.map((p) => p.chatId)))]);
    const name = (id: number, n?: string) => (ps.get(id)?.hidden ? null : n ?? null);
    // 👋 ochiq xonam (ilovani yopib qayta ochgan bo'lsam — qaytish uchun)
    const w = await getWaiting(user.id).catch(() => null);
    const room = w?.room && (w.status === "waiting" || w.status === "claimed") && Date.now() - w.seen < ROOM_STALE
      ? { status: "waiting", room: w.room, link: await roomLink(w.room) } : null;
    return json({
      online, room, hidden: Boolean((await getWallet(user.id)).hidden), invOff: await inviteOff(user.id).catch(() => false),
      runs: await Promise.all(runs.map(async (r) => ({
        id: r._id, at: +new Date(r.createdAt), score: r.score, total: r.total, time: r.time, link: await duelLink(r._id),
        plays: r.plays.slice(-10).reverse().map((p) => ({ name: name(p.chatId, p.name), score: p.score, time: p.time, outcome: p.result === "win" ? "lose" : p.result === "lose" ? "win" : "draw", friend: Boolean(p.friend) })),
      }))),
    });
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
    const lists = await practiceLists(user.id, prefs, url.searchParams.get("story"));
    const items = mergeItems(lists);
    return json({ base: prefs.base, target: prefs.target, count: items.length, withSentence: items.filter((x) => x.sentence).length });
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
  waitUntil(touchPresence(user.id).catch((e) => console.error("presence failed", e))); // 🟢 "onlayn" belgisi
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
      ...(body.age === undefined ? (old?.age ? { age: old.age } : {}) : isAge(body.age) ? { age: body.age } : {}),
    };
    // yuqori darajaga faqat imtihon yoki daraja testi bilan
    if (!(await allowLevel(user.id, target, old, prefs.level))) return json({ error: "level_locked" }, 409);
    await savePrefs(user.id, prefs);
    return json({ ok: true, prefs });
  }

  if (body.action === "generate") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    const topic = typeof body.topic === "string" ? body.topic.trim().slice(0, 200) || undefined : undefined;
    // foydalanuvchi ilovada "To'xtatish"ni bossa, so'rov uziladi — AI ham to'xtaydi
    const plan = await storyPlan(user.id, prefs.target, prefs.level).catch(() => ({}));
    const gen = await generateStory(prefs.level, topic, request.signal, prefs.base, prefs.target, { ...plan, age: prefs.age });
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




  // ---------- 🎮 mashq o'yinlari (serverda tekshiriladi) ----------
  if (body.action === "gameStart") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    if (!isGame(body.game)) return json({ error: "bad_request" }, 400);
    const story = typeof body.story === "string" ? body.story : null;
    if (body.game === "dictation") {
      // 💬 eshit va yoz: o'qilgan hikoyalardagi gaplar (darajaga mos uzunlikda; A1 — kartochkalar)
      const st = buildDictation(await dictationSentences(user.id, prefs, story), prefs.level);
      if (!st) return json({ error: "too_few" }, 409);
      const sid = await createSession(user.id, "game", st);
      return json({ sid, game: st.game, mode: st.mode ?? null, target: prefs.target, ...gameView(st) });
    }
    let items: PracticeItem[];
    const savedMode = body.game === "review" && body.mode === "saved";
    if (savedMode) {
      // ⭐ takrorlash vaqti kelgan saqlangan so'zlar — natija takrorlash jadvaliga yoziladi (wordId)
      items = itemsFromWords(await dueWords(user.id, 10), true);
    } else if (body.game === "review") {
      // 🔁 qiyin so'zlar: o'quvchining aniqligiga qarab 6–10 ta eng qiyin so'z
      const ws = await weakStatus(user.id, prefs.target);
      items = (await weakWords(user.id, prefs.target, ws.size)).map((w) => ({ key: w.key, tr: w.tr, src: w.src, hard: 1 }));
    } else items = mergeItems(await practiceLists(user.id, prefs, story));
    // tarjimani top va poyga: so'zlar qo'shimchasiz, lug'at shaklida (turadi → turmoq / wake up)
    if (usesBaseForm(body.game)) items = await toBaseForm(prefs.base, prefs.target, items, baseOptions(body.game));
    // kecha to'g'ri topilgan (o'rganilayotgan) so'zlar mashqda birinchi chiqsin — bugun ham topilsa, o'zlashtiriladi
    const due = await masteryDue(user.id, prefs.target, items.flatMap((x) => (x.lemma ? [x.lemma] : []))).catch(() => new Set<string>());
    if (due.size) items = items.map((x) => (x.lemma && due.has(normLemma(x.lemma)) ? { ...x, due: true } : x));
    const st = buildGame(body.game, items);
    if (!st) return json({ error: "too_few" }, 409);
    if (savedMode) st.mode = "saved";
    const sid = await createSession(user.id, "game", st);
    return json({ sid, game: st.game, mode: st.mode ?? null, target: prefs.target, ...gameView(st) });
  }

  if (body.action === "gameCheck") {
    const s = await loadSession<GameState & { live?: LiveState }>(user.id, "game", body.sid);
    if (!s || s.data.done) return json({ error: "not_found" }, 404);
    if (s.data.live && Date.now() < s.data.live.startAt - 300) return json({ error: "not_started" }, 409); // 3-2-1 tugamagan
    const r = s.data.game === "match" || s.data.game === "listen"
      ? checkChoice(s.data, Number(body.id), Number(body.choice))
      : checkTyped(s.data, Number(body.id), String(body.answer ?? ""));
    if (!r) return json({ error: "bad_request" }, 400);
    // ⚔️ duel: quti ochilgan vaqt (server soati bilan)
    const d = (s.data as GameState & { duel?: DuelState }).duel;
    if (d && "result" in r && r.result !== "wrong") {
      d.goAt ??= Date.now() - 3000;
      d.at[Number(body.id)] = Date.now() - d.goAt;
    }
    // 🟢 jonli duel: vaqt va raqibga ko'rinadigan hisob
    const lv = s.data.live;
    if (lv && "result" in r) {
      if (r.result !== "wrong") lv.at[Number(body.id)] = Date.now() - lv.startAt;
      await updatePlayer(lv.matchId, lv.idx, {
        solved: s.data.solved.filter(Boolean).length, score: s.data.first.filter((x) => x === true).length, seen: Date.now(),
      }).catch((e) => console.error("live: progress failed", e));
    }
    await saveSession(s);
    return json(r);
  }

  if (body.action === "duelStart") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    let run: DuelRun | null = null, friend = false;
    if (body.run !== undefined) {
      // do'st havolasi: aynan shu poygaga qarshi
      run = await getRun(body.run);
      if (!run) return json({ error: "not_found" }, 404);
      if (run.chatId === user.id) return json({ error: "own" }, 409);
      if (run.base !== prefs.base || run.target !== prefs.target) return json({ error: "pair", base: run.base, target: run.target }, 409);
      if (run.plays.some((p) => p.chatId === user.id)) return json({ error: "played" }, 409);
      friend = true;
    } else run = await findRun(user.id, prefs.base, prefs.target, prefs.level);
    let st: GameState | null;
    let opp: DuelState["opp"];
    if (run) {
      st = fixedCar(run.items);
      const p = (await profiles([run.chatId])).get(run.chatId);
      opp = { ...oppView({ ...run, name: p?.hidden ? null : run.name ?? null }), avatar: p?.hidden ? null : p?.equipped?.avatar ?? null, frame: p?.hidden ? null : p?.equipped?.frame ?? null };
    } else {
      // raqib yo'q — 🤖 robot; so'zlar o'quvchining o'z mashq so'zlaridan (keyin bu poyga boshqalarga raqib bo'ladi)
      let items = mergeItems(await practiceLists(user.id, prefs, null));
      items = await toBaseForm(prefs.base, prefs.target, items, baseOptions("car"));
      st = buildGame("car", items);
      if (!st) return json({ error: "too_few" }, 409);
      opp = { ...oppView({ name: null, ...botRun(st.items.length) }), bot: true };
    }
    const duel: DuelState = { runId: run?._id ?? null, friend, opp, goAt: null, at: st.items.map(() => null), base: prefs.base, target: prefs.target, level: prefs.level };
    const sid = await createSession(user.id, "game", { ...st, duel });
    return json({ sid, game: "car", mode: "duel", target: prefs.target, friend, opp, ...gameView(st) });
  }

  // ---------- 🟢 jonli duel ----------
  if (body.action === "liveJoin") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    const meInfo = await liveMe(user);
    // 🟢 bot taklifi orqali keldi — aynan o'sha kutayotgan bilan (darajasi boshqa bo'lsa ham)
    const token = typeof body.invite === "string" && /^[\w-]{8}$/.test(body.invite) ? body.invite : null;
    let opp = token ? await claimInvite(token, user.id, prefs.base, prefs.target) : null;
    const inviteGone = Boolean(token && !opp);
    opp ??= await claimWaiting(user.id, prefs.base, prefs.target, prefs.level);
    if (opp) {
      // kutayotgan bor — uning so'zlari bilan, ikkalasiga bir xil boshlanish vaqti
      const { m, sids } = await startMatch(opp, { chatId: user.id, ...meInfo }, false);
      await setMatched(opp._id, m._id, sids[0]);
      await dropWaiting(user.id).catch(() => {});
      if (opp.invites?.length) waitUntil(closeInvites(opp.base, opp.invites, user.id));
      return json(liveMatched(m, 1, sids[1], prefs.target, fixedCar(opp.items)));
    }
    // hech kim yo'q — o'z so'zlari bilan navbatga
    const items = await liveItems(user.id, prefs);
    if (!items) return json({ error: "too_few" }, 409);
    const invite = newRunId();
    await putWaiting({ _id: user.id, base: prefs.base, target: prefs.target, level: prefs.level, ...meInfo, items, seen: Date.now(), joinedAt: Date.now(), invite });
    // 🟢 hozir onlayn o'quvchilarga bot orqali taklif (qayta ulanishda — yo'q)
    const invitees = body.again === true ? [] : await pickInvitees(user.id, prefs.base, prefs.target, busyIds).catch((e) => { console.error("invite: pick failed", e); return [] as number[]; });
    if (invitees.length) waitUntil(sendInvites(user.id, meInfo.name, prefs.base, invite, invitees));
    return json({
      status: "waiting", online: await waitingCount(user.id, prefs.base, prefs.target),
      ...(invitees.length ? { invited: invitees.length } : {}), ...(inviteGone ? { inviteGone: true } : {}),
    });
  }

  // 👋 do'st bilan jonli: xona ochish (umumiy navbatda ko'rinmaydi)
  if (body.action === "roomCreate") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    return json(await openRoom(user, prefs));
  }

  // do'st havola yoki kod bilan kirdi
  if (body.action === "roomJoin") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    const code = normRoom(body.room);
    if (!code) return json({ error: "room_gone" }, 404);
    return roomJoinRes(user, prefs, code);
  }

  if (body.action === "roomPoll") {
    const code = normRoom(body.room);
    const w = code ? await getRoom(code) : null;
    if (!code || !w || w.guest?.chatId !== user.id) return json({ status: "gone" });
    if (w.status === "matched" && w.matchId && w.guest.sid) {
      const [m, ss] = await Promise.all([getMatch(w.matchId), loadSession<GameState>(user.id, "game", w.guest.sid)]);
      if (!m || !ss) return json({ status: "gone" });
      return json(liveMatched(m, 1, w.guest.sid, w.target, ss.data));
    }
    const now = Date.now();
    await touchGuest(code, user.id, now);
    w.guest.seen = now;
    const started = await tryStartRoom(w, now);
    if (started) return json(liveMatched(started.m, 1, started.sids[1], w.target, fixedCar(w.items)));
    return json(lobby(w, now));
  }

  if (body.action === "roomLeave") {
    const code = normRoom(body.room);
    if (code) await releaseRoom(code, user.id);
    return json({ ok: true });
  }

  // "Yana" (shu do'st bilan): birinchi bosgan xona ochadi, ikkinchisi o'sha xonaga kiradi
  if (body.action === "rematch") {
    const s = await loadSession<GameState & { live?: LiveState }>(user.id, "game", body.sid);
    const lv = s?.data.live;
    const m = lv ? await getMatch(lv.matchId) : null;
    if (!lv || !m || !m.friend) return json({ error: "not_found" }, 404);
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    const code = newRoomCode();
    if (await claimRematch(m._id, code)) {
      // so'zlar — meniki; kam bo'lsa — oldingi poyganing so'zlari (boshqa tartibda)
      const prev = [...s!.data.items].sort(() => Math.random() - 0.5)
        .map((x) => ({ tr: x.tr, src: x.src, ...(x.lemma ? { lemma: x.lemma } : {}), ...(x.base ? { base: x.base } : {}) }));
      const r = await openRoom(user, prefs, code, m._id, prev);
      return json({ ...r, rematch: true, opp: { name: m.players[1 - lv.idx].name } });
    }
    const m2 = await getMatch(m._id);
    if (!m2?.rematch) return json({ error: "room_gone" }, 404);
    // do'stim "Yana"ni hozirgina bosgan — xonasi hali tayyorlanmoqda (so'zlar), ilova bir oz kutib qayta kiradi
    if (!(await getRoom(m2.rematch))) return json({ status: "pending", room: m2.rematch });
    return roomJoinRes(user, prefs, m2.rematch);
  }

  if (body.action === "livePoll") {
    const w = await getWaiting(user.id);
    if (!w) return json({ status: "gone" });
    if (w.status === "matched" && w.matchId && w.sid) {
      const [m, ss] = await Promise.all([getMatch(w.matchId), loadSession<GameState>(user.id, "game", w.sid)]);
      if (!w.room) await dropWaiting(user.id); // xonani do'st ham o'qishi kerak — o'zi eskiradi
      if (!m || !ss) return json({ status: "gone" });
      return json(liveMatched(m, 0, w.sid, w.target, ss.data));
    }
    const now = Date.now();
    await touchWaiting(user.id, now);
    if (w.room) {
      // 👋 xona: do'st kirgan va u ham shu yerda bo'lsa — poyga
      w.seen = now;
      const started = await tryStartRoom(w, now);
      if (started) return json(liveMatched(started.m, 0, started.sids[0], w.target, fixedCar(w.items)));
      return json({ status: "waiting", room: w.room, guest: w.guest && w.status !== "waiting" ? { name: w.guest.name } : null });
    }
    return json({ status: "waiting", online: await waitingCount(user.id, w.base, w.target) });
  }

  if (body.action === "liveLeave") {
    const w = await getWaiting(user.id).catch(() => null);
    await leaveWaiting(user.id);
    if (w && !w.room && w.status === "waiting" && w.invites?.length) waitUntil(closeInvites(w.base, w.invites));
    return json({ ok: true });
  }

  if (body.action === "inviteOff") {
    await setInviteOff(user.id, body.off === true);
    return json({ ok: true, off: body.off === true });
  }

  if (body.action === "liveState" || body.action === "liveResult") {
    const s = await loadSession<GameState & { live?: LiveState }>(user.id, "game", body.sid);
    const lv = s?.data.live;
    if (!s || !lv) return json({ error: "not_found" }, 404);
    await updatePlayer(lv.matchId, lv.idx, { seen: Date.now() });
    const m = await getMatch(lv.matchId);
    if (!m) return json({ error: "not_found" }, 404);
    if (body.action === "liveState") return json({ opp: oppLive(m, lv.idx), now: Date.now() });
    return json(await liveOutcome(user.id, m, lv.idx));
  }

  if (body.action === "duelGo") {
    const s = await loadSession<GameState & { duel?: DuelState }>(user.id, "game", body.sid);
    if (!s?.data.duel) return json({ error: "not_found" }, 404);
    s.data.duel.goAt ??= Date.now();
    await saveSession(s);
    return json({ ok: true });
  }

  if (body.action === "gameEnd") {
    const s = await loadSession<GameState>(user.id, "game", body.sid);
    if (!s) return json({ error: "not_found" }, 404);
    const st = s.data as GameState & { duel?: DuelState; duelOut?: unknown; live?: LiveState };
    if (st.result) return json({ ...st.result, xp: 0, levelUp: null, duel: st.duelOut ?? null }); // ikkinchi marta ball berilmaydi
    const result = finishGame(st);
    st.done = true; st.result = result;
    await saveSession(s);
    // saqlangan so'zlar — takrorlash jadvaliga (faqat javob berilganlari)
    await Promise.all(st.items.map((it, i) =>
      it.wordId && st.first[i] !== null ? reviewWord(user.id, it.wordId, st.first[i] === true).catch(() => null) : null));
    void markActive(user.id).catch(() => {});
    const prefs = await loadPrefs(user.id);
    // so'zlarni o'zlashtirish: faqat birinchi urinish; o'zi yozgan javob (to'ldirish, poyga) alohida belgilanadi
    if (prefs) {
      const res = st.items.flatMap((it, i) => it.lemma && st.first[i] !== null
        ? [{ lemma: it.lemma, ok: st.first[i] === true, typed: st.game !== "match" && st.game !== "listen" }] : []);
      await recordResults(user.id, prefs.target, res).catch((e) => console.error("vocab: record failed", e));
      // 🔁 qiyin so'zlar: xato topilganlari ro'yxatga, ikki xil kunda to'g'ri topilganlari — ro'yxatdan chiqadi
      const weak = st.items.flatMap((it, i) => st.first[i] !== null
        ? [{ tr: it.base?.tr ?? it.tr, src: it.base?.src ?? it.src, ok: st.first[i] === true }] : []);
      if (st.game !== "dictation") await recordWeak(user.id, prefs.target, weak, { review: st.game === "review" && st.mode !== "saved" }).catch((e) => console.error("weak: record failed", e));
    }
    let xp = 0, levelUp = null;
    if (prefs && result.score > 0) {
      const r = await addProgress(user.id, prefs.level, st.game, result.score);
      if (r) {
        xp = result.score * POINTS[st.game];
        levelUp = r.levelUp;
        if (levelUp) await savePrefs(user.id, { ...prefs, level: levelUp });
      }
    }
    // ⚔️ duel natijasi: kim yutdi; poyga yozib olinadi (raqibga natija, keyingi o'quvchilarga — raqib)
    let duel = null;
    const dr = duelResult(st, result.score);
    if (st.duel && dr) {
      const d = st.duel;
      const times = d.at.filter((x): x is number => x !== null).sort((a, b) => a - b);
      let mine: string | null = null;
      if (result.score >= 1 && times.length === st.items.length) {
        mine = newRunId();
        await saveRun({
          _id: mine, chatId: user.id, name: (user.first_name ?? "").slice(0, 32) || undefined, base: d.base, target: d.target, level: d.level,
          items: st.items.map((x) => ({ tr: x.tr, src: x.src, ...(x.lemma ? { lemma: x.lemma } : {}), ...(x.base ? { base: x.base } : {}) })),
          score: dr.score, total: st.items.length, time: dr.time, times, createdAt: new Date(), plays: [],
          ...(d.runId ? { copyOf: d.runId } : {}),
        }).catch((e) => { console.error("duel: save failed", e); mine = null; });
      }
      if (d.runId) {
        await addPlay(d.runId, { chatId: user.id, name: (user.first_name ?? "").slice(0, 32) || undefined, score: dr.score, time: dr.time, result: dr.outcome, at: new Date(), ...(d.friend ? { friend: true } : {}) })
          .catch((e) => console.error("duel: play failed", e));
      }
      duel = { outcome: dr.outcome, me: { score: dr.score, time: dr.time }, opp: d.opp, total: st.items.length, runId: mine, link: mine ? await duelLink(mine) : null };
      st.duelOut = duel;
      await saveSession(s);
    }
    // 🟢 jonli duel: o'z natijam yoziladi; raqib ham tugatgan bo'lsa — darhol natija (aks holda ilova liveResult'ni so'raydi)
    if (st.live) {
      const lv = st.live;
      const time = Math.max(0, ...lv.at.map((x) => x ?? 0));
      await updatePlayer(lv.matchId, lv.idx, { done: { score: result.score, time }, solved: st.items.length, score: result.score, seen: Date.now() });
      const m = await getMatch(lv.matchId);
      const live = m ? await liveOutcome(user.id, m, lv.idx) : null;
      return json({ ...result, xp, levelUp, coins: live?.coins ?? null, live });
    }
    // 🪙 tanga (balldan alohida, kunlik chegara bilan)
    const coins = await (duel ? earnDuel(user.id, duel.outcome, result.score) : earnGame(user.id, st.game, result.score))
      .catch((e) => { console.error("coins: game failed", e); return null; });
    return json({ ...result, xp, levelUp, coins, duel });
  }

  if (body.action === "storyDone") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    const story = typeof body.storyId === "string" ? await getStory(body.storyId) : null;
    if (!story) return json({ error: "not_found" }, 404);
    const r = await addProgress(user.id, prefs.level, "story", 1, story.id);
    if (r) {
      const lemmas = story.segments.flatMap((s) => (s.rank > 0 && s.lm ? [s.lm] : []));
      await markSeen(user.id, story.target ?? prefs.target, lemmas).catch((e) => console.error("vocab: seen failed", e));
    }
    if (!r) return json({ ok: true, xp: 0, levelUp: null, coins: null });
    if (r.levelUp) await savePrefs(user.id, { ...prefs, level: r.levelUp });
    const coins = await earnStory(user.id, "story").catch((e) => { console.error("coins: story failed", e); return null; });
    return json({ ok: true, xp: POINTS.story, levelUp: r.levelUp, coins });
  }

  // ---------- 🧠 tushunish savollari (hikoya oxirigacha o'qilgandan keyin) ----------
  if (body.action === "quizStart") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    const story = typeof body.storyId === "string" ? await getStory(body.storyId) : null;
    if (!story) return json({ error: "not_found" }, 404);
    const progress = await getProgress(user.id, prefs.level);
    // avval hikoyani oxirigacha o'qish kerak
    if (!progress.stories?.includes(story.id)) return json({ error: "not_read" }, 409);
    const quiz = await getQuiz(story);
    if (!quiz) return json({ error: "no_quiz" }, 409);
    // statistika bo'yicha yomon chiqqan savollar berilmaydi
    const drop = new Set<number>();
    if (quiz.source === "ai") {
      const keys = quiz.questions.map((_, i) => quizKey(story.id, i));
      const bad = await badKeys(keys, 0.2);
      keys.forEach((k, i) => bad.has(k) && drop.add(i));
    }
    const st = startQuiz(quiz, drop);
    const sid = await createSession(user.id, "quiz", st);
    return json({
      sid, source: quiz.source, sentences: story.sentences ?? [], qs: quizView(st),
      counted: !progress.quizzes?.includes(story.id), // qayta yechilsa ball berilmaydi
    });
  }

  if (body.action === "quizAnswer") {
    const s = await loadSession<QuizState>(user.id, "quiz", body.sid);
    if (!s) return json({ error: "not_found" }, 404);
    const r = answerQuiz(s.data, Number(body.id), Number(body.choice));
    if (!r) return json({ error: "bad_request" }, 400);
    await saveSession(s);
    return json(r);
  }

  if (body.action === "quizEnd") {
    const s = await loadSession<QuizState>(user.id, "quiz", body.sid);
    if (!s) return json({ error: "not_found" }, 404);
    const st = s.data;
    if (st.result) return json({ ...st.result, xp: 0, levelUp: null });
    const result = finishQuiz(st);
    st.done = true; st.result = result;
    await saveSession(s);
    const prefs = await loadPrefs(user.id);
    let xp = 0, levelUp = null, coins = null;
    if (prefs) {
      const r = await addProgress(user.id, prefs.level, "quiz", result.score, st.storyId, result.total);
      if (r && result.score > 0) coins = await earnStory(user.id, "quiz").catch(() => null);
      // savollar statistikasi — faqat birinchi urinish va faqat saqlanadigan savollar
      if (r && st.source === "ai") {
        const items = st.questions.flatMap((q, i) => st.first[i] === null || q.oi === undefined ? []
          : [{ key: quizKey(st.storyId, q.oi), kind: "quiz", label: q.q, correct: st.first[i] === true }]);
        await recordItems(withRest(items)).catch((e) => console.error("itemstats: quiz failed", e));
      }
      if (r) {
        xp = result.score * POINTS.quiz;
        levelUp = r.levelUp;
        if (levelUp) await savePrefs(user.id, { ...prefs, level: levelUp });
      }
    }
    void markActive(user.id).catch(() => {});
    return json({ ...result, xp, levelUp, coins });
  }

  // ---------- 🛍 do'kon ----------
  if (body.action === "buy" || body.action === "equip") {
    const r = body.action === "buy" ? await buy(user.id, body.item) : await equip(user.id, body.item);
    if ("error" in r) return json({ error: r.error }, 409);
    return json({ ok: true, wallet: walletView(r.wallet) });
  }

  // duelda ismimni yashirish ("leagueHide" — eski ilova versiyasi uchun)
  if (body.action === "hideName" || body.action === "leagueHide") {
    await setHidden(user.id, body.hidden === true);
    return json({ ok: true, hidden: body.hidden === true });
  }

  // ---------- 🎓 daraja imtihoni ----------
  if (body.action === "examStart") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    let progress = await getProgress(user.id, prefs.level);
    // boshlangan imtihon bo'lsa — o'sha davom etadi (qayta boshlab, boshqa savollar olib bo'lmaydi)
    if (progress.examSid) {
      const old = await loadSession<ExamState>(user.id, "exam", progress.examSid);
      if (old && !old.data.done && Date.now() < old.data.deadline) {
        return json({ sid: old._id, minutes: EXAM.minutes, resumed: true, answered: old.data.answers.map((a) => a !== null), ...examView(old.data) });
      }
    }
    const sp = await syllabusProgress(user.id, prefs.target, prefs.level).catch(() => ({ total: 0, mastered: 0 }));
    const status = examStatus(progress, sp);
    if (!status.ready) return json({ error: "not_ready", status }, 409);
    if (status.retakeAt) return json({ error: "cooldown", status }, 409);
    if (progress.examLock && Date.now() - new Date(progress.examLock).getTime() < 90_000) return json({ error: "preparing" }, 409);
    progress.examLock = new Date();
    await saveProgress(progress);
    const paper = await makeExam(prefs.level, prefs.base, prefs.target).catch((e) => { console.error("exam: make failed", e); return null; });
    progress = await getProgress(user.id, prefs.level);
    progress.examLock = null;
    if (!paper) { await saveProgress(progress); return json({ error: "busy" }, 503); } // AI band — urinish hisoblanmaydi
    const st = startExam(paper);
    const sid = await createSession(user.id, "exam", st);
    progress.examAt = new Date(st.startedAt); // urinish shu yerda hisoblanadi
    progress.examSid = sid;
    await saveProgress(progress);
    void markActive(user.id).catch(() => {});
    return json({ sid, minutes: EXAM.minutes, answered: st.answers.map(() => false), ...examView(st) });
  }

  if (body.action === "examAnswer") {
    const s = await loadSession<ExamState>(user.id, "exam", body.sid);
    if (!s || s.data.done) return json({ error: "not_found" }, 404);
    const r = answerExam(s.data, Number(body.id), Number(body.choice));
    if (!r) return json({ error: "bad_request" }, 400);
    if (r === "time_up") return json({ error: "time_up" }, 409);
    await saveSession(s);
    return json({ ok: true });
  }

  if (body.action === "examFinish") {
    const s = await loadSession<ExamState>(user.id, "exam", body.sid);
    if (!s) return json({ error: "not_found" }, 404);
    const st = s.data;
    if (st.result) return json({ ...st.result, level: st.level, levelUp: null });
    const result = finishExam(st);
    st.done = true; st.result = result;
    await saveSession(s);
    // bo'limlar statistikasi (savollar har safar yangi — shuning uchun daraja va bo'lim bo'yicha jamlanadi)
    const exItems = st.questions.map((q, i) => ({
      key: `exam:${st.target}:${st.level}:${q.section}`, kind: "exam", label: `${st.target} ${st.level} ${q.section}`, correct: st.answers[i] === q.answer,
    }));
    await recordItems(withRest(exItems)).catch((e) => console.error("itemstats: exam failed", e));
    const prefs = await loadPrefs(user.id);
    let levelUp = null;
    if (prefs) {
      const p = await getProgress(user.id, prefs.level);
      p.lastExam = { level: st.level, passed: result.passed, at: new Date(), sections: result.sections };
      if (result.passed) { p.examAt = null; p.examSid = null; } // o'tdi — yangi darajada kutish yo'q
      await saveProgress(p);
      const next = result.passed && prefs.level === st.level && prefs.target === st.target ? nextLevelOf(st.level) : null;
      if (next) {
        levelUp = next;
        await savePrefs(user.id, { ...prefs, level: next });
        await setUnlocked(user.id, prefs.target, next, next);
      }
    }
    return json({ ...result, level: st.level, levelUp, retakeAt: result.passed ? null : st.startedAt + EXAM.cooldownH * 3600_000 });
  }

  // ---------- 🧪 daraja testi (javoblar serverda) ----------
  if (body.action === "testStart") {
    const prefs = await loadPrefs(user.id);
    if (!prefs) return json({ error: "no_prefs" }, 409);
    // o'qishni boshlagan foydalanuvchi testni haftada bir marta topshiradi (omadga qayta-qayta urinib bo'lmasin)
    const pr = await getProgress(user.id, prefs.level);
    const lastTest = pr.testAt ? new Date(pr.testAt).getTime() : 0;
    if ((pr.stories?.length ?? 0) > 0 && Date.now() - lastTest < TEST_COOLDOWN) {
      return json({ error: "test_cooldown", retakeAt: lastTest + TEST_COOLDOWN }, 409);
    }
    const test = await makeTest(prefs.base, prefs.target);
    if (!test) return json({ error: "busy" }, 503);
    if (test.source === "bank") {
      // tayyor to'plamda statistika bo'yicha yomon chiqqan savollar chetlatiladi
      test.questions = withoutBad(test.questions, await badKeys(test.questions.map(bankKey), 0.15));
    }
    const st = startTest(test.questions);
    const q = nextQuestion(st);
    const sid = await createSession(user.id, "test", st);
    pr.testAt = new Date();
    await saveProgress(pr);
    return json({ sid, source: test.source, timeLimit: TIME_LIMIT, ...q });
  }

  if (body.action === "testNext" || body.action === "testAnswer" || body.action === "testFinish") {
    const s = await loadSession<TestState>(user.id, "test", body.sid);
    if (!s) return json({ error: "not_found" }, 404);
    if (body.action === "testNext") {
      const q = nextQuestion(s.data);
      await saveSession(s);
      return json(q);
    }
    if (body.action === "testAnswer") {
      const r = answerQuestion(s.data, body.qi, body.choice);
      if (!r) return json({ error: "bad_request" }, 400);
      await saveSession(s);
      return json(r);
    }
    const already = Boolean(s.data.result);
    const r = finishTest(s.data);
    if (!r) return json({ error: "not_done" }, 409);
    if (!already) {
      await saveSession(s);
      // tayyor to'plam savollari statistikasi ("qolgan ball" o'rniga — aniqlangan qobiliyat, 0..1)
      const theta = estimate(s.data.responses).theta;
      const rest = Math.min(1, Math.max(0, (theta + 1) / 6));
      const items = s.data.responses.flatMap((x) => {
        const q = s.data.questions[x.qi];
        return q && isBankQuestion(q) ? [{ key: bankKey(q), kind: "test", label: `${q.level}: ${q.question}`, correct: x.correct, rest }] : [];
      });
      await recordItems(items).catch((e) => console.error("itemstats: test failed", e));
      const prefs = await loadPrefs(user.id);
      if (prefs) {
        await savePrefs(user.id, { ...prefs, level: r.level });
        await setUnlocked(user.id, prefs.target, r.level, r.level);
      }
      void markActive(user.id).catch(() => {});
    }
    return json({ ok: true, ...r });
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

/** Raqibga ko'rinadigan o'zim (ismini yashirgan bo'lsa — ismsiz). */
async function liveMe(user: { id: number; first_name?: string }) {
  const w = await getWallet(user.id);
  return { name: w.hidden ? null : (user.first_name ?? "").slice(0, 32) || null, avatar: w.hidden ? null : w.equipped.avatar ?? null, frame: w.hidden ? null : w.equipped.frame ?? null };
}

/** Jonli poyga uchun so'zlar (o'zimniki, lug'at shaklida). */
async function liveItems(chatId: number, prefs: Prefs): Promise<LiveWait["items"] | null> {
  let items = mergeItems(await practiceLists(chatId, prefs, null));
  items = await toBaseForm(prefs.base, prefs.target, items, baseOptions("car"));
  const st = buildGame("car", items);
  if (!st) return null;
  return st.items.map((x) => ({ tr: x.tr, src: x.src, ...(x.lemma ? { lemma: x.lemma } : {}), ...(x.base ? { base: x.base } : {}) }));
}

type LivePerson = { chatId: number; name: string | null; avatar: string | null; frame: string | null };

/** Poyga yaratish: birinchi o'yinchi (kutgan) so'zlari bilan, ikkalasiga bir xil boshlanish vaqti. */
async function startMatch(host: LiveWait, guest: LivePerson, friend: boolean): Promise<{ m: LiveMatch; sids: [string, string] }> {
  const now = Date.now(), matchId = newMatchId(), startAt = now + START_DELAY;
  const mk = (idx: 0 | 1) => { const st = fixedCar(host.items); return { ...st, live: { matchId, idx, startAt, at: st.items.map(() => null) } as LiveState }; };
  const sids = await Promise.all([createSession(host._id, "game", mk(0)), createSession(guest.chatId, "game", mk(1))]) as [string, string];
  const base = { solved: 0, score: 0, seen: now };
  const m: Omit<LiveMatch, "expireAt"> = {
    _id: matchId, base: host.base, target: host.target, level: host.level, total: host.items.length, startAt,
    players: [{ chatId: host._id, name: host.name, avatar: host.avatar, frame: host.frame, sid: sids[0], ...base },
      { chatId: guest.chatId, name: guest.name, avatar: guest.avatar, frame: guest.frame, sid: sids[1], ...base }],
    ...(friend ? { friend: true } : {}),
  };
  await saveMatch(m);
  return { m: m as LiveMatch, sids };
}

/** 👋 Xona tayyor bo'lsa (ikkalasi ham shu yerda) — poygani boshlaydi; bir vaqtda ikki so'rov kelsa, faqat bittasi yaratadi. */
async function tryStartRoom(w: LiveWait, now: number) {
  if (!roomReady(w, now) || !(await transition(w._id, "claimed", "starting"))) return null;
  const r = await startMatch(w, w.guest!, true);
  await setRoomMatched(w._id, r.m._id, r.sids[0], r.sids[1]);
  return r;
}

/** Xona ochish: o'z so'zlarim bilan; havola — do'stga yuborish uchun. */
async function openRoom(user: { id: number; first_name?: string }, prefs: Prefs, code = newRoomCode(), rematchOf?: string, fallback?: LiveWait["items"]) {
  const items = (await liveItems(user.id, prefs)) ?? fallback ?? null;
  if (!items) return { error: "too_few" };
  const now = Date.now();
  await putWaiting({
    _id: user.id, base: prefs.base, target: prefs.target, level: prefs.level, ...(await liveMe(user)), items, seen: now, joinedAt: now,
    room: code, guest: null, ...(rematchOf ? { rematchOf } : {}),
  });
  return { status: "waiting" as const, room: code, link: await roomLink(code) };
}

/** Do'st xonaga kiradi: tillar bir xil bo'lishi kerak (so'zlar egasiniki); ikkalasi ham shu yerda bo'lsa — darhol poyga. */
async function roomJoinRes(user: { id: number; first_name?: string }, prefs: Prefs, code: string): Promise<Response> {
  const w0 = await getRoom(code);
  if (!w0) return json({ error: "room_gone" }, 404);
  if (w0._id === user.id) return json({ error: "own" }, 409);
  // allaqachon shu xonadaman (ilova qayta ochildi)
  if (w0.guest?.chatId === user.id) {
    if (w0.status === "matched" && w0.matchId && w0.guest.sid) {
      const [m, ss] = await Promise.all([getMatch(w0.matchId), loadSession<GameState>(user.id, "game", w0.guest.sid)]);
      if (m && ss) return json(liveMatched(m, 1, w0.guest.sid, w0.target, ss.data));
      return json({ error: "room_gone" }, 404);
    }
    return json(lobby(w0, Date.now()));
  }
  if (w0.base !== prefs.base || w0.target !== prefs.target) {
    return json({ error: "room_lang", base: w0.base, target: w0.target }, 409);
  }
  const now = Date.now();
  const w = await claimRoom(code, { chatId: user.id, ...(await liveMe(user)), seen: now }, now);
  if (!w) return json({ error: w0.status === "waiting" ? "room_gone" : "room_busy" }, 409);
  const started = await tryStartRoom(w, now);
  if (started) return json(liveMatched(started.m, 1, started.sids[1], w.target, fixedCar(w.items)));
  return json(lobby(w, now));
}

/** Do'st kutmoqda: xona egasi hozir ilovada emas (do'stini chaqirish uchun Telegram'ga chiqqan). */
const lobby = (w: LiveWait, now: number) => ({
  status: "lobby" as const, room: w.room, host: { name: w.name, avatar: w.avatar, frame: w.frame }, away: now - w.seen > ROOM_FRESH,
});

async function roomLink(code: string): Promise<string | null> {
  const u = await botUsername().catch(() => null);
  return u ? `https://t.me/${u}?start=live_${code}` : null;
}

/** Jonli duel juftlandi: ilovaga savollar (javobsiz), boshlanish vaqti va raqib. */
function liveMatched(m: LiveMatch, idx: 0 | 1, sid: string, target: string, st: GameState) {
  const op = m.players[1 - idx];
  return {
    status: "matched", sid, game: "car", mode: "live", target, ...gameView(st),
    live: { matchId: m._id, startAt: m.startAt, now: Date.now(), total: m.total, friend: Boolean(m.friend), opp: { name: op.name, avatar: op.avatar, frame: op.frame } },
  };
}

/** Jonli duel natijasi (aniq bo'lsa — tanga bir marta beriladi). */
async function liveOutcome(chatId: number, m: LiveMatch, idx: 0 | 1) {
  const res = resolve(m, idx);
  if (!res) return { status: "pending" as const, opp: oppLive(m, idx) };
  const me = m.players[idx], op = m.players[1 - idx];
  const coins = (await claimPay(m._id, idx))
    ? await earnDuel(chatId, res.outcome, me.done!.score, undefined, LIVE_COINS, m.friend ? op.chatId : undefined).catch(() => null) : null;
  return {
    status: "done" as const, outcome: res.outcome, forfeit: res.forfeit, total: m.total, coins, friend: Boolean(m.friend),
    me: me.done!, opp: { name: op.name, avatar: op.avatar, frame: op.frame, score: op.done?.score ?? op.score, time: op.done?.time ?? null, done: Boolean(op.done) },
  };
}

/** 🟢 Onlayn o'quvchilarga "raqib kutyapti" xabari; yuborilgan xabarlar kutish yozuviga yoziladi (keyin yopish uchun). */
async function sendInvites(host: number, name: string | null, base: Lang, token: string, ids: number[]): Promise<void> {
  const tx = t(base);
  const url = appLink({ live: token });
  if (!url) return;
  const kb = [[{ text: tx.btnDuelCall, web_app: { url } }], [{ text: tx.btnInviteOff, callback_data: "io" }]];
  const sent = (await Promise.all(ids.map(async (c) => {
    const r = await tg.send(c, tx.duelCall(name), kb).catch(() => null);
    return typeof r?.message_id === "number" ? { c, m: r.message_id as number } : null;
  }))).filter((x): x is { c: number; m: number } => Boolean(x));
  if (!sent.length) return;
  // kutish shu orada tugagan bo'lsa — xabarlarni darhol yopamiz
  if (!(await setInvites(host, token, sent).catch(() => false))) await closeInvites(base, sent);
}

/** Taklif endi kerak emas (raqib topildi yoki egasi chiqib ketdi) — xabarni "yopildi" deb o'zgartiramiz. */
async function closeInvites(base: Lang, invites: { c: number; m: number }[], except?: number): Promise<void> {
  const text = t(base).inviteOver;
  await Promise.all(invites.filter((i) => i.c !== except).map((i) => tg.edit(i.c, i.m, text).catch(() => null)));
}
