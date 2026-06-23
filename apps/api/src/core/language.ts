import type { LeadLanguage } from "../types.js";

export function detectLanguage(text: string, hint?: LeadLanguage): LeadLanguage {
  if (hint && hint !== "unknown") {
    return hint;
  }

  const cyrillic = text.match(/[а-яё]/gi)?.length ?? 0;
  const latin = text.match(/[a-z]/gi)?.length ?? 0;

  if (cyrillic === 0 && latin === 0) {
    return "unknown";
  }

  if (cyrillic > 0 && latin > 0 && Math.min(cyrillic, latin) / Math.max(cyrillic, latin) > 0.2) {
    return "mixed";
  }

  return cyrillic > latin ? "ru" : "en";
}

export function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/\s+/g, " ")
    .replace(/[^\p{L}\p{N}\s$€₽£.-]/gu, " ")
    .trim();
}
