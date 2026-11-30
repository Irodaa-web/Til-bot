# 🇬🇧 Til-bot — ingliz tilini "o'z-o'zidan" o'rgatadigan Telegram bot

Bot oddiy o'zbekcha hikoya yuboradi, ichida inglizcha so'zlar bo'ladi. Siz shunchaki
o'qiysiz, inglizcha so'zning ma'nosini esa gapning mazmunidan miyangiz o'zi topadi.

- **3 til**: 🇺🇿 o'zbek, 🇷🇺 rus, 🇬🇧 ingliz. Foydalanuvchi 2 tilni tanlaydi va qaysi biri
  asosiy ekanini aytadi: hikoya asosiy tilda, ichida ikkinchi tilning so'zlari (6 yo'nalish).
  Bot yozuvlari ham asosiy tilda.
- Daraja (A1–C1) va har bosqichda nechta yangi so'z almashishini foydalanuvchi tanlaydi
- ➡️ **Keyingisi** — so'zlar ko'payadi; gap to'liq o'tgach to'g'ri tarjimasiga aylanadi
- 🔄 **Yangisi**, 📖 **Lug'at** (tugma bilan), ⏹ **To'xtatish**, mavzuni o'zi yozish
- 👋 Telegram profilidagi **ism bilan** murojaat
- ⏰ **Kunlik eslatma** soat 20:00 da (Toshkent) — bugun shug'ullanmagan, lekin oxirgi
  7 kunda kirgan foydalanuvchilarga (Vercel Cron: `api/remind.ts`)
- 32 ta tayyor hikoya (faqat o'zbekcha → inglizcha); boshqa yo'nalishlarni AI yozadi

## Kompyuterda ishga tushirish (Windows / Mac)

**1. Node.js o'rnating (bir marta, bepul).**
https://nodejs.org → katta yashil **LTS** tugmasi → yuklab, "Next, Next, Install".

**2. Bot yarating.**
Telegram'da **@BotFather** → `/newbot` → nom bering → u sizga **token** beradi.

**3. Tokenni yozing.**
Shu papkadagi **`.env`** faylini Bloknot (Notepad) bilan oching va
`SHU_YERGA_TOKENNI_YOZING` o'rniga tokenni qo'ying:
```
TELEGRAM_BOT_TOKEN=123456789:AAH...
```
Saqlang. (Faylni ko'rmasangiz: Windows'da "Ko'rinish → Yashirin elementlar" ni yoqing.)

**4. Ishga tushiring.**
- Windows: **`start-windows.bat`** ga ikki marta bosing
- Mac: **`start-mac.command`** ga ikki marta bosing

Birinchi marta 1–2 daqiqa kerakli fayllarni yuklaydi. `✅ Bot ishga tushdi` yozuvi
chiqsa — Telegram'da botingizga `/start` yozing.

⚠️ Bot qora oyna ochiq va kompyuter yoqiq turganda ishlaydi. Oynani yopsangiz, bot to'xtaydi.

## Yangi hikoya qo'shish
`lib/offline.ts` faylida ro'yxat bor. Namunaga qarab yangisini yozing:
`[1|so'z|word]` — 1 raqami so'z qaysi navbatda inglizchaga o'tishini bildiradi.

## 🤖 Bepul AI agent (Google Gemini)
Agent ulansa, bot har safar **butunlay yangi hikoya** yozadi (40+ kundalik vaziyat, tasodifiy
qahramon va kayfiyat). Botga "futbol haqida" deb yozsangiz — o'sha mavzuda yozadi.

1. https://aistudio.google.com/apikey ga Google hisobingiz bilan kiring
2. **Create API key** → kalitni nusxalang (karta kerak emas)
3. `.env` ga yozing: `GEMINI_API_KEY=...` (Vercel'da: Settings → Environment Variables)

Bepul tarifda kunlik so'rovlar soni cheklangan. Limit tugasa yoki AI xato qilsa, bot o'zi
tayyor hikoyalarga o'tadi — foydalanuvchi buni sezmaydi.

## Grammatika
Inglizcha so'zlar o'zbekcha tartibda turgani uchun ("I tea drank") har bir gapning to'g'ri
tarjimasi saqlanadi: gapning hamma so'zi inglizchaga o'tgan zahoti u to'g'ri gapga almashadi
("I drank tea"). Oxirgi bosqichda butun hikoya to'g'ri inglizcha bo'ladi.

## Ixtiyoriy: kompyutersiz, 24/7 (Vercel)
`api/` papkasi Vercel uchun. Vercel'ga joylab, `TELEGRAM_BOT_TOKEN` ni qo'shib,
`https://<loyiha>.vercel.app/api/setup` ni bir marta ochsangiz, bot kompyutersiz ishlaydi.
