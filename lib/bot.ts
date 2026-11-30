import { generateStory, hasAgent } from "./agent.js";
import { offlineStory, randomOfflineStory } from "./offline.js";
import { escapeHtml, rankedCount, renderStory, stageCount } from "./render.js";
import { isCancelled, loadPrefs, loadStory, markCancelled, newId, savePrefs, saveStory } from "./store.js";
import { tg, type Keyboard } from "./telegram.js";
import { DEFAULT_STEP, LEVEL_LABELS, LEVELS, STEPS, isLevel, parseStep, type Level, type Story } from "./types.js";

const DEFAULT_LEVEL: Level = "A2";

const WELCOME =
  "👋 <b>Salom!</b>\n\n" +
  "Bu yerda ingliz tilini <b>yodlamasdan</b> o'rganasiz.\n" +
  "Men sizga oddiy o'zbekcha hikoya yuboraman — ichida inglizcha so'zlar bo'ladi. " +
  "Siz shunchaki o'qiysiz, ma'nosini esa miyangiz o'zi topadi 🧠✨\n\n" +
  "➡️ <b>Keyingisi</b> — o'sha matn, lekin inglizcha so'zlar ko'proq. Oxirida hammasi inglizcha!\n" +
  "🔄 <b>Yangisi</b> — butunlay yangi hikoya\n" +
  "📖 Har matn ostida <b>lug'at</b> bor\n\n" +
  "Avval darajangizni tanlang 👇";

const STEP_QUESTION =
  "🔢 <b>Har safar nechta yangi so'z inglizchaga o'tsin?</b>\n\n" +
  "Kam tanlasangiz — sekin va oson, ko'p tanlasangiz — tez o'rganasiz.";

const TOPIC_QUESTION =
  "🎯 <b>Hikoya qaysi mavzuda bo'lsin?</b>\n\n" +
  "🎲 <b>Tasodifiy</b> — AI o'zi kundalik hayotdan mavzu tanlaydi\n" +
  "✍️ <b>O'zim yozaman</b> — masalan: <i>bozorda</i>, <i>futbol</i>, <i>tug'ilgan kun</i>";

const WRITE_TOPIC =
  "✍️ <b>Mavzuni yozib yuboring.</b>\n\n" +
  "Masalan: <i>bozorda</i>, <i>avtobusda</i>, <i>futbol o'yini</i>, <i>oshxonada</i>, <i>sayohat</i>";

function topicKeyboard(level: Level, step: number): Keyboard {
  return [
    [{ text: "🎲 Tasodifiy mavzu", callback_data: `r:${level}:${step}` }],
    [{ text: "✍️ Mavzuni o'zim yozaman", callback_data: `m:${level}:${step}` }],
  ];
}

function levelKeyboard(): Keyboard {
  return [
    ...LEVELS.map((l) => [{ text: LEVEL_LABELS[l], callback_data: `l:${l}` }]),
    [{ text: "🤷 Bilmayman — oson boshlaymiz", callback_data: "l:A1" }],
  ];
}

function stepKeyboard(level: Level): Keyboard {
  const label = (n: number) => (n === DEFAULT_STEP ? `${n} ta ⭐` : `${n} ta`);
  return [
    STEPS.slice(0, 3).map((n) => ({ text: label(n), callback_data: `s:${level}:${n}` })),
    STEPS.slice(3).map((n) => ({ text: n === 20 ? "🚀 20 ta" : label(n), callback_data: `s:${level}:${n}` })),
  ];
}

function storyKeyboard(story: Story, stage: number, step: number, showDict = false): Keyboard {
  const stages = stageCount(rankedCount(story.segments), step);
  const rows: Keyboard = [];
  if (stage < stages) {
    rows.push([
      { text: "➡️ Keyingisi", callback_data: `n:${story.id}:${stage + 1}:${story.level}:${step}` },
      { text: "🔄 Yangisi", callback_data: `w:${story.level}:${story.id}:${step}` },
    ]);
  } else {
    rows.push([{ text: "🔄 Yangi hikoya", callback_data: `w:${story.level}:${story.id}:${step}` }]);
  }
  rows.push([
    {
      text: showDict ? "🙈 Lug'atni yopish" : "📖 Lug'at",
      callback_data: `d:${story.id}:${stage}:${story.level}:${step}:${showDict ? 0 : 1}`,
    },
  ]);
  rows.push([
    { text: `🎚 Daraja: ${story.level}`, callback_data: "c" },
    { text: `🔢 So'z: ${step} ta`, callback_data: `k:${story.level}` },
  ]);
  return rows;
}

