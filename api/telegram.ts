import { waitUntil } from "@vercel/functions";
import { handleUpdate, type TgUpdate } from "../lib/bot.js";
import { webhookSecret } from "../lib/telegram.js";

// Telegram har bir xabarni shu manzilga yuboradi.
export async function POST(request: Request): Promise<Response> {
  const secret = request.headers.get("x-telegram-bot-api-secret-token");
  if (secret !== (await webhookSecret())) return new Response("forbidden", { status: 403 });

  const update = (await request.json().catch(() => null)) as TgUpdate | null;
  // Telegram'ga darhol "OK" qaytaramiz, ishni fonda davom ettiramiz.
  if (update) waitUntil(handleUpdate(update));
  return new Response("ok");
}

export function GET(): Response {
  return new Response("Til-bot ishlayapti ✅", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
