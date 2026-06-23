import { scoreLead } from "../core/scoring.js";
import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

const sourceUrls = [
  "https://www.designcrowd.com/jobs/open/",
  "https://www.designcrowd.com/jobs/open/graphicdesign/photoshop/"
];

type DesignCrowdCard = {
  id: string;
  title: string;
  body: string;
  url: string;
  budget?: string;
  deadline?: string;
  category?: string;
  privateProject: boolean;
};

const directPhotoWorkPattern =
  /\b(?:photo\s+retouch(?:ing|er)?|retouch(?:ing)?\s+(?:\w+\s+){0,4}photos?|photo\s+edit(?:ing|or)?|image\s+edit(?:ing|or)?|photoshop\s+(?:edit(?:ing)?|retouch(?:ing)?|expert)|product\s+(?:photos?|images?)\s+(?:retouch(?:ing)?|edit(?:ing)?|background|cleanup|clean-up)|background\s+removal|remove\s+(?:the\s+)?background|color\s+correction|colour\s+correction|photo\s+restoration|restore\s+(?:old\s+)?photos?|skin\s+retouch(?:ing)?|portrait\s+retouch(?:ing)?|jewelry\s+photoshop|jewellery\s+photoshop)\b/i;
const hardNoisePattern =
  /\b(?:logo|brand\s+identity|business\s+card|flyer|poster|banner|gif\s+ads?|cover\s+page|book\s+cover|cd\s+cover|t-?shirt|apparel|vehicle\s+wrap|packaging|label|mascot|tattoo|illustration|character|web\s+design|landing\s+page|ui|ux|video|animation|motion)\b/i;

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function statText(cardHtml: string, alt: string): string | undefined {
  const match = cardHtml.match(new RegExp(`alt="${alt}"[^>]*>\\s*([\\s\\S]*?)<\\/li>`, "i"));
  const value = clean(match?.[1]);

  return value || undefined;
}

function deadlineTitle(cardHtml: string): string | undefined {
  return clean(cardHtml.match(/<span title="Deadline date ([^"]+)"/i)?.[1]);
}

function isRelevant(card: DesignCrowdCard): boolean {
  const text = `${card.title}\n${card.body}\n${card.category ?? ""}`;

  if (card.privateProject || hardNoisePattern.test(text)) {
    return false;
  }

  return directPhotoWorkPattern.test(text);
}

export function parseDesignCrowdCards(html: string): DesignCrowdCard[] {
  const cards: DesignCrowdCard[] = [];

  for (const chunk of html
    .split(/<div class="project-card project-card--thin/g)
    .slice(1)
    .map((item) => `<div class="project-card project-card--thin${item}`)) {
    const link = chunk.match(/<a href="([^"]+)"[^>]*data-test-job-header="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);

    if (!link) {
      continue;
    }

    const url = link[1].includes("/registration") ? clean(chunk.match(/data-success="([^"]+)"/i)?.[1]) : link[1];
    const title = clean(link[3]);
    const body = clean(chunk.match(/<p>\s*([\s\S]*?)<br>/i)?.[1] ?? title);
    const category = clean(chunk.match(/<li class="tag">([\s\S]*?)<\/li>/i)?.[1]);

    cards.push({
      id: link[2],
      title,
      body,
      url,
      budget: statText(chunk, "Budget"),
      deadline: deadlineTitle(chunk) ?? statText(chunk, "Time remaining"),
      category,
      privateProject: /\/registration\b/i.test(link[1]) || /^private\b/i.test(title)
    });
  }

  return cards;
}

export function designCrowdCardToLead(card: DesignCrowdCard): RawLead | undefined {
  if (!isRelevant(card)) {
    return undefined;
  }

  const lead: RawLead = {
    sourceId: "designcrowd-photoshop-jobs",
    externalId: card.id,
    title: card.title,
    body: [card.body, card.category ? `Category: ${card.category}` : undefined, card.deadline ? `Deadline: ${card.deadline}` : undefined]
      .filter(Boolean)
      .join("\n"),
    url: card.url,
    budget: card.budget,
    postedAt: new Date().toISOString(),
    languageHint: "en",
    metadata: {
      source: "designcrowd",
      postedAtKnown: false,
      category: card.category ?? null,
      deadline: card.deadline ?? null,
      marketplace: true
    }
  };

  return scoreLead(lead).score >= 35 ? lead : undefined;
}

export const designCrowdConnector: LeadConnector = {
  source: {
    id: "designcrowd-photoshop-jobs",
    title: "DesignCrowd Photoshop jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Публичные DesignCrowd open jobs с жестким фильтром Photoshop/photo retouch",
    notes:
      "Иностранный marketplace-слой без ключа. Текущая выдача широкая и часто дизайнерская, поэтому импортируем только прямые photo retouch/photo editing/Photoshop-заявки."
  },
  async collect() {
    const leads = new Map<string, RawLead>();

    for (const url of sourceUrls) {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(15_000),
        headers: {
          "User-Agent": "retouch-leads/0.1"
        }
      });

      if (!response.ok) {
        throw new Error(`DesignCrowd ${response.status}`);
      }

      for (const card of parseDesignCrowdCards(await response.text())) {
        const lead = designCrowdCardToLead(card);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    return [...leads.values()];
  }
};
