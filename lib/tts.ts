import { createHash } from "node:crypto";
import { head, put } from "@vercel/blob";
import type { Lang } from "./types.js";

/**
 * Server ovozi (TTS): telefonda shu tilning ovozi bo'lmasa (masalan iPhone'da o'zbekcha),
 * ovozni Gemini yaratadi. Har bir matn bir marta yaratiladi va Blob'da saqlanadi —
 * keyingi safar darhol, AI'siz beriladi.
 */
/** Kalit bilan ochiq TTS modellari (ro'yxatni /api/setup yoki Gemini models API bilan tekshiring). */
const TTS_MODELS = ["gemini-3.8-flash-tts", "gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts", "gemini-3.8-flash-lite-tts"];

export let lastTtsModel = "";
/** Oxirgi yaratilgan ovoz haqida (sozlash sahifasida ko'rsatish uchun): uzunligi va oxiridan kesilgan shovqin. */
export let lastTtsInfo = "";

const FRAME_MS = 20;
/** VAQTINCHALIK tashxis: oxirgi xom ovozning 50 ms bo'laklari (kuch % / o'tish soni). */
export let lastRawProfile = "";
function profile(pcm: Buffer, rate: number): string {
  const n = Math.floor(pcm.length / 2), fl = Math.round(rate * 0.05);
  const rows: string[] = [];
  let peak = 1;
  const fr: [number, number][] = [];
  for (let a = 0; a < n; a += fl) {
    const b = Math.min(n, a + fl); let e = 0, z = 0, prev = 0;
    for (let i = a; i < b; i++) { const v = pcm.readInt16LE(i * 2); e += v * v; if (i > a && (v >= 0) !== (prev >= 0)) z++; prev = v; }
    const rms = Math.sqrt(e / (b - a)); peak = Math.max(peak, rms); fr.push([rms, z / (b - a)]);
  }
  fr.forEach(([r, z], i) => rows.push(`${(i * 0.05).toFixed(2)}s ${Math.round((r / peak) * 100)}% z${z.toFixed(2)}`));
  return `rate ${rate}, ${(n / rate).toFixed(2)} s, peak ${Math.round(peak)}\n` + rows.join("\n");
}

/**
 * Ovoz oxiridagi shovqinni ("ratsiya"/eski televizor shovqini) olib tashlaydi.
 * Nutq (unli tovushlar) — kuchli va past chastotali: o'tish soni (zero-crossing) kam.
 * Shovqin — keng polosali: o'tish soni juda ko'p. Oxirgi aniq nutq bo'lagidan keyin
 * 200 ms qoldiriladi (so'z oxiridagi "s", "t" kabi undoshlar uchun), qolgani kesiladi
 * va oxiri 120 ms davomida asta pasaytiriladi (chertish bo'lmasin).
 */
export function trimTail(pcm: Buffer, rate = 24000): { pcm: Buffer; cutMs: number } {
  const n = Math.floor(pcm.length / 2);
  if (!n) return { pcm, cutMs: 0 };
  const s = new Int16Array(n);
  for (let i = 0; i < n; i++) s[i] = pcm.readInt16LE(i * 2);
  const fl = Math.max(1, Math.round((rate * FRAME_MS) / 1000));
  const frames: { rms: number; zcr: number }[] = [];
  for (let f = 0; f * fl < n; f++) {
    const a = f * fl, b = Math.min(n, a + fl);
    let e = 0, z = 0;
    for (let i = a; i < b; i++) {
      e += s[i] * s[i];
      if (i > a && (s[i] >= 0) !== (s[i - 1] >= 0)) z++;
    }
    frames.push({ rms: Math.sqrt(e / (b - a)), zcr: z / Math.max(1, b - a - 1) });
  }
  const peak = Math.max(...frames.map((f) => f.rms));
  if (peak < 1) return { pcm, cutMs: 0 };
  let last = -1;
  frames.forEach((f, i) => { if (f.rms >= 0.1 * peak && f.zcr < 0.2) last = i; });
  if (last < 0) return { pcm, cutMs: 0 }; // nutq topilmadi — tegmaymiz
  const end = Math.min(n, (last + 1) * fl + Math.round(rate * 0.2));
  const out = s.slice(0, end);
  const fade = Math.min(end, Math.round(rate * 0.12));
  for (let i = 0; i < fade; i++) {
    const k = end - fade + i;
    out[k] = Math.round(out[k] * ((fade - i) / fade) ** 2);
  }
  // oxiriga qisqa jimlik — pleyer oxirgi bo'lakni "chertmasin"
  const tail = Math.round(rate * 0.05);
  const res = Buffer.alloc((end + tail) * 2);
  for (let i = 0; i < end; i++) res.writeInt16LE(out[i], i * 2);
  return { pcm: res, cutMs: Math.round(((n - end) / rate) * 1000) };
}

