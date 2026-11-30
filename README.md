# 🇬🇧 Til-bot — ingliz tilini "o'z-o'zidan" o'rgatadigan Telegram bot

Bot oddiy o'zbekcha hikoya yuboradi, ichida inglizcha so'zlar bo'ladi. Siz shunchaki
o'qiysiz, inglizcha so'zning ma'nosini esa gapning mazmunidan miyangiz o'zi topadi.

- Daraja: A1, A2, B1, B2, C1
- ➡️ **Keyingisi** — o'sha matn, lekin inglizcha so'zlar ko'proq (4 bosqich)
- 🔄 **Yangisi** — boshqa hikoya (takrorlanmaydi)
- **To'liq bepul**: 32 ta tayyor hikoya ichida bor, hech qanday pullik kalit shart emas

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

## Ixtiyoriy: AI agent (pullik)
`.env` ga `ANTHROPIC_API_KEY` yozilsa, bot har safar Claude yordamida butunlay yangi
hikoya yozadi. Bo'sh qoldirilsa — bepul tayyor hikoyalar ishlaydi.

## Ixtiyoriy: kompyutersiz, 24/7 (Vercel)
`api/` papkasi Vercel uchun. Vercel'ga joylab, `TELEGRAM_BOT_TOKEN` ni qo'shib,
`https://<loyiha>.vercel.app/api/setup` ni bir marta ochsangiz, bot kompyutersiz ishlaydi.
