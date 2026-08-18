import type {
  TelegramCaptionOptions,
  TelegramDraftInputRichBlock,
  TelegramFinalInputRichBlock,
  TelegramIncomingRichBlock,
  TelegramInputRichBlock,
  TelegramMessageEntity,
  TelegramRichDraftMessage,
  TelegramRichMessage,
  TelegramRichText,
  TelegramUser,
} from "../src/telegram"

export const forwardCompatibleStandaloneRichBlock: TelegramInputRichBlock = {
  type: "paragraph",
  text: { type: "future_rich_text", payload: ["kept", { nested: true }] },
  provider_extension: {
    arrays: [["remain", "generic"]],
    enabled: true,
  },
}

export const validTelegramRichText: readonly TelegramRichText[] = [
  "",
  "  preserved whitespace  ",
  ["plain", { type: "bold", text: "formatted" }],
  { type: "bold", text: "bold" },
  { type: "italic", text: ["nested", { type: "underline", text: "text" }] },
  { type: "underline", text: "underline" },
  { type: "strikethrough", text: "strikethrough" },
  { type: "spoiler", text: "spoiler" },
  {
    type: "date_time",
    text: "now",
    unix_time: 1_787_054_400,
    date_time_format: "wDT",
  },
  {
    type: "text_mention",
    text: "Alice",
    user: { id: 42, is_bot: false, first_name: "Alice" },
  },
  { type: "subscript", text: "2" },
  { type: "superscript", text: "2" },
  { type: "marked", text: "marked" },
  { type: "code", text: "code" },
  {
    type: "custom_emoji",
    custom_emoji_id: "5368324170671202286",
    alternative_text: "🙂",
  },
  { type: "mathematical_expression", expression: "x^2" },
  { type: "url", text: "Example", url: "https://example.com" },
  {
    type: "email_address",
    text: "a@example.com",
    email_address: "a@example.com",
  },
  { type: "phone_number", text: "+1", phone_number: "+1" },
  { type: "bank_card_number", text: "4242", bank_card_number: "4242" },
  { type: "mention", text: "@alice", username: "alice" },
  { type: "hashtag", text: "#bots", hashtag: "bots" },
  { type: "cashtag", text: "$USD", cashtag: "USD" },
  { type: "bot_command", text: "/start", bot_command: "/start" },
  { type: "anchor", name: "details" },
  { type: "anchor_link", text: "top", anchor_name: "" },
  { type: "reference", text: "1", name: "footnote-1" },
  { type: "reference_link", text: "note", reference_name: "footnote-1" },
]

// Raw text_mention.user intentionally reuses the approved Telegram User value
// contract at runtime; its type remains the official snake_case Bot API shape.
export const approvedUserBoundaryTextMention: TelegramRichText = {
  type: "text_mention",
  text: "Boundary user",
  user: {
    id: 2 ** 52 - 1,
    is_bot: false,
    first_name: "Boundary",
    is_premium: true,
    added_to_attachment_menu: true,
    can_connect_to_business: true,
    has_main_web_app: true,
  },
}

export const invalidTrueOnlyTextMentionUser: TelegramRichText = {
  type: "text_mention",
  text: "Boundary user",
  user: {
    id: 42,
    is_bot: false,
    first_name: "Boundary",
    // @ts-expect-error official True-only User fields reject false
    is_premium: false,
  },
}

// @ts-expect-error RichText arrays must be non-empty
export const emptyTelegramRichText: TelegramRichText = []

// @ts-expect-error date_time requires its official date_time_format field
export const dateTimeWithoutFormat: TelegramRichText = {
  type: "date_time",
  text: "now",
  unix_time: 0,
}

// @ts-expect-error formatting wrappers require text
export const formattingTelegramRichTextMissingText: TelegramRichText = {
  type: "bold",
}

const wrongFormattingText = { type: "bold" as const, text: 42 }
// @ts-expect-error formatting wrapper text must be RichText
export const formattingTelegramRichTextWithWrongText: TelegramRichText =
  wrongFormattingText

export const formattingTelegramRichTextWithUnknownKey: TelegramRichText = {
  type: "bold",
  text: "strict",
  // @ts-expect-error formatting wrappers reject unknown keys
  unknown: true,
}

const customEmojiWithCamelCaseKeys = {
  type: "custom_emoji" as const,
  customEmojiId: "5368324170671202286",
  alternativeText: "🙂",
}
// @ts-expect-error RichText uses the official snake_case custom emoji keys
export const invalidCustomEmojiKeys: TelegramRichText =
  customEmojiWithCamelCaseKeys

const textMentionWithCamelCaseUser = {
  type: "text_mention" as const,
  text: "Alice",
  user: { id: 42, isBot: false, firstName: "Alice" },
}
// @ts-expect-error text_mention embeds a raw snake_case Telegram User
export const invalidTextMentionUser: TelegramRichText =
  textMentionWithCamelCaseUser

