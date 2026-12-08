/** Telegram Bot API uchun kichik yordamchi. */
export type InlineButton = { text: string; callback_data: string } | { text: string; web_app: { url: string } };
export type Keyboard = InlineButton[][];

async function call(method: string, body: Record<string, unknown>): Promise<any> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN yo'q");
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) console.warn(`telegram ${method} failed:`, data.description);
  return data.result;
}

const kb = (keyboard?: Keyboard) => (keyboard ? { inline_keyboard: keyboard } : undefined);

export const tg = {
  send: (chat_id: number, text: string, keyboard?: Keyboard) =>
    call("sendMessage", {
      chat_id, text, parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: kb(keyboard),
    }),
  edit: (chat_id: number, message_id: number, text: string, keyboard?: Keyboard) =>
    call("editMessageText", {
      chat_id, message_id, text, parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: kb(keyboard),
    }),
  clearButtons: (chat_id: number, message_id: number) =>
    call("editMessageReplyMarkup", { chat_id, message_id, reply_markup: { inline_keyboard: [] } }),
  answer: (callback_query_id: string, text?: string, alert = false) =>
    call("answerCallbackQuery", { callback_query_id, text, ...(alert ? { show_alert: true } : {}) }),
  typing: (chat_id: number) => call("sendChatAction", { chat_id, action: "typing" }),
  /** Chat pastidagi doimiy "Menu" tugmasi — Mini App'ni ochadi. */
  setMenuButton: (text: string, url: string) =>
    call("setChatMenuButton", { menu_button: { type: "web_app", text, web_app: { url } } }),
  getChat: (chat_id: number): Promise<{ first_name?: string } | undefined> => call("getChat", { chat_id }),
  setWebhook: (url: string, secret_token: string) =>
    call("setWebhook", { url, secret_token, allowed_updates: ["message", "callback_query"], drop_pending_updates: true }),
  setCommands: () =>
    call("setMyCommands", {
      commands: [
        { command: "start", description: "Boshlash / Начать / Start" },
        { command: "lang", description: "Tillar / Языки / Languages" },
        { command: "new", description: "Yangi matn" },
        { command: "level", description: "Darajani o'zgartirish" },
        { command: "words", description: "So'z sonini o'zgartirish" },
      ],
    }),
};

/** Botning @username'i (do'stga duel havolasi uchun) — bir marta so'raladi. */
let username: Promise<string | null> | null = null;
export function botUsername(): Promise<string | null> {
  if (process.env.BOT_USERNAME) return Promise.resolve(process.env.BOT_USERNAME.replace(/^@/, ""));
  username ??= call("getMe", {}).then((r) => (typeof r?.username === "string" ? r.username : null)).catch(() => null)
    .then((u) => { if (!u) username = null; return u; });
  return username;
}
/** Do'stni duelga chaqirish havolasi: botda /start duel_<id> → ilovada shu poygaga qarshi. */
export async function duelLink(runId: string): Promise<string | null> {
  const u = await botUsername();
  return u ? `https://t.me/${u}?start=duel_${runId}` : null;
}

/** Webhook maxfiy so'zi: bot tokenidan hosil qilinadi (alohida sozlash shart emas). */
export async function webhookSecret(): Promise<string> {
  const token = process.env.TELEGRAM_BOT_TOKEN ?? "";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("til-bot:" + token));
  return Buffer.from(digest).toString("hex").slice(0, 48);
}

/** Mini App manzili (Vercel'da avtomatik; boshqa joyda APP_URL bilan beriladi). */
export function appUrl(): string | null {
  if (process.env.APP_URL) return process.env.APP_URL;
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return host ? `https://${host}/app.html` : null;
}

/**
 * Ilovaga havola. Har yangilanishda versiya (`v`) o'zgaradi — Telegram eski nusxani
 * xotiradan ochib qo'ymasligi uchun.
 */
export function appLink(params: Record<string, string | number> = {}): string | null {
  const base = appUrl();
  if (!base) return null;
  const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const v = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || process.env.VERCEL_DEPLOYMENT_ID?.slice(-7);
  if (v) q.set("v", v);
  const qs = q.toString();
  return qs ? `${base}${base.includes("?") ? "&" : "?"}${qs}` : base;
}
