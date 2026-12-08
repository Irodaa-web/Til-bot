import { t } from "./i18n.js";
import { activeOn, claimReminderRun, listUsers, tashkentDate } from "./store.js";
import { appLink, tg, type Keyboard } from "./telegram.js";
import { countWords } from "./words.js";
import { markNotified, shouldNotify, weakStatus, weakWords } from "./weak.js";

/** Oxirgi necha kun ichida kirgan foydalanuvchilarga eslatma boradi. */
const RECENT_DAYS = 7;

/**
 * Kunlik eslatma (oxirgi 7 kunda kirgan foydalanuvchilarga, kuniga ko'pi bilan bitta xabar):
 *   1) 🔁 qiyin so'zlarni takrorlash vaqti kelgan bo'lsa — shu haqda (o'quvchining aniqligiga qarab:
 *      ko'p xato qiladiganga har kuni, o'rtachaga 3 kunda bir, yaxshi topadiganga 4 kunda bir — lib/weak.ts);
 *   2) aks holda bugun shug'ullanmagan bo'lsa — oddiy eslatma.
 * Kuniga faqat bir marta ishlaydi (qayta chaqirilsa — hech narsa qilmaydi).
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
    if (!activeToday.has(chatId) && !recent.has(chatId)) {
      skipped++;
      continue;
    }
    const tx = t(prefs.base);
    const ws = await weakStatus(chatId, prefs.target, now).catch(() => null);
    if (ws && shouldNotify(ws, now)) {
      const reviewUrl = appLink({ review: 1 });
      if (reviewUrl) {
        const sample = (await weakWords(chatId, prefs.target, 4).catch(() => [])).map((w) => w.src);
        const chat = await tg.getChat(chatId);
        const res = await tg.send(chatId, tx.reminderWeak(chat?.first_name ?? "", ws.count, sample, ws.days), [[{ text: tx.btnWeak, web_app: { url: reviewUrl } }]]);
        if (res) { sent++; await markNotified(chatId, prefs.target).catch(() => {}); } else skipped++;
        await new Promise((r) => setTimeout(r, 50));
        continue;
      }
    }
    if (activeToday.has(chatId)) {
      skipped++;
      continue;
    }
    const chat = await tg.getChat(chatId);
    const name = chat?.first_name ?? "";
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
