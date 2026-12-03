import { agentName } from "../lib/agent.js";
import { appLink, tg, webhookSecret } from "../lib/telegram.js";
import { lastTtsModel, ttsUrl } from "../lib/tts.js";
import { countWords, deleteWord, reviewWord, saveWord } from "../lib/words.js";

/** Haqiqiy bazada sinov: so'z saqlash -> takrorlash -> o'chirish (mavjud bo'lmagan foydalanuvchi -1 uchun). */
async function checkMongo(): Promise<string> {
  if (!process.env.MONGODB_URI) return "⚠️ MONGODB_URI yo'q";
  const t0 = Date.now();
  try {
    const { word } = await saveWord({
      chatId: -1, base: "uz", target: "en", tr: "test-ga", src: "sinov", example: "", exampleTr: "", storyId: "setup",
    });
    const again = await saveWord({
      chatId: -1, base: "uz", target: "en", tr: "test", src: "sinov", example: "", exampleTr: "", storyId: "setup",
    });
    const reviewed = await reviewWord(-1, word.id, true);
    const counts = await countWords(-1);
    const deleted = await deleteWord(-1, word.id);
    const ok = !again.created && reviewed?.box === 1 && counts.total === 1 && deleted;
    return ok ? `✅ ishlayapti (${Date.now() - t0} ms)` : "❌ sinov natijasi noto'g'ri — loglarni ko'ring";
  } catch (e) {
    console.error("setup: mongo check failed", e);
    return `❌ ulanmadi: ${String((e as Error).message).slice(0, 120)}`;
  }
}

// Bir marta oching: https://<loyiha>.vercel.app/api/setup — bot Telegram'ga ulanadi.
export async function GET(request: Request): Promise<Response> {
  const html = (body: string) =>
    new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;padding:24px;font-size:18px">${body}</body>`, {
      headers: { "content-type": "text/html; charset=utf-8" },
    });

  if (!process.env.TELEGRAM_BOT_TOKEN) {
    return html("❌ <b>TELEGRAM_BOT_TOKEN</b> topilmadi. Vercel → Settings → Environment Variables ga qo'shing va qayta deploy qiling.");
  }
  const host =
    process.env.VERCEL_PROJECT_PRODUCTION_URL ?? request.headers.get("x-forwarded-host") ?? new URL(request.url).host;
  const url = `https://${host}/api/telegram`;
  const ok = await tg.setWebhook(url, await webhookSecret());
  await tg.setCommands();
  const app = appLink();
  const menu = app ? await tg.setMenuButton("📱 Ilova", app) : false;
  const name = agentName();
  const agent = name
    ? `✅ ${name === "gemini" ? "Google Gemini (bepul)" : "Claude"} — har safar yangi hikoya`
    : "⚠️ GEMINI_API_KEY yo'q — bot tayyor hikoyalar bilan ishlaydi";
  const blob = process.env.BLOB_READ_WRITE_TOKEN ? "✅ ulangan" : "⚠️ ulanmagan";
  const mongo = await checkMongo();
  // o'zbekcha server ovozi sinovi (birinchi marta yaratiladi, keyin saqlangani olinadi)
  const t0 = Date.now();
  const ttsTest = await ttsUrl("Salom! Bugun havo juda yaxshi.", "uz").catch(() => null);
  const tts = ttsTest
    ? `✅ <a href="${ttsTest}">o'zbekcha namuna</a> (${Date.now() - t0} ms${lastTtsModel ? ", " + lastTtsModel : ", saqlangan"})`
    : "⚠️ ishlamadi (GEMINI_API_KEY yoki Blob yo'q, yoki TTS modellari band)";
  return html(
    (ok ? `✅ Bot ulandi!<br><br>Webhook: <code>${url}</code>` : "❌ Ulanmadi — token to'g'rimi?") +
      `<br><br>Agent: ${agent}<br>Saqlash (Blob): ${blob}<br>Mini App: ${menu ? `✅ <a href="${app}">${app}</a>` : "⚠️ ulanmagan"}<br>MongoDB (so'zlar): ${mongo}<br>Server ovozi (TTS): ${tts}<br><br>Endi Telegram'da botingizga <b>/start</b> yozing.`,
  );
}