/** PCM (16-bit, mono) ni brauzer o'qiy oladigan WAV faylga o'raydi. */
export function pcmToWav(pcm: Buffer, rate = 24000): Buffer {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

/**
 * Ovoz matnga nisbatan haddan tashqari uzunmi (sekin o'qishni ham hisobga olib, ~8 harf/soniya + 2 soniya jimlik).
 * Masalan "kitchen" uchun 3 soniyadan uzun ovoz — model so'zdan boshqa narsa ham aytgan.
 */
export const tooLong = (seconds: number, text: string): boolean => seconds > 2 + text.length / 8;

export async function geminiTts(text: string, lang: Lang): Promise<Buffer | null> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  // Faqat matnning o'zi yuboriladi: ko'rsatma ("Read aloud ...") qo'shilsa, model uni ham ovoz chiqarib o'qib yuborardi.
  for (const model of TTS_MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts: [{ text }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } },
          },
        }),
        signal: AbortSignal.timeout(20_000),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok) {
        console.warn(`tts: ${model} HTTP ${res.status}: ${data?.error?.message ?? ""}`);
        continue;
      }
      const part = (data?.candidates?.[0]?.content?.parts ?? []).find((p: any) => p.inlineData?.data);
      if (!part) {
        console.warn(`tts: ${model} audio qaytarmadi`);
        continue;
      }
      const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType ?? "")?.[1]) || 24000;
      const pcm = Buffer.from(part.inlineData.data, "base64");
      if (tooLong(pcm.length / (2 * rate), text)) {
        // ovoz matndan ancha uzun — model ortiqcha narsa gapirgan; bunday ovozni saqlamaymiz
        console.warn(`tts: ${model} ortiqcha uzun ovoz (${(pcm.length / (2 * rate)).toFixed(1)} s)`);
        continue;
      }
      lastRawProfile = profile(pcm, rate);
      const clean = trimTail(pcm, rate);
      lastTtsModel = model;
      lastTtsInfo = `${(pcm.length / (2 * rate)).toFixed(1)} s, oxiridan ${clean.cutMs} ms kesildi`;
      return pcmToWav(clean.pcm, rate);
    } catch (e) {
      console.warn(`tts: ${model} ulanmadi: ${(e as Error).message}`);
    }
  }
  return null;
}

/** Matn uchun ovoz fayli manzili (avval saqlanganini qaytaradi, bo'lmasa yaratadi). */
export async function ttsUrl(text: string, lang: Lang): Promise<string | null> {
  const clean = text.trim().slice(0, 300);
  if (!clean || !process.env.BLOB_READ_WRITE_TOKEN) return null;
  // "tts3/" — eski ovozlar (ko'rsatma o'qilgan yoki oxirida shovqin bor) endi ishlatilmaydi
  const path = `tts3/${lang}/${createHash("sha1").update(clean).digest("hex")}.wav`;
  try {
    return (await head(path)).url;
  } catch {
    /* hali yaratilmagan */
  }
  const wav = await geminiTts(clean, lang);
  if (!wav) return null;
  const blob = await put(path, wav, { access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "audio/wav" });
  return blob.url;
}
