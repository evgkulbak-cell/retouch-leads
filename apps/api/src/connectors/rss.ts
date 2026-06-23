import { decodeHtml, htmlToText } from "./html.js";

export type RssItem = {
  title: string;
  link?: string;
  description?: string;
  guid?: string;
  pubDate?: string;
};

function textFromTag(block: string, tag: string): string | undefined {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));

  if (!match) {
    return undefined;
  }

  return htmlToText(match[1].replace(/<!\[CDATA\[|\]\]>/g, ""));
}

export function parseRssItems(xml: string): RssItem[] {
  const rssItems = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)]
    .map((match) => {
      const block = match[1];

      return {
        title: textFromTag(block, "title") ?? "",
        link: decodeHtml(textFromTag(block, "link") ?? "").trim() || undefined,
        description: textFromTag(block, "description"),
        guid: decodeHtml(textFromTag(block, "guid") ?? "").trim() || undefined,
        pubDate: textFromTag(block, "pubDate")
      };
    })
    .filter((item) => item.title);

  const atomItems = [...xml.matchAll(/<entry[^>]*>([\s\S]*?)<\/entry>/gi)]
    .map((match) => {
      const block = match[1];
      const href = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*>/i)?.[1];

      return {
        title: textFromTag(block, "title") ?? "",
        link: href ? decodeHtml(href).trim() : undefined,
        description: textFromTag(block, "summary") ?? textFromTag(block, "content"),
        guid: decodeHtml(textFromTag(block, "id") ?? "").trim() || undefined,
        pubDate: textFromTag(block, "published") ?? textFromTag(block, "updated")
      };
    })
    .filter((item) => item.title);

  return [...rssItems, ...atomItems];
}