// ---- foydalanuvchi sozlamalari va o'qilgan hikoyalar (xotirada) ----
/** AI band bo'lib yozilmay qolgan mavzu ("🔁 Qayta urinish" tugmasi uchun). */
const pendingTopic = new Map<number, string>();
const recent = new Map<number, string[]>();
function remember(chatId: number, id: string) {
  const list = (recent.get(chatId) ?? []).filter((x) => x !== id);
  list.push(id);
  recent.set(chatId, list.slice(-20));
}

async function makeStory(
  chatId: number, level: Level, topic?: string, lastId?: string, stop?: AbortSignal,
): Promise<Story | null> {
  const gen = await generateStory(level, topic, stop);
  if (stop?.aborted) return null;
  const seen = new Set(recent.get(chatId) ?? []);
  if (lastId) seen.add(lastId);
  const story: Story = gen
    ? { id: newId(), level, title: gen.title, segments: gen.segments, sentences: gen.sentences, full: gen.full }
    : { ...randomOfflineStory(level, seen), level }; // tugmalarda foydalanuvchi darajasi qoladi
  remember(chatId, story.id);
  if (gen) {
    try {
      await saveStory(story);
    } catch (e) {
      console.error("store: saveStory failed", e);
    }
  }
  return story;
}

async function getStory(id: string): Promise<Story | null> {
  if (/^o\d+$/.test(id)) return offlineStory(Number(id.slice(1)));
  return loadStory(id);
}

/** Yangi hikoya: avval "yozilmoqda..." xabari, keyin uning o'rniga matn. */
async function sendNewStory(
  chatId: number, level: Level, step: number,
  opts: { topic?: string; editMessageId?: number; lastId?: string } = {},
) {
  const waiting = hasAgent()
    ? `✍️ <i>${opts.topic ? "Siz aytgan mavzuda" : "Yangi"} hikoya yozilmoqda...</i>`
    : "📖 <i>Hikoya tayyorlanmoqda...</i>";
  // AI yozayotganda "To'xtatish" tugmasi bo'ladi
  const stopKb: Keyboard | undefined = hasAgent()
    ? [[{ text: "⏹ To'xtatish", callback_data: `x:${level}:${step}` }]]
    : undefined;
  let messageId = opts.editMessageId;
  if (messageId) await tg.edit(chatId, messageId, waiting, stopKb);
  else messageId = (await tg.send(chatId, waiting, stopKb))?.message_id;
  await tg.typing(chatId);

  const controller = new AbortController();
  const key = `${chatId}:${messageId}`;
  if (messageId) running.set(key, controller);
  let story: Story | null;
  try {
    story = await makeStory(chatId, level, opts.topic, opts.lastId, controller.signal);
  } finally {
    running.delete(key);
  }
  // foydalanuvchi "To'xtatish" ni bosgan bo'lsa — hech narsa yubormaymiz
  if (!story || controller.signal.aborted || (messageId && (await isCancelled(chatId, messageId)))) return;

  // Mavzu so'ralgan, lekin AI yoza olmadi: jim turib boshqa mavzu bermaymiz.
  if (opts.topic && /^o\d+$/.test(story.id)) {
    pendingTopic.set(chatId, opts.topic);
    const note =
      `😔 <b>AI hozir juda band</b> — «${escapeHtml(opts.topic.slice(0, 60))}» mavzusida yoza olmadim.\n` +
      "Bir daqiqadan so'ng qayta urinib ko'ring yoki hozircha tayyor hikoyani o'qing.";
    const kb: Keyboard = [
      [{ text: "🔁 Qayta urinish", callback_data: `t:${level}:${step}` }],
      [{ text: "📖 Tayyor hikoya", callback_data: `w:${level}::${step}` }],
    ];
    if (messageId) await tg.edit(chatId, messageId, note, kb);
    else await tg.send(chatId, note, kb);
    return;
  }

  const text = renderStory(story, 1, step);
  if (messageId) await tg.edit(chatId, messageId, text, storyKeyboard(story, 1, step));
  else await tg.send(chatId, text, storyKeyboard(story, 1, step));
}