export const anchorWithText: TelegramRichText = {
  type: "anchor",
  name: "details",
  // @ts-expect-error anchor has no recursive text slot
  text: "Details",
}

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
    customEmojiId: "5368324170671202286",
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

export const captionWithExplicitEntities: TelegramCaptionOptions = {
  text: "Hello",
  entities: [{ type: "bold", offset: 0, length: 5 }],
  showCaptionAboveMedia: true,
}

export const captionWithExplicitText: TelegramCaptionOptions = {
  text: "Plain caption",
}

export const mediaOnlyCaptionOptions: TelegramCaptionOptions = {
  hasSpoiler: true,
}

// @ts-expect-error caption entities require their exact text
export const captionEntitiesWithoutText: TelegramCaptionOptions = {
  entities: [{ type: "bold" as const, offset: 0, length: 5 }],
}

// @ts-expect-error caption HTML excludes explicit text and entities
export const captionWithHtmlAndText: TelegramCaptionOptions = {
  html: "<b>Hello</b>",
  text: "Hello",
}

export const validFinalBlocks: readonly TelegramFinalInputRichBlock[] = [
  { type: "paragraph", text: "P" },
  { type: "heading", text: "H", size: 6 },
  { type: "pre", text: "code", language: "ts" },
  { type: "footer", text: "F" },
  { type: "divider" },
  { type: "mathematical_expression", expression: "x" },
  { type: "anchor", name: "top" },
  { type: "list", items: [{ blocks: [], label: "1" }] },
  { type: "blockquote", blocks: [], credit: "Ada" },
  { type: "pullquote", text: "Q", credit: "Ada" },
  { type: "collage", blocks: [], caption: { text: "C" } },
  { type: "slideshow", blocks: [] },
  { type: "table", cells: [[{ align: "left", valign: "top" }]] },
  { type: "details", summary: "S", blocks: [], is_open: true },
  {
    type: "map",
    location: { latitude: 1, longitude: 2 },
    zoom: 1,
    width: 1,
    height: 1,
  },
  { type: "animation", animation: { type: "animation", media: "id" } },
  { type: "audio", audio: { type: "audio", media: "id" } },
  { type: "photo", photo: { type: "photo", media: "id" } },
  { type: "video", video: { type: "video", media: "id" } },
  { type: "voice_note", voice_note: { type: "voice_note", media: "id" } },
]

export const validDraftThinking: TelegramDraftInputRichBlock = {
  type: "thinking",
  text: "Working",
}

export const invalidFinalListItemWithoutLabel: TelegramFinalInputRichBlock = {
  type: "list",
  items: [
    // @ts-expect-error final list items require their canonical label
    { blocks: [] },
  ],
}

export const invalidDraftListItemWithoutLabel: TelegramDraftInputRichBlock = {
  type: "list",
  items: [
    // @ts-expect-error draft list items require their canonical label
    { blocks: [] },
  ],
}

export const invalidIncomingListItemWithoutLabel: TelegramIncomingRichBlock = {
  type: "list",
  items: [
    // @ts-expect-error incoming list items require their canonical label
    { blocks: [] },
  ],
}

export const invalidDividerHashtag: TelegramFinalInputRichBlock = {
  type: "divider",
  // @ts-expect-error RichText hashtag is reserved for the hashtag RichText arm
  hashtag: "#bots",
}

export const invalidDividerLocation: TelegramFinalInputRichBlock = {
  type: "divider",
  // @ts-expect-error location is reserved for the map block arm
  location: { latitude: 1, longitude: 2 },
}

// @ts-expect-error thinking is draft-only
export const invalidFinalThinking: TelegramFinalInputRichBlock =
  validDraftThinking

// @ts-expect-error incoming blocks cannot contain thinking
export const invalidIncomingThinking: TelegramIncomingRichBlock =
  validDraftThinking

export const invalidFinalBlockquote: TelegramFinalInputRichBlock = {
  type: "blockquote",
  // @ts-expect-error blockquote requires blocks, not text
  text: "Q",
}

export const invalidInputAnimation: TelegramFinalInputRichBlock = {
  type: "animation",
  // @ts-expect-error input animation requires InputMediaAnimation
  animation: {
    file_id: "f",
    file_unique_id: "u",
    width: 1,
    height: 1,
    duration: 1,
  },
}

export const invalidInputMediaUserTrueField: TelegramFinalInputRichBlock = {
  type: "photo",
  photo: {
    type: "photo",
    media: "id",
    caption_entities: [
      // @ts-expect-error official True-only nested User fields reject false
      {
        type: "text_mention",
        offset: 0,
        length: 1,
        user: {
          id: 42,
          is_bot: false,
          first_name: "User",
          has_main_web_app: false,
        },
      },
    ],
  },
}

export const validIncomingAnimation: TelegramIncomingRichBlock = {
  type: "animation",
  animation: {
    file_id: "f",
    file_unique_id: "u",
    width: 1,
    height: 1,
    duration: 1,
  },
  has_spoiler: true,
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
