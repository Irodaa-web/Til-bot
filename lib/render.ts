import type { Lang, Segment, Story } from "./types.js";
import { t } from "./i18n.js";

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Bo'laklarni tartibga keltiradi: rank'larni 1..M qilib qayta raqamlaydi. */
export function normalizeSegments(raw: Segment[]): Segment[] {
  const segs = raw
    .filter((s) => typeof s.text === "string" && s.text.length > 0)
    .map((s) => ({
      text: s.text,
      en: (s.en ?? "").trim(),
      rank: Number.isFinite(s.rank) ? Math.max(0, Math.floor(s.rank)) : 0,
      ...(Number.isInteger(s.s) ? { s: s.s } : {}),
      ...(typeof s.lm === "string" && s.lm ? { lm: s.lm } : {}),
      ...(typeof s.sl === "string" && s.sl && s.lm ? { sl: s.sl } : {}),
    }));
  const ranked = segs
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.en.length > 0 && s.rank > 0)
    .sort((a, b) => a.s.rank - b.s.rank || a.i - b.i);
  for (const s of segs) if (!s.en || s.rank <= 0) { s.en = ""; s.rank = 0; delete (s as Segment).lm; delete (s as Segment).sl; }
  ranked.forEach(({ s }, k) => (s.rank = k + 1));
  return segs;
}

export function rankedCount(segments: Segment[]): number {
  return segments.filter((s) => s.rank > 0).length;
}

/** Nechta bosqich bo'ladi (har bosqichda `step` ta yangi so'z). */
export function stageCount(total: number, step: number): number {
  return Math.max(1, Math.ceil(total / Math.max(1, step)));
}

/** `stage` bosqichida rank <= cutoff bo'lgan so'zlar inglizcha. */
export function cutoffFor(total: number, stage: number, step: number): number {
  return Math.min(total, Math.max(0, stage) * step);
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function joinSmart(parts: string[]): string {
  let out = "";
  for (const p of parts) {
    if (out && /[\p{L}\p{N}>]$/u.test(out) && /^[\p{L}\p{N}<]/u.test(p)) out += " ";
    out += p;
  }
  return out.replace(/[ \t]{2,}/g, " ").trim();
}

/** Bitta bo'laklar guruhini (gap yoki butun matn) so'zma-so'z chiqaradi. */
function renderWords(segments: Segment[], cut: number, prevCut: number, stage: number): string {
  let sentenceStart = true;
  const parts = segments.map((s) => {
    let out: string;
    if (s.rank > 0 && s.rank <= cut) {
      const word = escapeHtml(sentenceStart ? capitalize(s.en) : s.en);
      out = s.rank > prevCut && stage > 1 ? `<b><u>${word}</u></b>` : `<b>${word}</b>`;
      sentenceStart = false;
    } else {
      out = escapeHtml(s.text);
      if (s.rank > 0) sentenceStart = false;
      else if (/[.!?:«—]\s*$/.test(s.text)) sentenceStart = true;
      else if (/\S/.test(s.text)) sentenceStart = false;
    }
    return out;
  });
  return joinSmart(parts);
}

/**
 * Matnni Telegram HTML ko'rinishida chiqaradi. Yangi qo'shilgan so'zlar tagiga chiziladi.
 * Agar gap tarjimalari bo'lsa: gapning hamma so'zi inglizchaga o'tgach, o'sha gap
 * to'g'ri tartibdagi inglizcha gapga almashadi (grammatika buzilmasligi uchun).
 */
export function renderText(segments: Segment[], stage: number, step: number, sentences?: string[]): string {
  const total = rankedCount(segments);
  const cut = cutoffFor(total, stage, step);
  const prevCut = cutoffFor(total, stage - 1, step);
  if (!sentences?.length || segments.some((s) => s.s === undefined)) {
    return renderWords(segments, cut, prevCut, stage);
  }
  const groups: Segment[][] = [];
  for (const seg of segments) (groups[seg.s!] ??= []).push(seg);
  return groups
    .filter(Boolean)
    .map((g, i) => {
      const ranked = g.filter((x) => x.rank > 0);
      const done = ranked.length > 0 && ranked.every((x) => x.rank <= cut);
      const sentence = sentences[g[0].s!];
      if (done && sentence) {
        const fresh = ranked.some((x) => x.rank > prevCut) && stage > 1;
        return fresh ? `<b><u>${escapeHtml(sentence)}</u></b>` : `<b>${escapeHtml(sentence)}</b>`;
      }
      return renderWords(g, cut, prevCut, stage);
    })
    .map((t) => t.trim())
    .filter(Boolean)
    .join(" ");
}

const UZ_SUFFIX = /-(ga|ka|qa|da|ta|dan|tan|ni|ning)$/;

/** Hozir ko'rinib turgan tarjima so'zlar lug'ati (yangilari birinchi). */
export function dictionary(segments: Segment[], stage: number, step: number, base: Lang = "uz"): string[] {
  const total = rankedCount(segments);
  const cut = cutoffFor(total, stage, step);
  const prevCut = cutoffFor(total, stage - 1, step);
  const seen = new Set<string>();
  const rows: { line: string; fresh: boolean }[] = [];
  for (const s of segments) {
    if (s.rank === 0 || s.rank > cut) continue;
    // o'zbekcha qo'shimchani (school-ga) lug'atda ko'rsatmaymiz
    const tr = base === "uz" ? s.en.replace(UZ_SUFFIX, "") : s.en;
    const key = tr.toLowerCase();
    if (seen.has(key) || tr.toLowerCase() === s.text.toLowerCase()) continue;
    seen.add(key);
    rows.push({ line: `${escapeHtml(tr)} — ${escapeHtml(s.text.toLowerCase())}`, fresh: s.rank > prevCut });
  }
  return [...rows.filter((r) => r.fresh), ...rows.filter((r) => !r.fresh)].map((r) => (r.fresh ? `✨ ${r.line}` : `• ${r.line}`));
}

export function renderStory(
  story: Story, stage: number, step: number,
  opts: { showDict?: boolean; name?: string } = {},
): string {
  const ui: Lang = story.base ?? "uz";
  const target: Lang = story.target ?? "en";
  const tx = t(ui);
  const total = rankedCount(story.segments);
  const stages = stageCount(total, step);
  const cut = cutoffFor(total, stage, step);
  const lines = [
    `<b>${escapeHtml(story.title)}</b>`,
    "",
    renderText(story.segments, stage, step, story.sentences),
    "",
    `${tx.footer(cut, total, target, stage, stages)}  ·  ${story.level}`,
  ];

  if (opts.showDict) {
    const dict = dictionary(story.segments, stage, step, ui);
    lines.push("", tx.dictTitle);
    lines.push(dict.length ? dict.join("\n") : tx.dictEmpty);
  }

  if (stage >= stages) lines.push("", tx.done(opts.name ?? "", target));
  else if (stage === 1) lines.push("", tx.hintFirst);
  return lines.join("\n");
}