/** Hozir yozilayotgan hikoyalar (shu serverda) — "To'xtatish" ularni darhol uzadi. */
const running = new Map<string, AbortController>();

// ---- Telegram update turlari (faqat kerakli maydonlar) ----
interface TgMessage { message_id: number; chat: { id: number }; text?: string }
interface TgCallback { id: string; data?: string; message?: TgMessage }
export interface TgUpdate { update_id: number; message?: TgMessage; callback_query?: TgCallback }

async function onMessage(msg: TgMessage) {
  const chatId = msg.chat.id;
  const text = (msg.text ?? "").trim();
  if (!text) return;

  if (text.startsWith("/start") || text.startsWith("/level")) {
    await tg.send(chatId, text.startsWith("/start") ? WELCOME : "🎚 Darajangizni tanlang:", levelKeyboard());
    return;
  }

  const prefs = await loadPrefs(chatId);
  if (!prefs) {
    await tg.send(chatId, WELCOME, levelKeyboard());
    return;
  }
  const { level, step } = prefs;

  if (text.startsWith("/words")) {
    await tg.send(chatId, STEP_QUESTION, stepKeyboard(level));
    return;
  }
  if (text.startsWith("/")) {
    await sendNewStory(chatId, level, step);
    return;
  }
  // Oddiy yozilgan matn — mavzu (faqat agent ulangan bo'lsa ishlatiladi)
  await sendNewStory(chatId, level, step, { topic: text });
}

