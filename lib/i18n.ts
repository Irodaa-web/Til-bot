import type { Lang, Level } from "./types.js";

/**
 * Bot matnlari uch tilda. Interfeys tili = foydalanuvchining asosiy tili.
 * Yangi matn qo'shsangiz, uchala tilga ham yozing.
 */

export const FLAG: Record<Lang, string> = { uz: "🇺🇿", ru: "🇷🇺", en: "🇬🇧" };
/** Tilning o'z nomi (tugmalarda). */
export const NATIVE: Record<Lang, string> = { uz: "O'zbekcha", ru: "Русский", en: "English" };

/** Til nomlari har bir interfeys tilida: NAMES[ui][lang]. */
const NAMES: Record<Lang, Record<Lang, { adj: string; in: string }>> = {
  uz: {
    uz: { adj: "o'zbekcha", in: "o'zbekcha" },
    ru: { adj: "ruscha", in: "ruscha" },
    en: { adj: "inglizcha", in: "inglizcha" },
  },
  ru: {
    uz: { adj: "узбекский", in: "на узбекском" },
    ru: { adj: "русский", in: "на русском" },
    en: { adj: "английский", in: "на английском" },
  },
  en: {
    uz: { adj: "Uzbek", in: "in Uzbek" },
    ru: { adj: "Russian", in: "in Russian" },
    en: { adj: "English", in: "in English" },
  },
};

const LEVELS: Record<Lang, Record<Level, string>> = {
  uz: { A1: "🌱 A1 — Boshlang'ich", A2: "🌿 A2 — Elementar", B1: "🌳 B1 — O'rta", B2: "🚀 B2 — O'rtadan yuqori", C1: "👑 C1 — Yuqori" },
  ru: { A1: "🌱 A1 — Начальный", A2: "🌿 A2 — Элементарный", B1: "🌳 B1 — Средний", B2: "🚀 B2 — Выше среднего", C1: "👑 C1 — Продвинутый" },
  en: { A1: "🌱 A1 — Beginner", A2: "🌿 A2 — Elementary", B1: "🌳 B1 — Intermediate", B2: "🚀 B2 — Upper-intermediate", C1: "👑 C1 — Advanced" },
};

