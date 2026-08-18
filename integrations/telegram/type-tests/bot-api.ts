import type {
  TelegramInlineKeyboardButton,
  TelegramInputRichMessage,
  TelegramMessageEntity,
  TelegramSendAnimationRequest,
  TelegramSendDocumentRequest,
  TelegramSendMessageRequest,
  TelegramSendRichMessageDraftRequest,
  TelegramSendRichMessageRequest,
} from "../src/schema"

export const validEntityMessage: TelegramSendMessageRequest = {
  chat_id: 42,
  text: "Hello",
  entities: [{ type: "bold", offset: 0, length: 5 }],
}

export const validHtmlMessage: TelegramSendMessageRequest = {
  chat_id: 42,
  text: "<b>Hello</b>",
  parse_mode: "HTML",
}

export const validInlineUrlButton: TelegramInlineKeyboardButton = {
  text: "Open docs",
  url: "https://example.com/docs",
  icon_custom_emoji_id: "5368324170671202286",
  style: "primary",
}

export const validInlineCallbackButton: TelegramInlineKeyboardButton = {
  text: "Confirm",
  callback_data: "confirm",
  icon_custom_emoji_id: "5368324170671202286",
  style: "success",
}

// @ts-expect-error inline keyboard buttons require exactly one action
export const inlineButtonWithoutAction: TelegramInlineKeyboardButton = {
  text: "No action",
}

// @ts-expect-error inline keyboard buttons cannot combine supported actions
export const inlineButtonWithBothActions: TelegramInlineKeyboardButton = {
  text: "Ambiguous action",
  url: "https://example.com",
  callback_data: "confirm",
}

export const messageWithAmbiguousFormatting: TelegramSendMessageRequest = {
  chat_id: 42,
  text: "Hello",
  parse_mode: "HTML",
  // @ts-expect-error parse_mode and explicit entities are mutually exclusive
  entities: [{ type: "bold", offset: 0, length: 5 }],
}

export const validCustomEmojiEntity: TelegramMessageEntity = {
  type: "custom_emoji",
  offset: 0,
  length: 2,
  custom_emoji_id: "5368324170671202286",
}

// @ts-expect-error custom emoji entities require custom_emoji_id
export const customEmojiWithoutId: TelegramMessageEntity = {
  type: "custom_emoji",
  offset: 0,
  length: 2,
}

export const boldWithSpecializedField: TelegramMessageEntity = {
  type: "bold",
  offset: 0,
  length: 5,
  // @ts-expect-error ordinary formatting entities cannot carry text-link fields
  url: "https://example.com",
}

export const validFinalDraft: TelegramSendRichMessageDraftRequest = {
  chat_id: 42,
  draft_id: 1,
  rich_message: {
    html: "<b>Final</b>",
  },
}

export const validPartialDraft: TelegramSendRichMessageDraftRequest = {
  chat_id: 42,
  draft_id: 1,
  rich_message: {
    blocks: [{ type: "thinking", text: "Working" }],
  },
}

// @ts-expect-error sendRichMessageDraft requires rich_message
export const draftWithoutRepresentation: TelegramSendRichMessageDraftRequest = {
  chat_id: 42,
  draft_id: 1,
}

// @ts-expect-error InputRichMessage requires exactly one representation
export const richMessageWithoutRepresentation: TelegramInputRichMessage = {
  is_rtl: true,
}

export const richMessageWithHtmlAndBlocks: TelegramInputRichMessage = {
  html: "<b>Hello</b>",
  // @ts-expect-error InputRichMessage cannot combine HTML and blocks
  blocks: [{ type: "paragraph", text: "Hello" }],
}

export const validRichMessageEffect: TelegramSendRichMessageRequest = {
  chat_id: 42,
  rich_message: {
    markdown: "**Hello**",
  },
  message_effect_id: "effect-1",
}

export const finalRichMessageWithThinking: TelegramSendRichMessageRequest = {
  chat_id: 42,
  rich_message: {
    blocks: [
      {
        // @ts-expect-error thinking blocks are draft-only
        type: "thinking",
        text: "Working",
      },
    ],
  },
}

export const documentWithUnsupportedSpoiler: TelegramSendDocumentRequest = {
  chat_id: 42,
  document: "document-file",
  // @ts-expect-error Telegram documents do not support media spoilers
  has_spoiler: true,
}

export const validAnimationSpoiler: TelegramSendAnimationRequest = {
  chat_id: 42,
  animation: "animation-file",
  caption: "Spoiler",
  has_spoiler: true,
  show_caption_above_media: true,
}