async function onCallback(cb: TgCallback) {
  const msg = cb.message;
  const data = cb.data ?? "";
  if (!msg) return tg.answer(cb.id);
  const chatId = msg.chat.id;
  const [kind, a, b, c, d, e] = data.split(":");

  // daraja tanlandi -> so'z sonini so'raymiz
  if (kind === "l" && isLevel(a)) {
    await tg.answer(cb.id, `${a} tanlandi ✅`);
    try {
      const old = await loadPrefs(chatId);
      await savePrefs(chatId, { level: a, step: old?.step ?? DEFAULT_STEP });
    } catch (e) {
      console.error("store: savePrefs failed", e);
    }
    await tg.edit(chatId, msg.message_id, STEP_QUESTION, stepKeyboard(a));
    return;
  }

  // so'z soni tanlandi -> hikoya
  if (kind === "s" && isLevel(a)) {
    const step = parseStep(b);
    try {
      await savePrefs(chatId, { level: a, step });
    } catch (e) {
      console.error("store: savePrefs failed", e);
    }
    await tg.answer(cb.id, `Har safar ${step} ta so'z ✅`);
    if (hasAgent()) await tg.edit(chatId, msg.message_id, TOPIC_QUESTION, topicKeyboard(a, step));
    else await sendNewStory(chatId, a, step, { editMessageId: msg.message_id });
    return;
  }

  // tasodifiy mavzu
  if (kind === "r") {
    const level = isLevel(a) ? a : DEFAULT_LEVEL;
    await tg.answer(cb.id);
    await sendNewStory(chatId, level, parseStep(b), { editMessageId: msg.message_id });
    return;
  }

  // mavzuni o'zi yozadi
  if (kind === "m") {
    const level = isLevel(a) ? a : DEFAULT_LEVEL;
    await tg.answer(cb.id, "Mavzuni yozing ✍️");
    await tg.edit(chatId, msg.message_id, WRITE_TOPIC, [
      [{ text: "🎲 Baribir tasodifiy bo'lsin", callback_data: `r:${level}:${parseStep(b)}` }],
    ]);
    return;
  }

  // hikoya yozishni to'xtatish
  if (kind === "x") {
    const level = isLevel(a) ? a : DEFAULT_LEVEL;
    const step = parseStep(b);
    await tg.answer(cb.id, "To'xtatildi ⏹");
    running.get(`${chatId}:${msg.message_id}`)?.abort();
    try {
      await markCancelled(chatId, msg.message_id);
    } catch (e) {
      console.error("store: markCancelled failed", e);
    }
    await tg.edit(
      chatId, msg.message_id,
      "⏹ <b>To'xtatildi.</b>\n\nYangi mavzuni yozib yuboring ✍️ yoki tasodifiy hikoya tanlang.",
      [[{ text: "🎲 Tasodifiy mavzu", callback_data: `r:${level}:${step}` }]],
    );
    return;
  }

  if (kind === "c") {
    await tg.answer(cb.id);
    await tg.clearButtons(chatId, msg.message_id);
    await tg.send(chatId, "🎚 Darajangizni tanlang:", levelKeyboard());
    return;
  }

  if (kind === "k") {
    await tg.answer(cb.id);
    const level = isLevel(a) ? a : (await loadPrefs(chatId))?.level ?? DEFAULT_LEVEL;
    await tg.clearButtons(chatId, msg.message_id);
    await tg.send(chatId, STEP_QUESTION, stepKeyboard(level));
    return;
  }

  if (kind === "w") {
    await tg.answer(cb.id);
    const level = isLevel(a) ? a : (await loadPrefs(chatId))?.level ?? DEFAULT_LEVEL;
    const step = c ? parseStep(c) : (await loadPrefs(chatId))?.step ?? DEFAULT_STEP;
    await tg.clearButtons(chatId, msg.message_id);
    await sendNewStory(chatId, level, step, { lastId: b });
    return;
  }

  // mavzu bo'yicha qayta urinish
  if (kind === "t") {
    const level = isLevel(a) ? a : (await loadPrefs(chatId))?.level ?? DEFAULT_LEVEL;
    const step = parseStep(b);
    const topic = pendingTopic.get(chatId);
    if (!topic) {
      await tg.answer(cb.id, "Mavzuni yana bir bor yozib yuboring 🙂");
      return;
    }
    await tg.answer(cb.id, "Qayta urinyapman...");
    await sendNewStory(chatId, level, step, { topic, editMessageId: msg.message_id });
    return;
  }

  // lug'atni ochish / yopish (o'sha xabarning o'zida)
  if (kind === "d") {
    const level = isLevel(c) ? c : DEFAULT_LEVEL;
    const step = parseStep(d);
    const show = e === "1";
    const found = await getStory(a ?? "");
    if (!found) {
      await tg.answer(cb.id, "Bu matn eskirib qolibdi — 🔄 Yangisi ni bosing 🙂");
      return;
    }
    const story = { ...found, level };
    const stage = Math.max(1, Number(b) || 1);
    await tg.answer(cb.id);
    await tg.edit(chatId, msg.message_id, renderStory(story, stage, step, show), storyKeyboard(story, stage, step, show));
    return;
  }

  if (kind === "n") {
    const level = isLevel(c) ? c : DEFAULT_LEVEL;
    const step = parseStep(d);
    const found = await getStory(a ?? "");
    if (!found) {
      await tg.answer(cb.id, "Bu matn eskirib qolibdi — yangisini yuboraman 🙂");
      await tg.clearButtons(chatId, msg.message_id);
      await sendNewStory(chatId, level, step);
      return;
    }
    const story = { ...found, level };
    const stages = stageCount(rankedCount(story.segments), step);
    const stage = Math.min(stages, Math.max(1, Number(b) || 1));
    await tg.answer(cb.id, stage === stages ? "Hammasi inglizcha! 🏁" : `+${step} ta so'z 🇬🇧`);
    await tg.edit(chatId, msg.message_id, renderStory(story, stage, step), storyKeyboard(story, stage, step));
    return;
  }

  await tg.answer(cb.id);
}

export async function handleUpdate(update: TgUpdate): Promise<void> {
  try {
    if (update.callback_query) await onCallback(update.callback_query);
    else if (update.message) await onMessage(update.message);
  } catch (e) {
    console.error("bot: handleUpdate error", e);
  }
}
