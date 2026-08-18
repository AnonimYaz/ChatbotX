import type {
  TelegramMessageEntity,
  TelegramRichDraftMessage,
  TelegramRichMessage,
  TelegramUser,
} from "../src/telegram"

export const validTelegramUser: TelegramUser = {
  id: 42,
  isBot: false,
  firstName: "Ada",
  lastName: "Lovelace",
  username: "ada_lovelace",
  languageCode: "en",
  isPremium: true,
  addedToAttachmentMenu: true,
  canJoinGroups: false,
  canReadAllGroupMessages: false,
  supportsGuestQueries: false,
  supportsInlineQueries: false,
  canConnectToBusiness: false,
  hasMainWebApp: false,
  hasTopicsEnabled: false,
  allowsUsersToCreateTopics: false,
  canManageBots: false,
  supportsJoinRequestQueries: false,
}

export const validTelegramMessageEntities: readonly TelegramMessageEntity[] = [
  { type: "bold", offset: 0, length: 1 },
  { type: "pre", offset: 0, length: 1, language: "typescript" },
  {
    type: "text_link",
    offset: 0,
    length: 1,
    url: "https://example.com",
  },
  {
    type: "text_mention",
    offset: 0,
    length: 1,
    user: validTelegramUser,
  },
  {
    type: "custom_emoji",
    offset: 0,
    length: 1,
    customEmojiId: "emoji-1",
  },
  {
    type: "date_time",
    offset: 0,
    length: 1,
    unixTime: 1_700_000_000,
    dateTimeFormat: "yyyy-MM-dd",
  },
]

// @ts-expect-error text_link entities require url
export const textLinkMissingUrl: TelegramMessageEntity = {
  type: "text_link",
  offset: 0,
  length: 1,
}

// @ts-expect-error text_mention entities require user
export const textMentionMissingUser: TelegramMessageEntity = {
  type: "text_mention",
  offset: 0,
  length: 1,
}

// @ts-expect-error custom_emoji entities require customEmojiId
export const customEmojiMissingId: TelegramMessageEntity = {
  type: "custom_emoji",
  offset: 0,
  length: 1,
}

// @ts-expect-error date_time entities require unixTime
export const dateTimeMissingUnixTime: TelegramMessageEntity = {
  type: "date_time",
  offset: 0,
  length: 1,
}

export const textLinkWithWrongUrl: TelegramMessageEntity = {
  type: "text_link",
  offset: 0,
  length: 1,
  // @ts-expect-error text_link url must be a string
  url: 42,
}

export const textMentionWithWrongUser: TelegramMessageEntity = {
  type: "text_mention",
  offset: 0,
  length: 1,
  // @ts-expect-error text_mention user must be a Telegram User
  user: "Ada",
}

export const customEmojiWithWrongId: TelegramMessageEntity = {
  type: "custom_emoji",
  offset: 0,
  length: 1,
  // @ts-expect-error customEmojiId must be a string
  customEmojiId: 42,
}

export const dateTimeWithWrongUnixTime: TelegramMessageEntity = {
  type: "date_time",
  offset: 0,
  length: 1,
  // @ts-expect-error unixTime must be a number
  unixTime: "1700000000",
}

export const boldWithSpecializedField: TelegramMessageEntity = {
  type: "bold",
  offset: 0,
  length: 1,
  // @ts-expect-error bold entities do not permit specialized fields
  url: "https://example.com",
}

export const validTelegramRichMessages: readonly TelegramRichMessage[] = [
  { html: "<b>Hello</b>" },
  { markdown: "**Hello**" },
  { blocks: [{ type: "paragraph", text: "Hello" }] },
]

export const validTelegramRichDraftMessages: readonly TelegramRichDraftMessage[] =
  [
    { html: "<b>Hello</b>" },
    { markdown: "**Hello**" },
    { blocks: [{ type: "thinking", text: "Working" }] },
  ]

// @ts-expect-error rich messages require exactly one representation
export const richMessageWithoutRepresentation: TelegramRichMessage = {
  isRtl: true,
}

// @ts-expect-error rich messages cannot combine HTML and Markdown
export const richMessageWithHtmlAndMarkdown: TelegramRichMessage = {
  html: "<b>Hello</b>",
  markdown: "**Hello**",
}

export const richMessageWithHtmlAndBlocks: TelegramRichMessage = {
  html: "<b>Hello</b>",
  // @ts-expect-error rich messages cannot combine HTML and blocks
  blocks: [{ type: "paragraph", text: "Hello" }],
}

// @ts-expect-error rich-message drafts require exactly one representation
export const richDraftWithoutRepresentation: TelegramRichDraftMessage = {
  skipEntityDetection: true,
}

export const richDraftWithMarkdownAndBlocks: TelegramRichDraftMessage = {
  markdown: "**Hello**",
  // @ts-expect-error rich-message drafts cannot combine Markdown and blocks
  blocks: [{ type: "paragraph", text: "Hello" }],
}
