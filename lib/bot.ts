import { generateStory, hasAgent } from "./agent.js";
import { storyPlan } from "./vocab.js";
import { allowLevel } from "./progress.js";
import { addHistory } from "./history.js";
import { CONTINUE_BTN, FLAG, NATIVE, chooseLangsText, chooseMainText, levelLabel, t } from "./i18n.js";
import { offlineStory, randomOfflineStory } from "./offline.js";
import { rankedCount, renderStory, stageCount } from "./render.js";
import {
  isCancelled, loadPrefs, loadStory, markActive, markCancelled, newId, savePrefs, saveStory,
} from "./store.js";
import { appLink, tg, type Keyboard } from "./telegram.js";
import { getRun } from "./duel.js";
import { setPendingDuel } from "./coins.js";
import { getRoom } from "./live.js";
import { setInviteOff, touchPresence } from "./invite.js";
import {
  DEFAULT_STEP, LANGS, LEVELS, STEPS, isLang, isLevel, parseStep,
  type Lang, type Level, type Prefs, type Story,
} from "./types.js";

/*
 * Tugmalar (callback_data):
 *   g:<tillar>          tilni belgilash/olib tashlash (masalan g:uzru)
 *   b:<2 til>           davom etish -> asosiy tilni so'rash
 *   p:<asosiy><ikkinchi> asosiy til tanlandi (masalan p:ruen)
 *   l:<LVL>             daraja        s:<LVL>:<n>   so'z soni
 *   r:<LVL>:<n>         tasodifiy mavzu    m:<LVL>:<n>  mavzuni o'zi yozadi
 *   x:<LVL>:<n>         to'xtatish         t:<LVL>:<n>  mavzu bo'yicha qayta urinish
 *   w:<LVL>:<id>:<n>    yangi hikoya       n:<id>:<bosqich>:<LVL>:<n>  keyingi bosqich
 *   d:<id>:<bosqich>:<LVL>:<n>:<0|1>  lug'at    c  daraja    k:<LVL>  so'z soni    L  til
 *   io                  🔕 jonli duel takliflarini o'chirish
 */

const DEFAULT_LEVEL: Level = "A2";
const DEFAULT_PREFS: Prefs = { level: DEFAULT_LEVEL, step: DEFAULT_STEP, base: "uz", target: "en" };

// ---------------- klaviaturalar ----------------

function langPickKeyboard(selected: Lang[]): Keyboard {
  const toggle = (l: Lang) => {
    const next = selected.includes(l) ? selected.filter((x) => x !== l) : [...selected, l].slice(-2);
    return `g:${next.join("")}`;
  };
  const rows: Keyboard = LANGS.map((l) => [
    { text: `${selected.includes(l) ? "✅" : "▫️"} ${FLAG[l]} ${NATIVE[l]}`, callback_data: toggle(l) },
  ]);
  if (selected.length === 2) rows.push([{ text: CONTINUE_BTN, callback_data: `b:${selected.join("")}` }]);
  return rows;
}

function mainPickKeyboard(a: Lang, b: Lang): Keyboard {
  return [
    [{ text: `${FLAG[a]} ${NATIVE[a]}`, callback_data: `p:${a}${b}` }],
    [{ text: `${FLAG[b]} ${NATIVE[b]}`, callback_data: `p:${b}${a}` }],
  ];
}

function levelKeyboard(ui: Lang): Keyboard {
  const test = appLink({ test: 1 });
  return [
    ...LEVELS.map((l) => [{ text: levelLabel(ui, l), callback_data: `l:${l}` }]),
    [{ text: t(ui).dontKnow, callback_data: "l:A1" }],
    ...(test ? [[{ text: t(ui).btnTest, web_app: { url: test } }]] : []),
  ];
}

function stepKeyboard(level: Level, ui: Lang): Keyboard {
  const label = (n: number) => (n === 20 ? `🚀 ${t(ui).words(n)}` : n === DEFAULT_STEP ? `${t(ui).words(n)} ⭐` : t(ui).words(n));
  return [
    STEPS.slice(0, 3).map((n) => ({ text: label(n), callback_data: `s:${level}:${n}` })),
    STEPS.slice(3).map((n) => ({ text: label(n), callback_data: `s:${level}:${n}` })),
  ];
}

function topicKeyboard(level: Level, step: number, ui: Lang): Keyboard {
  return [
    [{ text: t(ui).btnRandom, callback_data: `r:${level}:${step}` }],
    [{ text: t(ui).btnWrite, callback_data: `m:${level}:${step}` }],
  ];
}

