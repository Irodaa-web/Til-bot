import { runReminders } from "../lib/remind.js";

// Vercel Cron har kuni chaqiradi (vercel.json). Kuniga bir martadan ko'p ishlamaydi.
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("forbidden", { status: 403 });
  }
  const result = await runReminders();
  return Response.json(result);
}
