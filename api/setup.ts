import { agentName } from "../lib/agent.js";
import { allStats, isBad, MIN_N, type ItemStat } from "../lib/itemstats.js";
import { appLink, tg, webhookSecret } from "../lib/telegram.js";
import { lastTtsInfo, lastTtsModel, ttsUrl } from "../lib/tts.js";
import { countWords, deleteWord, reviewWord, saveWord } from "../lib/words.js";
import { getDb, useMongo } from "../lib/mongo.js";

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

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const r2 = (x: number | null) => (x === null ? "—" : x.toFixed(2));

/** 📊 Savollar statistikasi (shaxsiy ma'lumotsiz): imtihon bo'limlari, test to'plami, tushunish savollari. */
async function statsPage(): Promise<string> {
  try {
    const all = await allStats();
    const row = (s: ItemStat) => `<tr${s.kind !== "exam" && isBad(s, s.kind === "test" ? 0.15 : 0.2) ? ' style="background:#fdd"' : ""}><td>${esc(s.label)}</td><td>${s.n}</td><td>${pct(s.p)}</td><td>${r2(s.rpb)}</td></tr>`;
    const table = (title: string, rows: string[], note: string) => `<h3>${title}</h3><p style="font-size:14px;color:#666">${note}</p>
      ${rows.length ? `<table border="1" cellpadding="4" style="border-collapse:collapse;font-size:14px"><tr><th>Savol</th><th>n</th><th>p</th><th>r<sub>pb</sub></th></tr>${rows.join("")}</table>` : "<p>Hali ma'lumot yo'q.</p>"}`;
    const exam = all.filter((s) => s.kind === "exam").sort((a, b) => a.label.localeCompare(b.label));
    const test = all.filter((s) => s.kind === "test").sort((a, b) => a.label.localeCompare(b.label));
    const quiz = all.filter((s) => s.kind === "quiz");
    const quizBad = quiz.filter((s) => isBad(s)).sort((a, b) => (a.rpb ?? 0) - (b.rpb ?? 0));
    return `<h2>📊 Savollar statistikasi</h2>
      <p style="font-size:14px">p — to'g'ri javob ulushi (qiyinlik). r<sub>pb</sub> — ajrata olish: kuchli o'quvchilar shu savolni yaxshiroq yechadimi (0.2+ yaxshi, manfiy — savol yoki javob kaliti xato). Qizil — ${MIN_N}+ javobdan keyin yomon chiqqan, avtomatik chetlatiladi.</p>
      ${table("🎓 Imtihon bo'limlari", exam.map(row), "Har imtihon yangi savollar bilan tuziladi, shuning uchun til, daraja va bo'lim bo'yicha jamlangan. n — javoblar soni. Juda past p bo'lim juda qiyinligini ko'rsatadi.")}
      ${table("🧪 Daraja testi — tayyor to'plam", test.map(row), "AI band bo'lganda ishlatiladigan 30 ta savol.")}
      ${table("🧠 Tushunish savollari — yomonlari", quizBad.slice(0, 100).map(row), `Jami kuzatilgan savollar: ${quiz.length}, ${MIN_N}+ javob olganlari: ${quiz.filter((s) => s.n >= MIN_N).length}, chetlatilganlar: ${quizBad.length}.`)}`;
  } catch (e) {
    console.error("stats failed", e);
    return "❌ Statistikani o'qib bo'lmadi.";
  }
}

/** 🗑 Haftalik liga olib tashlangan: bazadagi eski yozuvlarni o'chirish (bir marta; keyin hech narsa qilmaydi). */
async function dropOldLeague(): Promise<string> {
  if (!useMongo()) return "";
  try {
    const db = await getDb();
    const n = await db.collection("league").countDocuments();
    const w = await db.collection("wallets").updateMany({ prizeChecked: { $exists: true } }, { $unset: { prizeChecked: "" } });
    if (n) await db.collection("league").drop();
    return n || w.modifiedCount ? `<br>Eski haftalik liga: 🗑 ${n} ta yozuv o'chirildi (hamyonlardan ${w.modifiedCount} ta belgi)` : "";
  } catch (e) {
    console.error("league cleanup failed", e);
    return "<br>Eski haftalik liga: ⚠️ o'chirib bo'lmadi";
  }
}

// Bir marta oching: https://<loyiha>.vercel.app/api/setup — bot Telegram'ga ulanadi.
export async function GET(request: Request): Promise<Response> {
  const html = (body: string) =>
    new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;padding:24px;font-size:18px">${body}</body>`, {
      headers: { "content-type": "text/html; charset=utf-8" },
    });

  if (new URL(request.url).searchParams.get("stats")) return html(await statsPage());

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
  const league = await dropOldLeague();
  // o'zbekcha server ovozi sinovi (birinchi marta yaratiladi, keyin saqlangani olinadi)
  const t0 = Date.now();
  const ttsTest = await ttsUrl("Salom! Bugun havo juda yaxshi.", "uz").catch(() => null);
  const tts = ttsTest
    ? `✅ <a href="${ttsTest}">o'zbekcha namuna</a> (${Date.now() - t0} ms${lastTtsModel ? ", " + lastTtsModel + (lastTtsInfo ? ", " + lastTtsInfo : "") : ", saqlangan"})`
    : "⚠️ ishlamadi (GEMINI_API_KEY yoki Blob yo'q, yoki TTS modellari band)";
  return html(
    (ok ? `✅ Bot ulandi!<br><br>Webhook: <code>${url}</code>` : "❌ Ulanmadi — token to'g'rimi?") +
      `<br><br>Agent: ${agent}<br>Saqlash (Blob): ${blob}<br>Mini App: ${menu ? `✅ <a href="${app}">${app}</a>` : "⚠️ ulanmagan"}<br>MongoDB (so'zlar): ${mongo}${league}<br>Server ovozi (TTS): ${tts}<br><br>Endi Telegram'da botingizga <b>/start</b> yozing.`,
  );
}