function storyKeyboard(story: Story, stage: number, step: number, showDict = false): Keyboard {
  const tx = t(story.base ?? "uz");
  const stages = stageCount(rankedCount(story.segments), step);
  const rows: Keyboard = [];
  if (stage < stages) {
    rows.push([
      { text: tx.btnNext, callback_data: `n:${story.id}:${stage + 1}:${story.level}:${step}` },
      { text: tx.btnNew, callback_data: `w:${story.level}:${story.id}:${step}` },
    ]);
  } else {
    rows.push([{ text: tx.btnNewStory, callback_data: `w:${story.level}:${story.id}:${step}` }]);
    // hikoya tugadi: ilovada mini-o'yin
    const gameUrl = appLink({ story: story.id, game: 1 });
    if (gameUrl) rows.push([{ text: tx.btnPractice, web_app: { url: gameUrl } }]);
  }
  const dictBtn = {
    text: showDict ? tx.btnCloseDict : tx.btnDict,
    callback_data: `d:${story.id}:${stage}:${story.level}:${step}:${showDict ? 0 : 1}`,
  };
  const app = appLink({ story: story.id, stage, step, level: story.level });
  rows.push(app ? [dictBtn, { text: tx.btnOpenApp, web_app: { url: app } }] : [dictBtn]);
  rows.push([
    { text: tx.btnLevel(story.level), callback_data: "c" },
    { text: tx.btnWords(step), callback_data: `k:${story.level}` },
    { text: tx.btnLang, callback_data: "L" },
  ]);
  return rows;
}

// ---------------- hikoya yaratish ----------------

/** AI band bo'lib yozilmay qolgan mavzu ("🔁 Qayta urinish" tugmasi uchun). */
const pendingTopic = new Map<number, string>();
/** Har bir foydalanuvchi oxirgi o'qigan hikoyalari (takrorlanmasligi uchun). */
const recent = new Map<number, string[]>();
function remember(chatId: number, id: string) {
  const list = (recent.get(chatId) ?? []).filter((x) => x !== id);
  list.push(id);
  recent.set(chatId, list.slice(-20));
}
/** Hozir yozilayotgan hikoyalar (shu serverda) — "To'xtatish" ularni darhol uzadi. */
const running = new Map<string, AbortController>();

/** Tayyor (oflayn) hikoyalar faqat o'zbekcha -> inglizcha uchun bor. */
const hasOffline = (p: Prefs) => p.base === "uz" && p.target === "en";

async function makeStory(
  chatId: number, prefs: Prefs, level: Level, topic?: string, lastId?: string, stop?: AbortSignal,
): Promise<Story | null> {
  const plan = await storyPlan(chatId, prefs.target, level).catch(() => ({}));
  const gen = await generateStory(level, topic, stop, prefs.base, prefs.target, { ...plan, age: prefs.age });
  if (stop?.aborted) return null;
  if (gen) {
    const story: Story = {
      id: newId(), level, base: prefs.base, target: prefs.target,
      title: gen.title, segments: gen.segments, sentences: gen.sentences, full: gen.full,
    };
    remember(chatId, story.id);
    try {
      await saveStory(story);
    } catch (e) {
      console.error("store: saveStory failed", e);
    }
    return story;
  }
  // AI yoza olmadi: mavzu so'ralgan bo'lsa yoki tayyor hikoya yo'q bo'lsa — null
  if (topic || !hasOffline(prefs)) return null;
  const seen = new Set(recent.get(chatId) ?? []);
  if (lastId) seen.add(lastId);
  const story = { ...randomOfflineStory(level, seen), level }; // tugmalarda foydalanuvchi darajasi qoladi
  remember(chatId, story.id);
  return story;
}

async function getStory(id: string): Promise<Story | null> {
  if (/^o\d+$/.test(id)) return offlineStory(Number(id.slice(1)));
  return loadStory(id);
}

