import { t } from "./i18n.js";
import { activeOn, claimReminderRun, listUsers, tashkentDate } from "./store.js";
import { appLink, tg, type Keyboard } from "./telegram.js";
import { countWords } from "./words.js";

/** Oxirgi necha kun ichida kirgan foydalanuvchilarga eslatma boradi. */
const RECENT_DAYS = 7;

/**
 * Kunlik eslatma: bugun shug'ullanmagan, lekin oxirgi 7 kunda kirgan foydalanuvchilarga
 * ismi bilan xabar yuboradi. Kuniga faqat bir marta ishlaydi (qayta chaqirilsa — hech narsa qilmaydi).
 */
export async function runReminders(now = Date.now()): Promise<{ sent: number; skipped: number; already?: boolean }> {
  const today = tashkentDate(0, now);
  if (!(await claimReminderRun(today))) return { sent: 0, skipped: 0, already: true };

  const activeToday = await activeOn(today);
  const recent = new Set<number>();
  for (let i = 1; i < RECENT_DAYS; i++) for (const id of await activeOn(tashkentDate(i, now))) recent.add(id);

  let sent = 0;
  let skipped = 0;
  for (const [chatId, prefs] of await listUsers()) {
    if (activeToday.has(chatId) || !recent.has(chatId)) {
      skipped++;
      continue;
    }
    const chat = await tg.getChat(chatId);
    const name = chat?.first_name ?? "";
    const tx = t(prefs.base);
    const due = (await countWords(chatId).catch(() => ({ due: 0 }))).due;
    // tugmalar ilovani ochadi (ilova bo'lmasa — chatdagi zaxira)
    const appUrlNow = appLink({ tab: "story" });
    const kb: Keyboard = [[appUrlNow
      ? { text: tx.btnContinue, web_app: { url: appUrlNow } }
      : { text: tx.btnContinue, callback_data: `r:${prefs.level}:${prefs.step}` }]];
    const cardsUrl = appLink({ cards: 1 });
    if (due > 0 && cardsUrl) kb.push([{ text: tx.btnCards, web_app: { url: cardsUrl } }]);
    const text = tx.reminder(name, prefs.target) + (due > 0 ? `\n\n${tx.reminderDue(due)}` : "");
    const res = await tg.send(chatId, text, kb);
    if (res) sent++;
    else skipped++; // botni bloklagan bo'lishi mumkin
    await new Promise((r) => setTimeout(r, 50)); // Telegram limitlariga hurmat
  }
  console.log(`remind: ${today} — yuborildi ${sent}, o'tkazildi ${skipped}`);
  return { sent, skipped };
}
