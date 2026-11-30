/**
 * Botni o'z kompyuteringizda ishga tushirish (sayt/server kerak emas).
 *   1) .env fayliga TELEGRAM_BOT_TOKEN ni yozing
 *   2) npm install   (faqat birinchi marta)
 *   3) npm start
 * Kompyuter yoqiq va internet bor ekan, bot ishlaydi.
 */
try {
  process.loadEnvFile(".env");
} catch {
  console.error("❌ .env fayli topilmadi. Uni shu papkada yarating va TELEGRAM_BOT_TOKEN=... deb yozing.");
  process.exit(1);
}

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
if (!token || token.includes("SHU_YERGA")) {
  console.error("❌ .env faylida TELEGRAM_BOT_TOKEN yozilmagan. @BotFather bergan tokenni qo'ying.");
  process.exit(1);
}

const { handleUpdate } = await import("./lib/bot.js");
const { tg } = await import("./lib/telegram.js");
const api = (method: string, body: object = {}) =>
  fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).then((r) => r.json() as Promise<any>);

const me = await api("getMe");
if (!me.ok) {
  console.error("❌ Token noto'g'ri:", me.description);
  process.exit(1);
}
await api("deleteWebhook"); // agar oldin serverga ulangan bo'lsa, uzib qo'yamiz
await tg.setCommands();
console.log("Til-bot v5 (3 til + kunlik eslatma)");
console.log(`✅ Bot ishga tushdi: https://t.me/${me.result.username}`);
const { agentName } = await import("./lib/agent.js");
const agent = agentName();
console.log(agent ? `🤖 Agent: ${agent === "gemini" ? "Google Gemini (bepul)" : "Claude"} ulangan` : "📚 Rejim: tayyor hikoyalar (agent ulanmagan)");
console.log("To'xtatish uchun: Ctrl + C");

// Kunlik eslatma: har kuni soat 20:00 dan keyin (Toshkent vaqti) bir marta
const { runReminders } = await import("./lib/remind.js");
setInterval(() => {
  const hour = new Date(Date.now() + 5 * 3600_000).getUTCHours();
  if (hour >= 20) runReminders().catch((e) => console.warn("Eslatma xatosi:", e));
}, 10 * 60_000);

let offset = 0;
for (;;) {
  try {
    const res = await api("getUpdates", { offset, timeout: 30, allowed_updates: ["message", "callback_query"] });
    if (!res.ok) {
      console.warn("Telegram:", res.description);
      await new Promise((r) => setTimeout(r, 3000));
      continue;
    }
    for (const update of res.result) {
      offset = update.update_id + 1;
      void handleUpdate(update);
    }
  } catch (e) {
    console.warn("Internet bilan muammo, qayta urinyapman...", (e as Error).message);
    await new Promise((r) => setTimeout(r, 5000));
  }
}