/** Yangi hikoya: avval "yozilmoqda..." xabari (To'xtatish tugmasi bilan), keyin uning o'rniga matn. */
async function sendNewStory(
  chatId: number, prefs: Prefs, level: Level, step: number,
  opts: { topic?: string; editMessageId?: number; lastId?: string; name?: string } = {},
) {
  const tx = t(prefs.base);
  const agent = hasAgent();
  const waiting = !agent ? tx.preparing : opts.topic ? tx.writingTopic : tx.writing;
  const stopKb: Keyboard | undefined = agent ? [[{ text: tx.btnStop, callback_data: `x:${level}:${step}` }]] : undefined;
  let messageId = opts.editMessageId;
  if (messageId) await tg.edit(chatId, messageId, waiting, stopKb);
  else messageId = (await tg.send(chatId, waiting, stopKb))?.message_id;
  await tg.typing(chatId);

  const controller = new AbortController();
  const key = `${chatId}:${messageId}`;
  if (messageId) running.set(key, controller);
  let story: Story | null;
  try {
    story = await makeStory(chatId, prefs, level, opts.topic, opts.lastId, controller.signal);
  } finally {
    running.delete(key);
  }
  // foydalanuvchi "To'xtatish" ni bosgan bo'lsa — hech narsa yubormaymiz
  if (controller.signal.aborted || (messageId && (await isCancelled(chatId, messageId)))) return;

  if (!story) {
    // AI yoza olmadi: jim turib boshqa mavzu bermaymiz
    if (opts.topic) pendingTopic.set(chatId, opts.topic);
    const kb: Keyboard = [[{ text: tx.btnRetry, callback_data: opts.topic ? `t:${level}:${step}` : `r:${level}:${step}` }]];
    if (hasOffline(prefs)) kb.push([{ text: tx.btnReady, callback_data: `w:${level}::${step}` }]);
    const note = opts.topic ? tx.busy(opts.topic) : tx.busyRandom;
    if (messageId) await tg.edit(chatId, messageId, note, kb);
    else await tg.send(chatId, note, kb);
    return;
  }

  const text = renderStory(story, 1, step, { name: opts.name });
  if (messageId) await tg.edit(chatId, messageId, text, storyKeyboard(story, 1, step));
  else await tg.send(chatId, text, storyKeyboard(story, 1, step));
  void addHistory(chatId, story).catch((e) => console.error("history: add failed", e));
}

// ---------------- Telegram update turlari (faqat kerakli maydonlar) ----------------

interface TgUser { id: number; first_name?: string }
interface TgMessage { message_id: number; chat: { id: number }; text?: string; from?: TgUser }
interface TgCallback { id: string; data?: string; message?: TgMessage; from?: TgUser }
export interface TgUpdate { update_id: number; message?: TgMessage; callback_query?: TgCallback }

async function onMessage(msg: TgMessage) {
  const chatId = msg.chat.id;
  const name = msg.from?.first_name ?? "";
  const text = (msg.text ?? "").trim();
  if (!text) return;

  const prefs = await loadPrefs(chatId);
  // ⚔️ do'st havolasi: /start duel_<id>
  const dm = /^\/start duel_([\w-]{4,20})$/.exec(text);
  if (dm) {
    const run = await getRun(dm[1]).catch(() => null);
    const link = run && appLink({ duel: run._id });
    if (run && link && prefs) {
      const tx = t(prefs.base);
      await tg.send(chatId, tx.duelInvite(run.name ?? null, run.score, run.total), [[{ text: tx.btnDuel, web_app: { url: link } }]]);
      return;
    }
    // hali sozlamalar yo'q — tillarni tanlagach shu duel ochiladi
    if (run) await setPendingDuel(chatId, run._id).catch(() => null);
  }
  // 👋 do'st jonli duelga chaqirdi: /start live_<KOD>
  const lm = /^\/start live_([A-Za-z0-9]{6})$/.exec(text);
  if (lm) {
    const code = lm[1].toUpperCase();
    const room = await getRoom(code).catch(() => null);
    const link = appLink({ room: code });
    if (link && prefs) {
      const tx = t(prefs.base);
      await tg.send(chatId, tx.liveInvite(room?.name ?? null), [[{ text: tx.btnLive, web_app: { url: link } }]]);
      return;
    }
    // hali sozlamalar yo'q — tillarni tanlagach shu xona ochiladi
    await setPendingDuel(chatId, `live:${code}`).catch(() => null);
  }
  if (text.startsWith("/start") || text.startsWith("/lang") || !prefs) {
    await tg.send(chatId, chooseLangsText(name), langPickKeyboard([]));
    return;
  }
  void markActive(chatId).catch((e) => console.error("store: markActive failed", e));
  const tx = t(prefs.base);
  if (text.startsWith("/level")) {
    await tg.send(chatId, tx.levelQuestion(prefs.target), levelKeyboard(prefs.base));
    return;
  }
  if (text.startsWith("/words")) {
    await tg.send(chatId, tx.stepQuestion, stepKeyboard(prefs.level, prefs.base));
    return;
  }
  if (text.startsWith("/")) {
    await sendNewStory(chatId, prefs, prefs.level, prefs.step, { name });
    return;
  }
  // Oddiy yozilgan matn — mavzu
  await sendNewStory(chatId, prefs, prefs.level, prefs.step, { topic: text, name });
}

