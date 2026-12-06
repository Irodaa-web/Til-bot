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
  const n = Math.floor(pcm.length / 2), fl = Math.round(rate * 0.02);
  const rows: string[] = [];
  let peak = 1;
  const fr: [number, number][] = [];
  for (let a = 0; a < n; a += fl) {
    const b = Math.min(n, a + fl); let e = 0, z = 0, prev = 0;
    for (let i = a; i < b; i++) { const v = pcm.readInt16LE(i * 2); e += v * v; if (i > a && (v >= 0) !== (prev >= 0)) z++; prev = v; }
    const rms = Math.sqrt(e / (b - a)); peak = Math.max(peak, rms); fr.push([rms, z / (b - a)]);
  }
  fr.forEach(([r, z], i) => { if ((fr.length - i) * 0.02 <= 1.2) rows.push(`${(i * 0.02).toFixed(2)}s ${Math.round(r)} z${z.toFixed(2)}`); });
  return `rate ${rate}, ${(n / rate).toFixed(2)} s, peak ${Math.round(peak)}\n` + rows.join("\n");
}

/**
 * Ovoz oxiridagi shovqinni ("ratsiya"/eski televizor shovqini) olib tashlaydi.
 * Gemini ovozi ko'pincha shunday tugaydi: nutq → 0.2+ s to'liq jimlik → oxirida 0.1–0.3 s baland, uzuq-uzuq shovqin.
 * Shuning uchun oxirgi 0.4 s ichidagi shunday bo'lak jimlik boshidan 0.1 s keyin kesiladi. So'ng ortiqcha jimlik qisqartiriladi va oxiri asta pasaytiriladi.
 * Gap ichidagi qisqa pauzalar (so'zlar orasida) bunchalik uzun va to'liq jim bo'lmaydi.
 */
export function trimTail(pcm: Buffer, rate = 24000): { pcm: Buffer; cutMs: number } {
  const n = Math.floor(pcm.length / 2);
  if (!n) return { pcm, cutMs: 0 };
  const fl = Math.max(1, Math.round((rate * FRAME_MS) / 1000));
  const nf = Math.ceil(n / fl);
  const SILENT = 300; // ~1% to'liq balandlikdan
  const silent: boolean[] = [];
  const rmsF: number[] = [];
  for (let f = 0; f < nf; f++) {
    const a = f * fl, b = Math.min(n, a + fl);
    let e = 0;
    for (let i = a; i < b; i++) { const v = pcm.readInt16LE(i * 2); e += v * v; }
    const r = Math.sqrt(e / (b - a));
    rmsF.push(r); silent.push(r < SILENT);
  }
  const ms = (frames: number) => frames * FRAME_MS;
  let endF = nf;
  // 1) oxirgi shovqin bo'lagi: [nutq] [jimlik ≥ 120 ms] [≤ 400 ms chirsillash, ichida qisqa jimliklar bo'lishi mumkin].
  //    Eng oxirgi shunday uzun jimlik topiladi. Oddiy so'z bilan adashmaslik uchun: oxirgi bo'lak nutqdan ancha baland
  //    bo'lishi yoki jimlik ≥ 250 ms bo'lishi kerak.
  for (let e = nf; e > 0; ) {
    // e dan oldingi jimlik qatorini topamiz
    let j = e - 1;
    while (j >= 0 && !silent[j]) j--;
    if (j < 0) break;
    const runEnd = j + 1;
    while (j >= 0 && silent[j]) j--;
    const runStart = j + 1, gap = runEnd - runStart, tail = nf - runEnd;
    if (ms(tail) > 400 || j < 0) break;
    if (tail > 0 && ms(gap) >= 120) {
      const speechMax = Math.max(...rmsF.slice(0, runStart));
      const tailMax = Math.max(...rmsF.slice(runEnd));
      if (tailMax >= 1.5 * speechMax || ms(gap) >= 250) {
        endF = runStart + Math.min(gap, Math.round(100 / FRAME_MS));
        break;
      }
    }
    e = runStart;
  }
  // 2) oxirida 150 ms dan ortiq jimlik qoldirmaymiz
  if (endF === nf) {
    let j = nf - 1;
    while (j >= 0 && silent[j]) j--;
    if (j >= 0) endF = Math.min(nf, j + 1 + Math.round(150 / FRAME_MS));
  }
  const end = Math.min(n, endF * fl);
  const out = Buffer.from(pcm.subarray(0, end * 2));
  // 3) oxiri asta pasayadi (chertish bo'lmasin)
  const fade = Math.min(end, Math.round(rate * 0.03));
  for (let k = 0; k < fade; k++) {
    const idx = end - fade + k;
    out.writeInt16LE(Math.round(out.readInt16LE(idx * 2) * ((fade - k) / fade)), idx * 2);
  }
  return { pcm: out, cutMs: Math.round(((n - end) / rate) * 1000) };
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
  // "tts5/" — eski ovozlar (ko'rsatma o'qilgan yoki oxirida shovqin bor) endi ishlatilmaydi
  const path = `tts5/${lang}/${createHash("sha1").update(clean).digest("hex")}.wav`;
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
