import type { TelegramUpdate } from "./types.js";

type ReplyMarkup = {
  inline_keyboard: Array<Array<{ text: string; url?: string; callback_data?: string }>>;
};

type TelegramResponse<T> = {
  ok: boolean;
  result: T;
  description?: string;
};

type TelegramSentMessage = {
  message_id?: number;
};

export class TelegramClient {
  constructor(private readonly token: string) {}

  async sendMessage(chatId: number | string, text: string, replyMarkup?: ReplyMarkup) {
    return this.request<TelegramSentMessage>("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: replyMarkup
    });
  }

  async answerCallbackQuery(callbackQueryId: string, text: string, showAlert = false) {
    return this.request("answerCallbackQuery", {
      callback_query_id: callbackQueryId,
      text,
      show_alert: showAlert
    });
  }

  async deleteMessage(chatId: number | string, messageId: number) {
    return this.request("deleteMessage", {
      chat_id: chatId,
      message_id: messageId
    });
  }

  async getUpdates(offset?: number): Promise<TelegramUpdate[]> {
    const payload = await this.request<TelegramUpdate[]>("getUpdates", {
      offset,
      timeout: 25,
      allowed_updates: ["message", "callback_query"]
    });
    return payload.result;
  }

  private async request<T = unknown>(method: string, body: Record<string, unknown>): Promise<TelegramResponse<T>> {
    const response = await fetch(`https://api.telegram.org/bot${this.token}/${method}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });

    const payload = (await response.json()) as TelegramResponse<T>;

    if (!response.ok || !payload.ok) {
      throw new Error(`Telegram ${method}: ${payload.description ?? response.statusText}`);
    }

    return payload;
  }
}