async function onCallback(cb: TgCallback) {
  const msg = cb.message;
  const data = cb.data ?? "";
  if (!msg) return tg.answer(cb.id);
  const chatId = msg.chat.id;
  const mid = msg.message_id;
  const name = cb.from?.first_name ?? "";
  const [kind, a, b, c, d, e] = data.split(":");

  // ---- til tanlash ----
  if (kind === "g") {
    const selected = (a ?? "").match(/../g)?.filter(isLang) ?? [];
    await tg.answer(cb.id);
    await tg.edit(chatId, mid, chooseLangsText(name), langPickKeyboard(selected));
    return;
  }
  if (kind === "b") {
    const [x, y] = (a ?? "").match(/../g)?.filter(isLang) ?? [];
    if (!x || !y || x === y) return tg.answer(cb.id);
    await tg.answer(cb.id);
    await tg.edit(chatId, mid, chooseMainText(x, y), mainPickKeyboard(x, y));
    return;
  }
  if (kind === "p") {
    const base = (a ?? "").slice(0, 2);
    const target = (a ?? "").slice(2, 4);
    if (!isLang(base) || !isLang(target) || base === target) return tg.answer(cb.id);
    const old = await loadPrefs(chatId);
    const prefs: Prefs = { ...(old ?? DEFAULT_PREFS), base, target };
    try {
      await savePrefs(chatId, prefs);
    } catch (err) {
      console.error("store: savePrefs failed", err);
    }
    await tg.answer(cb.id, `${FLAG[base]} → ${FLAG[target]} ✅`);
    const tx = t(base);
    await tg.edit(chatId, mid, `${tx.intro(name, target)}\n\n${tx.levelQuestion(target)}`, levelKeyboard(base));
    return;
  }
  if (kind === "io") {
    await setInviteOff(chatId, true).catch((e) => console.error("invite: off failed", e));
    const ui = (await loadPrefs(chatId))?.base ?? "uz";
    await tg.answer(cb.id);
    await tg.edit(chatId, mid, t(ui).inviteOffDone);
    return;
  }
  if (kind === "L") {
    await tg.answer(cb.id);
    await tg.clearButtons(chatId, mid);
    await tg.send(chatId, chooseLangsText(name), langPickKeyboard([]));
    return;
  }

  // qolgan hamma tugmalar uchun sozlamalar kerak
  const storedPrefs = await loadPrefs(chatId);
  const prefs = storedPrefs ?? DEFAULT_PREFS;
  const tx = t(prefs.base);
  void markActive(chatId).catch((err) => console.error("store: markActive failed", err));

  // daraja tanlandi -> so'z sonini so'raymiz
  if ((kind === "l" || kind === "s") && isLevel(a) && !(await allowLevel(chatId, prefs.target, storedPrefs, a).catch(() => true))) {
    await tg.answer(cb.id, tx.levelLocked, true);
    return;
  }
  if (kind === "l" && isLevel(a)) {
    try {
      await savePrefs(chatId, { ...prefs, level: a });
    } catch (err) {
      console.error("store: savePrefs failed", err);
    }
    await tg.answer(cb.id, tx.toastLevel(a));
    await tg.edit(chatId, mid, tx.stepQuestion, stepKeyboard(a, prefs.base));
    return;
  }

  // so'z soni tanlandi -> mavzu so'raymiz
  if (kind === "s" && isLevel(a)) {
    const step = parseStep(b);
    const next = { ...prefs, level: a, step };
    try {
      await savePrefs(chatId, next);
    } catch (err) {
      console.error("store: savePrefs failed", err);
    }
    await tg.answer(cb.id, tx.toastStep(step));
    // asosiy yo'l — ilova; chatdagi o'qish zaxira (/new yoki mavzu yozish)
    const duel = await setPendingDuel(chatId, null).catch(() => null);
    const room = duel?.startsWith("live:") ? duel.slice(5) : null;
    const start = appLink(room ? { room } : duel ? { duel } : {});
    if (start) await tg.edit(chatId, mid, tx.ready(name), [[{ text: room ? tx.btnLive : duel ? tx.btnDuel : tx.btnStart, web_app: { url: start } }]]);
    else if (hasAgent()) await tg.edit(chatId, mid, tx.topicQuestion, topicKeyboard(a, step, prefs.base));
    else await sendNewStory(chatId, next, a, step, { editMessageId: mid, name });
    return;
  }

  // tasodifiy mavzu (va eslatmadagi "Davom ettiramiz")
  if (kind === "r") {
    const level = isLevel(a) ? a : prefs.level;
    await tg.answer(cb.id);
    await sendNewStory(chatId, prefs, level, b ? parseStep(b) : prefs.step, { editMessageId: mid, name });
    return;
  }

  // mavzuni o'zi yozadi
  if (kind === "m") {
    const level = isLevel(a) ? a : prefs.level;
    await tg.answer(cb.id, tx.toastWrite);
    await tg.edit(chatId, mid, tx.writeTopic, [[{ text: tx.btnStillRandom, callback_data: `r:${level}:${parseStep(b)}` }]]);
    return;
  }

  // hikoya yozishni to'xtatish
  if (kind === "x") {
    const level = isLevel(a) ? a : prefs.level;
    await tg.answer(cb.id, tx.toastStopped);
    running.get(`${chatId}:${mid}`)?.abort();
    try {
      await markCancelled(chatId, mid);
    } catch (err) {
      console.error("store: markCancelled failed", err);
    }
    await tg.edit(chatId, mid, tx.stopped, [[{ text: tx.btnRandom, callback_data: `r:${level}:${parseStep(b)}` }]]);
    return;
  }

  // mavzu bo'yicha qayta urinish
  if (kind === "t") {
    const level = isLevel(a) ? a : prefs.level;
    const topic = pendingTopic.get(chatId);
    if (!topic) return tg.answer(cb.id, tx.toastRetypeTopic);
    await tg.answer(cb.id, tx.toastRetry);
    await sendNewStory(chatId, prefs, level, parseStep(b), { topic, editMessageId: mid, name });
    return;
  }

  if (kind === "c") {
    await tg.answer(cb.id);
    await tg.clearButtons(chatId, mid);
    await tg.send(chatId, tx.levelQuestion(prefs.target), levelKeyboard(prefs.base));
    return;
  }

  if (kind === "k") {
    await tg.answer(cb.id);
    await tg.clearButtons(chatId, mid);
    await tg.send(chatId, tx.stepQuestion, stepKeyboard(isLevel(a) ? a : prefs.level, prefs.base));
    return;
  }

  if (kind === "w") {
    await tg.answer(cb.id);
    const level = isLevel(a) ? a : prefs.level;
    await tg.clearButtons(chatId, mid);
    await sendNewStory(chatId, prefs, level, c ? parseStep(c) : prefs.step, { lastId: b, name });
    return;
  }

  // lug'atni ochish / yopish va keyingi bosqich (o'sha xabarning o'zida)
  if (kind === "d" || kind === "n") {
    const level = isLevel(c) ? c : prefs.level;
    const step = parseStep(d);
    const found = await getStory(a ?? "");
    if (!found) {
      await tg.answer(cb.id, tx.toastExpired);
      await tg.clearButtons(chatId, mid);
      await sendNewStory(chatId, prefs, level, step, { name });
      return;
    }
    const story = { ...found, level };
    const stages = stageCount(rankedCount(story.segments), step);
    const stage = Math.min(stages, Math.max(1, Number(b) || 1));
    const show = kind === "d" && e === "1";
    const target = story.target ?? "en";
    const ui = story.base ?? "uz";
    await tg.answer(cb.id, kind === "d" ? undefined : stage === stages ? t(ui).toastAll(target) : t(ui).toastMore(step, target));
    await tg.edit(chatId, mid, renderStory(story, stage, step, { showDict: show, name }), storyKeyboard(story, stage, step, show));
    return;
  }

  await tg.answer(cb.id);
}

/** Mini App'dagi "Yangi hikoya" tugmasi: hikoyani chatga yuboradi. */
export async function sendStoryFromApp(chatId: number, name: string, topic?: string): Promise<boolean> {
  const prefs = await loadPrefs(chatId);
  if (!prefs) return false;
  void markActive(chatId).catch((e) => console.error("store: markActive failed", e));
  await sendNewStory(chatId, prefs, prefs.level, prefs.step, { name, topic: topic?.trim() || undefined });
  return true;
}

export async function handleUpdate(update: TgUpdate): Promise<void> {
  try {
    if (update.callback_query) await onCallback(update.callback_query);
    else if (update.message) await onMessage(update.message);
    // 🟢 "onlayn" belgisi — jonli duel takliflari uchun (lib/invite.ts)
    const chatId = update.message?.chat.id ?? update.callback_query?.message?.chat.id;
    if (chatId) await touchPresence(chatId).catch((e) => console.error("presence failed", e));
  } catch (e) {
    console.error("bot: handleUpdate error", e);
  }
}
