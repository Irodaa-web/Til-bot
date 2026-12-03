import { createHash } from "node:crypto";
import { head, put } from "@vercel/blob";
import type { Lang } from "./types.js";

/**
 * Server ovozi (TTS): telefonda shu tilning ovozi bo'lmasa (masalan iPhone'da o'zbekcha),
 * ovozni Gemini yaratadi. Har bir matn bir marta yaratiladi va Blob'da saqlanadi —
 * keyingi safar darhol, AI'siz beriladi.
 */
const LANG_NAME: Record<Lang, string> = { uz: "Uzbek", ru: "Russian", en: "English" };

/** Kalit bilan ochiq TTS modellari (ro'yxatni /api/setup yoki Gemini models API bilan tekshiring). */
const TTS_MODELS = ["gemini-3.8-flash-tts", "gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts", "gemini-3.8-flash-lite-tts"];

export let lastTtsModel = "";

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

async function geminiTts(text: string, lang: Lang): Promise<Buffer | null> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  const prompt = `Read aloud in ${LANG_NAME[lang]} with natural native ${LANG_NAME[lang]} pronunciation, clearly and a little slowly: ${text}`;
  for (const model of TTS_MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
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
      lastTtsModel = model;
      return pcmToWav(Buffer.from(part.inlineData.data, "base64"), rate);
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
  const path = `tts/${lang}/${createHash("sha1").update(clean).digest("hex")}.wav`;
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