export function langName(ui: Lang, lang: Lang): string {
  return NAMES[ui][lang].adj;
}
export function levelLabel(ui: Lang, level: Level): string {
  return LEVELS[ui][level];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

interface Texts {
  intro(name: string, target: Lang): string;
  levelQuestion(target: Lang): string;
  dontKnow: string;
  btnTest: string;
  stepQuestion: string;
  topicQuestion: string;
  writeTopic: string;
  btnRandom: string;
  btnWrite: string;
  btnStillRandom: string;
  writing: string;
  writingTopic: string;
  preparing: string;
  btnStop: string;
  stopped: string;
  busy(topic: string): string;
  busyRandom: string;
  btnRetry: string;
  btnReady: string;
  btnNext: string;
  btnNew: string;
  btnNewStory: string;
  btnDict: string;
  btnCloseDict: string;
  btnLevel(level: Level): string;
  btnWords(n: number): string;
  btnLang: string;
  btnOpenApp: string;
  menuApp: string;
  words(n: number): string;
  footer(cut: number, total: number, target: Lang, stage: number, stages: number): string;
  dictTitle: string;
  dictEmpty: string;
  hintFirst: string;
  done(name: string, target: Lang): string;
  toastLevel(level: Level): string;
  levelLocked: string;
  toastStep(n: number): string;
  toastMore(n: number, target: Lang): string;
  toastAll(target: Lang): string;
  toastStopped: string;
  toastWrite: string;
  toastRetry: string;
  toastExpired: string;
  toastRetypeTopic: string;
  reminder(name: string, target: Lang): string;
  reminderDue(n: number): string;
  /** 🔁 Qiyin so'zlar eslatmasi: nechta so'z, bir nechtasi misol uchun, necha kunda bir. */
  reminderWeak(name: string, n: number, sample: string[], days: number): string;
  btnWeak: string;
  /** ⚔️ Do'st duelga chaqirdi (havola orqali). */
  duelInvite(name: string | null, score: number, total: number): string;
  btnDuel: string;
  /** 👋 Do'st jonli duelga chaqirdi (xona havolasi). */
  liveInvite(name: string | null): string;
  btnLive: string;
  /** 🟢 Kimdir hozir jonli duelga raqib kutyapti (onlayn o'quvchilarga taklif). */
  duelCall(name: string | null): string;
  btnDuelCall: string;
  btnInviteOff: string;
  inviteOver: string;
  inviteOffDone: string;
  btnPractice: string;
  ready(name: string): string;
  btnStart: string;
  btnCards: string;
  btnContinue: string;
}

const T: Record<Lang, Texts> = {
  uz: {
    intro: (name, target) =>
      `👋 ${name ? `<b>${esc(name)}</b>, zo'r` : "Zo'r"} tanlov!\n\n` +
      `Men sizga oddiy o'zbekcha hikoya yuboraman — ichida ${langName("uz", target)} so'zlar bo'ladi. ` +
      "Siz shunchaki o'qiysiz, ma'nosini esa miyangiz o'zi topadi 🧠✨\n\n" +
      `➡️ <b>Keyingisi</b> — o'sha matn, lekin ${langName("uz", target)} so'zlar ko'proq. Oxirida hammasi ${langName("uz", target)}!\n` +
      "🔄 <b>Yangisi</b> — butunlay yangi hikoya\n📖 <b>Lug'at</b> — o'zingizni tekshirish uchun",
    levelQuestion: (target) => `🎚 <b>${capital(langName("uz", target))} tilini qay darajada bilasiz?</b>`,
    dontKnow: "🤷 Bilmayman — oson boshlaymiz",
    btnTest: "🧪 Test bilan aniqlash",
    stepQuestion:
      "🔢 <b>Har safar nechta yangi so'z almashsin?</b>\n\nKam tanlasangiz — sekin va oson, ko'p tanlasangiz — tez o'rganasiz.",
    topicQuestion:
      "🎯 <b>Hikoya qaysi mavzuda bo'lsin?</b>\n\n🎲 <b>Tasodifiy</b> — AI o'zi kundalik hayotdan mavzu tanlaydi\n" +
      "✍️ <b>O'zim yozaman</b> — masalan: <i>bozorda</i>, <i>futbol</i>, <i>tug'ilgan kun</i>",
    writeTopic: "✍️ <b>Mavzuni yozib yuboring.</b>\n\nMasalan: <i>bozorda</i>, <i>avtobusda</i>, <i>futbol o'yini</i>, <i>oshxonada</i>, <i>sayohat</i>",
    btnRandom: "🎲 Tasodifiy mavzu",
    btnWrite: "✍️ Mavzuni o'zim yozaman",
    btnStillRandom: "🎲 Baribir tasodifiy bo'lsin",
    writing: "✍️ <i>Yangi hikoya yozilmoqda...</i>",
    writingTopic: "✍️ <i>Siz aytgan mavzuda hikoya yozilmoqda...</i>",
    preparing: "📖 <i>Hikoya tayyorlanmoqda...</i>",
    btnStop: "⏹ To'xtatish",
    stopped: "⏹ <b>To'xtatildi.</b>\n\nYangi mavzuni yozib yuboring ✍️ yoki tasodifiy hikoya tanlang.",
    busy: (topic) =>
      `😔 <b>AI hozir juda band</b> — «${esc(topic.slice(0, 60))}» mavzusida yoza olmadim.\nBir daqiqadan so'ng qayta urinib ko'ring.`,
    busyRandom: "😔 <b>AI hozir juda band</b> — hikoya yoza olmadim.\nBir daqiqadan so'ng qayta urinib ko'ring.",
    btnRetry: "🔁 Qayta urinish",
    btnReady: "📖 Tayyor hikoya",
    btnNext: "➡️ Keyingisi",
    btnNew: "🔄 Yangisi",
    btnNewStory: "🔄 Yangi hikoya",
    btnDict: "📖 Lug'at",
    btnCloseDict: "🙈 Lug'atni yopish",
    btnLevel: (l) => `🎚 Daraja: ${l}`,
    btnWords: (n) => `🔢 So'z: ${n} ta`,
    btnLang: "🌐 Til",
    btnOpenApp: "📱 Ilovada ochish",
    menuApp: "📱 Ilova",
    words: (n) => `${n} ta`,
    footer: (cut, total, target, stage, stages) =>
      `${FLAG[target]} ${cut}/${total} so'z ${langName("uz", target)}  ·  ${stage}/${stages} bosqich`,
    dictTitle: "📖 <b>Lug'at</b> — taxminlaringiz to'g'rimi? (✨ — yangi so'zlar)",
    dictEmpty: "<i>Hali tarjima qilingan so'z yo'q.</i>",
    hintFirst: "💡 <i>Tarjima qilmang — shunchaki o'qing. O'qib bo'lgach, 📖 Lug'at tugmasi bilan o'zingizni tekshiring.</i>",
    done: (name, target) => `🏆 <b>Barakalla${name ? ", " + esc(name) : ""}!</b> Butun hikoyani ${langName("uz", target)} o'qidingiz. Yangisini sinab ko'ring!`,
    toastLevel: (l) => `${l} tanlandi ✅`,
    levelLocked: "🔒 Yuqori darajaga faqat daraja imtihoni yoki daraja testi orqali o'tiladi. Ilovada: 👤 Profil.",
    toastStep: (n) => `Har safar ${n} ta so'z ✅`,
    toastMore: (n) => `+${n} ta so'z`,
    toastAll: (target) => `Hammasi ${langName("uz", target)}! 🏁`,
    toastStopped: "To'xtatildi ⏹",
    toastWrite: "Mavzuni yozing ✍️",
    toastRetry: "Qayta urinyapman...",
    toastExpired: "Bu matn eskirib qolibdi — yangisini yuboraman 🙂",
    toastRetypeTopic: "Mavzuni yana bir bor yozib yuboring 🙂",
    reminder: (name, target) =>
      `👋 ${name ? `<b>${esc(name)}</b>, bugun` : "Bugun"} hali shug'ullanmadingiz.\n\nBitta qisqa hikoya — 3 daqiqa, ${langName("uz", target)} so'zlar o'zi esda qoladi 🧠\nDavom ettiramizmi?`,
    btnContinue: "📖 Davom ettiramiz",
    reminderDue: (n) => `🃏 Yana ${n} ta so'zingiz takrorlashni kutyapti.`,
    reminderWeak: (name, n, sample, days) =>
      `🔁 ${name ? `<b>${esc(name)}</b>, mashqlarda` : "Mashqlarda"} ${n} ta so'zda qiynalyapsiz: <i>${esc(sample.join(", "))}</i>${n > sample.length ? "…" : ""}\n\n2 daqiqada shularni takrorlab olamiz — ikki xil kunda to'g'ri topsangiz, ro'yxatdan chiqadi ✅\n<i>${days === 1 ? "Hozircha har kuni" : `${days} kunda bir`} eslatib turaman.</i>`,
    btnWeak: "🔁 Qiyin so'zlarni takrorlash",
    duelInvite: (name, score, total) => `⚔️ ${name ? `<b>${esc(name)}</b> sizni` : "Sizni"} mashina poygasida duelga chaqirdi!\n\nUning natijasi: ${total} tadan ${score} ta to'g'ri. Aynan shu so'zlar bilan poyga qiling — kim yutarkin? 🏁`,
    btnDuel: "⚔️ Duelni boshlash",
    liveInvite: (name) => `🟢 ${name ? `<b>${esc(name)}</b> sizni` : "Sizni"} jonli duelga chaqiryapti!\n\nIkkalangiz bir vaqtda, bir xil so'zlar bilan mashina poygasi qilasiz. Tugmani bosing — do'stingiz kutyapti 🏁`,
    btnLive: "🟢 Duelga kirish",
    duelCall: (name) => `⚔️ ${name ? `<b>${esc(name)}</b> hozir` : "Bir o'quvchi hozir"} jonli duelga raqib qidiryapti!\n\nBir xil so'zlar bilan bir vaqtda mashina poygasi — g'olibga +15 🪙. O'ynaysizmi? 👇`,
    btnDuelCall: "🟢 Hozir o'ynayman",
    btnInviteOff: "🔕 Bunday takliflar kelmasin",
    inviteOver: "⌛ Bu duel taklifi yopildi — raqib allaqachon topildi yoki chiqib ketdi.\n\nJonli duel: ilovada Mashq → Duel → 🟢 Jonli raqib",
    inviteOffDone: "🔕 Endi duel takliflari kelmaydi.\nQayta yoqish: ilovada Mashq → Duel bo'limidagi belgi.",
    btnPractice: "🎮 Mashq qilish",
    ready: (name) => `🎉 ${name ? `<b>${esc(name)}</b>, hammasi` : "Hammasi"} tayyor!\n\nHikoyalar, lug'at, so'zlarni takrorlash va mashqlar — hammasi ilovada. Pastdagi tugmani bosing 👇`,
    btnStart: "📱 Boshlash",
    btnCards: "🃏 So'zlarni takrorlash",
  },
  ru: {
    intro: (name, target) =>
      `👋 ${name ? `<b>${esc(name)}</b>, отличный` : "Отличный"} выбор!\n\n` +
      `Я буду присылать короткие истории на русском — с ${target === "en" ? "английскими" : "узбекскими"} словами внутри. ` +
      "Просто читайте — смысл слов мозг поймёт сам 🧠✨\n\n" +
      `➡️ <b>Дальше</b> — тот же текст, но слов ${NAMES.ru[target].in} больше. В конце — весь текст ${NAMES.ru[target].in}!\n` +
      "🔄 <b>Новая</b> — совсем новая история\n📖 <b>Словарь</b> — чтобы проверить себя",
    levelQuestion: (target) => `🎚 <b>Как хорошо вы знаете ${langName("ru", target)} язык?</b>`,
    dontKnow: "🤷 Не знаю — начнём с простого",
    btnTest: "🧪 Определить тестом",
    stepQuestion:
      "🔢 <b>Сколько новых слов заменять за раз?</b>\n\nМеньше — медленно и легко, больше — быстрее учитесь.",
    topicQuestion:
      "🎯 <b>О чём будет история?</b>\n\n🎲 <b>Случайная тема</b> — ИИ сам выберет тему из повседневной жизни\n" +
      "✍️ <b>Напишу сам</b> — например: <i>на рынке</i>, <i>футбол</i>, <i>день рождения</i>",
    writeTopic: "✍️ <b>Напишите тему.</b>\n\nНапример: <i>на рынке</i>, <i>в автобусе</i>, <i>футбол</i>, <i>на кухне</i>, <i>путешествие</i>",
    btnRandom: "🎲 Случайная тема",
    btnWrite: "✍️ Напишу тему сам",
    btnStillRandom: "🎲 Всё-таки случайную",
    writing: "✍️ <i>Пишу новую историю...</i>",
    writingTopic: "✍️ <i>Пишу историю на вашу тему...</i>",
    preparing: "📖 <i>Готовлю историю...</i>",
    btnStop: "⏹ Остановить",
    stopped: "⏹ <b>Остановлено.</b>\n\nНапишите новую тему ✍️ или выберите случайную историю.",
    busy: (topic) =>
      `😔 <b>ИИ сейчас перегружен</b> — не удалось написать историю на тему «${esc(topic.slice(0, 60))}».\nПопробуйте через минуту.`,
    busyRandom: "😔 <b>ИИ сейчас перегружен</b> — не удалось написать историю.\nПопробуйте через минуту.",
    btnRetry: "🔁 Повторить",
    btnReady: "📖 Готовая история",
    btnNext: "➡️ Дальше",
    btnNew: "🔄 Новая",
    btnNewStory: "🔄 Новая история",
    btnDict: "📖 Словарь",
    btnCloseDict: "🙈 Скрыть словарь",
    btnLevel: (l) => `🎚 Уровень: ${l}`,
    btnWords: (n) => `🔢 Слов: ${n}`,
    btnLang: "🌐 Язык",
    btnOpenApp: "📱 Открыть в приложении",
    menuApp: "📱 Приложение",
    words: (n) => `${n}`,
    footer: (cut, total, target, stage, stages) =>
      `${FLAG[target]} ${cut}/${total} слов ${NAMES.ru[target].in}  ·  этап ${stage}/${stages}`,
    dictTitle: "📖 <b>Словарь</b> — ваши догадки верны? (✨ — новые слова)",
    dictEmpty: "<i>Пока нет переведённых слов.</i>",
    hintFirst: "💡 <i>Не переводите — просто читайте. Потом проверьте себя кнопкой 📖 Словарь.</i>",
    done: (name, target) => `🏆 <b>Молодец${name ? ", " + esc(name) : ""}!</b> Вы прочитали всю историю ${NAMES.ru[target].in}. Попробуйте новую!`,
    toastLevel: (l) => `Выбран ${l} ✅`,
    levelLocked: "🔒 Повысить уровень можно только через экзамен уровня или тест уровня. В приложении: 👤 Профиль.",
    toastStep: (n) => `По ${n} слов за раз ✅`,
    toastMore: (n) => `+${n} слов`,
    toastAll: (target) => `Всё ${NAMES.ru[target].in}! 🏁`,
    toastStopped: "Остановлено ⏹",
    toastWrite: "Напишите тему ✍️",
    toastRetry: "Пробую ещё раз...",
    toastExpired: "Этот текст устарел — пришлю новый 🙂",
    toastRetypeTopic: "Напишите тему ещё раз 🙂",
    reminder: (name, target) =>
      `👋 ${name ? `<b>${esc(name)}</b>, сегодня` : "Сегодня"} вы ещё не занимались.\n\nОдна короткая история — 3 минуты, и слова ${NAMES.ru[target].in} запомнятся сами 🧠\nПродолжим?`,
    btnContinue: "📖 Продолжить",
    reminderDue: (n) => `🃏 И ещё ${n} слов ждут повторения.`,
    reminderWeak: (name, n, sample, days) =>
      `🔁 ${name ? `<b>${esc(name)}</b>, в` : "В"} упражнениях вам трудно даются ${n} слов: <i>${esc(sample.join(", "))}</i>${n > sample.length ? "…" : ""}\n\nПовторим их за 2 минуты — если угадаете слово в два разных дня, оно уйдёт из списка ✅\n<i>${days === 1 ? "Пока буду напоминать каждый день" : `Буду напоминать раз в ${days} дня`}.</i>`,
    btnWeak: "🔁 Повторить трудные слова",
    duelInvite: (name, score, total) => `⚔️ ${name ? `<b>${esc(name)}</b> вызывает` : "Вас вызывают"} вас на дуэль в гонке!\n\nРезультат соперника: ${score} из ${total} верно. Проедьте с теми же словами — кто победит? 🏁`,
    btnDuel: "⚔️ Начать дуэль",
    liveInvite: (name) => `🟢 ${name ? `<b>${esc(name)}</b> зовёт` : "Вас зовут"} вас на живую дуэль!\n\nВы одновременно проедете гонку с одинаковыми словами. Нажмите кнопку — друг ждёт 🏁`,
    btnLive: "🟢 Войти в дуэль",
    duelCall: (name) => `⚔️ ${name ? `<b>${esc(name)}</b> сейчас` : "Ученик сейчас"} ищет соперника для живой дуэли!\n\nГонка с одинаковыми словами в одно время — победителю +15 🪙. Сыграете? 👇`,
    btnDuelCall: "🟢 Играю сейчас",
    btnInviteOff: "🔕 Не присылать такие приглашения",
    inviteOver: "⌛ Это приглашение закрыто — соперник уже найден или вышел.\n\nЖивая дуэль: в приложении Тренировка → Дуэль → 🟢 Живой соперник",
    inviteOffDone: "🔕 Приглашения на дуэль больше не придут.\nВключить снова: в приложении, раздел Тренировка → Дуэль.",
    btnPractice: "🎮 Потренироваться",
    ready: (name) => `🎉 ${name ? `<b>${esc(name)}</b>, всё` : "Всё"} готово!\n\nИстории, словарь, повторение слов и упражнения — всё в приложении. Нажмите кнопку ниже 👇`,
    btnStart: "📱 Начать",
    btnCards: "🃏 Повторить слова",
  },
  en: {
    intro: (name, target) =>
      `👋 ${name ? `<b>${esc(name)}</b>, great` : "Great"} choice!\n\n` +
      `I'll send you short stories in English with ${langName("en", target)} words inside. ` +
      "Just read — your brain will figure out the meaning by itself 🧠✨\n\n" +
      `➡️ <b>Next</b> — the same text, but more words ${NAMES.en[target].in}. In the end it's all ${NAMES.en[target].in}!\n` +
      "🔄 <b>New</b> — a brand-new story\n📖 <b>Dictionary</b> — to check yourself",
    levelQuestion: (target) => `🎚 <b>How well do you know ${langName("en", target)}?</b>`,
    dontKnow: "🤷 Not sure — start easy",
    btnTest: "🧪 Find out with a test",
    stepQuestion: "🔢 <b>How many new words should change each time?</b>\n\nFewer — slow and easy, more — you learn faster.",
    topicQuestion:
      "🎯 <b>What should the story be about?</b>\n\n🎲 <b>Random</b> — the AI picks an everyday topic\n" +
      "✍️ <b>I'll write it</b> — e.g. <i>at the market</i>, <i>football</i>, <i>a birthday</i>",
    writeTopic: "✍️ <b>Send me a topic.</b>\n\nFor example: <i>at the market</i>, <i>on the bus</i>, <i>football</i>, <i>in the kitchen</i>, <i>a trip</i>",
    btnRandom: "🎲 Random topic",
    btnWrite: "✍️ I'll write a topic",
    btnStillRandom: "🎲 Random after all",
    writing: "✍️ <i>Writing a new story...</i>",
    writingTopic: "✍️ <i>Writing a story on your topic...</i>",
    preparing: "📖 <i>Preparing a story...</i>",
    btnStop: "⏹ Stop",
    stopped: "⏹ <b>Stopped.</b>\n\nSend a new topic ✍️ or pick a random story.",
    busy: (topic) => `😔 <b>The AI is very busy right now</b> — couldn't write about «${esc(topic.slice(0, 60))}».\nPlease try again in a minute.`,
    busyRandom: "😔 <b>The AI is very busy right now</b> — couldn't write a story.\nPlease try again in a minute.",
    btnRetry: "🔁 Try again",
    btnReady: "📖 Ready-made story",
    btnNext: "➡️ Next",
    btnNew: "🔄 New",
    btnNewStory: "🔄 New story",
    btnDict: "📖 Dictionary",
    btnCloseDict: "🙈 Hide dictionary",
    btnLevel: (l) => `🎚 Level: ${l}`,
    btnWords: (n) => `🔢 Words: ${n}`,
    btnLang: "🌐 Language",
    btnOpenApp: "📱 Open in the app",
    menuApp: "📱 App",
    words: (n) => `${n}`,
    footer: (cut, total, target, stage, stages) =>
      `${FLAG[target]} ${cut}/${total} words ${NAMES.en[target].in}  ·  step ${stage}/${stages}`,
    dictTitle: "📖 <b>Dictionary</b> — were your guesses right? (✨ — new words)",
    dictEmpty: "<i>No translated words yet.</i>",
    hintFirst: "💡 <i>Don't translate — just read. Then check yourself with the 📖 Dictionary button.</i>",
    done: (name, target) => `🏆 <b>Well done${name ? ", " + esc(name) : ""}!</b> You read the whole story ${NAMES.en[target].in}. Try a new one!`,
    toastLevel: (l) => `${l} selected ✅`,
    levelLocked: "🔒 You can move up only by passing the level exam or the placement test. In the app: 👤 Profile.",
    toastStep: (n) => `${n} words at a time ✅`,
    toastMore: (n) => `+${n} words`,
    toastAll: (target) => `All ${NAMES.en[target].in}! 🏁`,
    toastStopped: "Stopped ⏹",
    toastWrite: "Send a topic ✍️",
    toastRetry: "Trying again...",
    toastExpired: "This text has expired — sending a new one 🙂",
    toastRetypeTopic: "Please send the topic once more 🙂",
    reminder: (name, target) =>
      `👋 ${name ? `<b>${esc(name)}</b>, you` : "You"} haven't practised today.\n\nOne short story — 3 minutes, and the ${langName("en", target)} words stick by themselves 🧠\nShall we continue?`,
    btnContinue: "📖 Continue",
    reminderDue: (n) => `🃏 Plus ${n} words are waiting for review.`,
    reminderWeak: (name, n, sample, days) =>
      `🔁 ${name ? `<b>${esc(name)}</b>, you` : "You"} keep missing ${n} words in practice: <i>${esc(sample.join(", "))}</i>${n > sample.length ? "…" : ""}\n\nLet's review them in 2 minutes — get a word right on two different days and it leaves the list ✅\n<i>${days === 1 ? "For now I'll remind you every day" : `I'll remind you every ${days} days`}.</i>`,
    btnWeak: "🔁 Review tricky words",
    duelInvite: (name, score, total) => `⚔️ ${name ? `<b>${esc(name)}</b> challenged you` : "You've been challenged"} to a car race duel!\n\nTheir score: ${score} of ${total} correct. Race with the same words — who'll win? 🏁`,
    btnDuel: "⚔️ Start the duel",
    liveInvite: (name) => `🟢 ${name ? `<b>${esc(name)}</b> invites` : "You're invited"} you to a live duel!\n\nYou'll race at the same time with the same words. Tap the button — your friend is waiting 🏁`,
    btnLive: "🟢 Join the duel",
    duelCall: (name) => `⚔️ ${name ? `<b>${esc(name)}</b> is` : "A learner is"} looking for a live duel opponent right now!\n\nA car race with the same words at the same time — the winner gets +15 🪙. Want to play? 👇`,
    btnDuelCall: "🟢 Play now",
    btnInviteOff: "🔕 Stop these invitations",
    inviteOver: "⌛ This invitation is closed — an opponent was already found or left.\n\nLive duel: in the app, Practice → Duel → 🟢 Live rival",
    inviteOffDone: "🔕 You won't get duel invitations anymore.\nTurn them back on: in the app, Practice → Duel.",
    btnPractice: "🎮 Practise",
    ready: (name) => `🎉 ${name ? `<b>${esc(name)}</b>, all` : "All"} set!\n\nStories, dictionary, word review and practice — it's all in the app. Tap the button below 👇`,
    btnStart: "📱 Start",
    btnCards: "🃏 Review words",
  },
};

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function t(ui: Lang): Texts {
  return T[ui];
}

/** Til tanlash ekrani (hali til tanlanmagan, shuning uchun uch tilda). */
export function chooseLangsText(name: string): string {
  const n = name ? ", " + esc(name) : "";
  return (
    `👋 <b>Salom${n}! Привет! Hi!</b>\n\n` +
    "🇺🇿 Qaysi <b>ikki til</b> bilan shug'ullanamiz?\n" +
    "🇷🇺 Выберите <b>два языка</b>:\n" +
    "🇬🇧 Choose <b>two languages</b>:"
  );
}

/** "Qaysi biri asosiy?" — tanlangan ikki tilda. */
export function chooseMainText(a: Lang, b: Lang): string {
  const q: Record<Lang, string> = {
    uz: "🇺🇿 Qaysi biri <b>asosiy tilingiz</b> (yaxshi biladiganingiz)? Hikoya shu tilda bo'ladi, ichiga ikkinchi tilning so'zlari qo'shiladi.",
    ru: "🇷🇺 Какой язык ваш <b>основной</b> (который вы хорошо знаете)? История будет на нём, а слова второго языка — внутри.",
    en: "🇬🇧 Which is your <b>main language</b> (the one you know well)? Stories will be in it, with words of the other language inside.",
  };
  return `${q[a]}\n\n${q[b]}`;
}
export const CONTINUE_BTN = "➡️ Davom / Далее / Next";
