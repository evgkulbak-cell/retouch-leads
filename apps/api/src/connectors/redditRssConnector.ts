import type { RawLead } from "../types.js";
import type { LeadConnector } from "./types.js";

const feedUrls = ["https://www.reddit.com/r/PhotoshopRequest/new.rss"];

function tag(entry: string, name: string): string | undefined {
  const match = entry.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`));
  return match?.[1]?.trim();
}

function attr(entry: string, name: string, attrName: string): string | undefined {
  const match = entry.match(new RegExp(`<${name}[^>]*${attrName}="([^"]+)"[^>]*\\/?>(?:<\\/${name}>)?`));
  return match?.[1]?.trim();
}

function decodeEntities(value: string): string {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function htmlToText(value: string): string {
  return decodeEntities(value)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractRequestText(content: string, fallback: string): string {
  const decoded = decodeEntities(content);
  const markdownBlock = decoded.match(/<!-- SC_OFF --><div class="md">([\s\S]*?)<\/div><!-- SC_ON -->/);
  return htmlToText(markdownBlock?.[1] ?? decoded) || fallback;
}

function detectBudget(text: string): string | undefined {
  const match = text.match(/(?:will pay|can tip|paid|tip)\s*[:\-]?\s*([$€£]\s?\d+(?:\.\d+)?|\d+\s?(?:usd|cad|eur|gbp))/i);
  return match?.[0];
}

export const redditRssConnector: LeadConnector = {
  source: {
    id: "reddit-photoshoprequest",
    title: "Reddit PhotoshopRequest",
    kind: "watchlist",
    languages: ["en"],
    enabled: true,
    method: "Public Atom/RSS feed for r/PhotoshopRequest",
    notes: "Быстрый EN-поток Photoshop/photo edit requests без OAuth. Для production лучше перейти на официальный Data API."
  },
  async collect() {
    const leads: RawLead[] = [];

    for (const feedUrl of feedUrls) {
      const response = await fetch(feedUrl, {
        headers: {
          "User-Agent": "retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`Reddit RSS ${response.status}`);
      }

      const xml = await response.text();
      const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((match) => match[1]);

      for (const entry of entries.slice(0, 25)) {
        const title = decodeEntities(tag(entry, "title") ?? "Photoshop request");
        const content = extractRequestText(tag(entry, "content") ?? "", title);
        const id = tag(entry, "id") ?? attr(entry, "link", "href") ?? title;
        const url = attr(entry, "link", "href");
        const author = tag(entry, "name")?.replace(/^\/u\//, "");
        const postedAt = tag(entry, "published") ?? tag(entry, "updated") ?? new Date().toISOString();
        const fullText = `${title}\n${content}`;

        leads.push({
          sourceId: "reddit-photoshoprequest",
          externalId: id,
          title,
          body: content || title,
          url,
          author,
          budget: detectBudget(fullText),
          postedAt,
          languageHint: "en",
          metadata: {
            source: "reddit",
            feedUrl
          }
        });
      }
    }

    return leads;
  }
};
