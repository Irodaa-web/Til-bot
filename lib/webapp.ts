import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Telegram Mini App foydalanuvchisini tekshirish.
 * Ilova har so'rovda Telegram bergan `initData` ni yuboradi; uni bot tokeni bilan
 * imzolanganini tekshiramiz (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app).
 */
export interface WebAppUser {
  id: number;
  first_name?: string;
  language_code?: string;
}

export function verifyInitData(
  initData: string, token = process.env.TELEGRAM_BOT_TOKEN ?? "", maxAgeSec = 24 * 3600, now = Date.now(),
): WebAppUser | null {
  if (!initData || !token) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const check = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const expected = createHmac("sha256", secret).update(check).digest("hex");
  if (expected.length !== hash.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(hash))) return null;
  const authDate = Number(params.get("auth_date"));
  if (!authDate || now / 1000 - authDate > maxAgeSec) return null;
  try {
    const user = JSON.parse(params.get("user") ?? "null");
    return user && Number.isInteger(user.id) ? user : null;
  } catch {
    return null;
  }
}

/** Ketma-ket kunlar (streak): bugun yoki kecha tugagan uzluksiz kunlar soni. */
export function streak(dates: Iterable<string>, today: string): number {
  const set = new Set(dates);
  const day = (iso: string, back: number) => new Date(Date.parse(iso) - back * 86400_000).toISOString().slice(0, 10);
  let start = set.has(today) ? 0 : 1; // bugun hali kirmagan bo'lsa, kechadan sanaymiz
  let n = 0;
  while (set.has(day(today, start + n))) n++;
  return n;
}
