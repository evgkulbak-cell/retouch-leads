import type { RawLead } from "../types.js";
import { htmlToText } from "./html.js";
import type { LeadConnector } from "./types.js";

type TwineQuestion = {
  question?: string;
  answer?: string | string[];
};

type TwineBrief = {
  id?: number;
  text?: string;
  spec?: string;
  role?: string;
  status?: string;
  active?: boolean;
  remote?: boolean;
  timestamp?: string;
  approved_at?: string;
  amount?: number;
  budget?: number;
  currency?: string;
  location?: string;
  external?: boolean;
  external_url?: string;
  num_of_pitches?: number;
  questions?: TwineQuestion[];
  links?: {
    main?: string;
  };
};

type TwinePayload = {
  entities?: {
    briefs?: Record<string, TwineBrief>;
  };
};

const sourceUrls = ["https://www.twine.net/jobs/photoshop-editors", "https://www.twine.net/jobs/image-editors"];
const maxLeadAgeMs = 120 * 24 * 60 * 60 * 1000;
const directPhotoPattern =
  /(retouch|photo editor|photo editing|image editor|image editing|photoshop editor|lightroom editor|wedding photo|product photo|background removal|color correction)/i;
const noisePattern = /(video to photo extraction|video extraction)/i;

function extractData(html: string): TwinePayload | undefined {
  const match = html.match(/<script>window\.__data=([\s\S]*?)<\/script>/);

  if (!match) {
    return undefined;
  }

  return JSON.parse(match[1]) as TwinePayload;
}

function clean(value?: string): string {
  return htmlToText(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDate(value?: string): { postedAt: string; known: boolean } {
  if (!value) {
    return { postedAt: new Date().toISOString(), known: false };
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? { postedAt: new Date().toISOString(), known: false }
    : { postedAt: date.toISOString(), known: true };
}

function isFresh(value: string): boolean {
  return Date.now() - new Date(value).getTime() <= maxLeadAgeMs;
}

function centsToUsd(value?: number): number | undefined {
  return value && value > 0 ? value / 100 : undefined;
}

function budgetToString(brief: TwineBrief): string | undefined {
  const min = centsToUsd(brief.amount);
  const max = centsToUsd(brief.budget);

  if (!min && !max) {
    return undefined;
  }

  const currency = (brief.currency ?? "usd").toUpperCase();

  if (min && max && min !== max) {
    return `${currency} ${min.toLocaleString("en-US")} - ${max.toLocaleString("en-US")}`;
  }

  return `${currency} ${(min ?? max)?.toLocaleString("en-US")}`;
}

function questionsToText(questions?: TwineQuestion[]): string | undefined {
  const lines = questions
    ?.map((question) => {
      const answer = Array.isArray(question.answer) ? question.answer.join(", ") : question.answer;
      return question.question && answer ? `${question.question}: ${answer}` : undefined;
    })
    .filter(Boolean);

  return lines?.length ? lines.join("\n") : undefined;
}

function briefToLead(brief: TwineBrief): RawLead | undefined {
  if (
    !brief.id ||
    !brief.text ||
    !brief.links?.main ||
    brief.status !== "active" ||
    brief.active !== true ||
    brief.remote !== true
  ) {
    return undefined;
  }

  const date = parseDate(brief.approved_at ?? brief.timestamp);

  if (!isFresh(date.postedAt)) {
    return undefined;
  }

  const questionText = questionsToText(brief.questions);
  const body = [brief.spec, questionText].filter(Boolean).join("\n\n");
  const textForFilter = [brief.text, body, brief.role].filter(Boolean).join(" ");

  if (!directPhotoPattern.test(textForFilter) || noisePattern.test(textForFilter)) {
    return undefined;
  }

  return {
    sourceId: "twine-photoshop-editors",
    externalId: String(brief.id),
    title: clean(brief.text),
    body: clean(body || brief.text),
    url: brief.links.main,
    budget: budgetToString(brief),
    postedAt: date.postedAt,
    languageHint: "en",
    metadata: {
      source: "twine",
      postedAtKnown: date.known,
      role: brief.role ?? null,
      status: brief.status ?? null,
      remote: brief.remote ?? null,
      location: brief.location ?? null,
      external: brief.external ?? null,
      externalUrl: brief.external_url ?? null,
      pitches: brief.num_of_pitches ?? null
    }
  };
}

export const twineConnector: LeadConnector = {
  source: {
    id: "twine-photoshop-editors",
    title: "Twine Photoshop/Image Editor jobs",
    kind: "marketplace",
    languages: ["en"],
    enabled: true,
    method: "Публичные SSR-данные Twine по ролям Photoshop Editor и Image Editor",
    notes:
      "Собираем только active-заявки Twine. Часть заявок ограничивает бесплатные отклики или ведет на внешний apply, это нужно проверять на аккаунте."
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
        throw new Error(`Twine ${response.status}`);
      }

      for (const brief of Object.values(extractData(await response.text())?.entities?.briefs ?? {})) {
        const lead = briefToLead(brief);

        if (lead) {
          leads.set(lead.externalId, lead);
        }
      }
    }

    return [...leads.values()];
  }
};
