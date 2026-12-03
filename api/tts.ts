import { ttsUrl } from "../lib/tts.js";
import { isLang } from "../lib/types.js";
import { verifyInitData } from "../lib/webapp.js";

/**
 * GET /api/tts?lang=uz&text=...&init=<Telegram initData>
 * Ovoz faylini qaytaradi (saqlangan faylga yo'naltiradi). <audio src> to'g'ridan-to'g'ri ishlatadi,
 * shuning uchun foydalanuvchi tekshiruvi sarlavhada emas, manzilda keladi.
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (!verifyInitData(url.searchParams.get("init") ?? "")) return new Response("unauthorized", { status: 401 });
  const lang = url.searchParams.get("lang");
  const text = (url.searchParams.get("text") ?? "").trim();
  if (!isLang(lang) || !text || text.length > 300) return new Response("bad request", { status: 400 });
  const audio = await ttsUrl(text, lang);
  if (!audio) return new Response("tts unavailable", { status: 503 });
  return Response.redirect(audio, 302);
}
