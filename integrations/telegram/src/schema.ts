import {
  telegramMessageEntitySchema as canonicalTelegramMessageEntitySchema,
  telegramRichMessageSchema as canonicalTelegramRichMessageSchema,
  TELEGRAM_CAPTION_MAX_ENTITIES,
  TELEGRAM_MESSAGE_MAX_ENTITIES,
  type TelegramInputRichBlock,
  type TelegramInputRichMessageMedia,
  type TelegramMessageEntityType,
  type TelegramRichBlockType,
  validateTelegramEntityNesting,
  validateTelegramEntityRanges,
} from "@chatbotx.io/flow-config"
import type { BaseConfig, SecretTextAuthValue } from "@chatbotx.io/sdk"
import { z } from "zod"

export type TelegramConfig = BaseConfig & {
  webhookSecretToken?: string
  botId?: string
  stateParams?: {
    workspaceId: string
  }
}

export type TelegramAuthValue = SecretTextAuthValue

export type TelegramActions = {
  connect: (props: { botToken: string }) => Promise<{
    id: string
    username: string
  }>
  registerWebhook: (props: {
    botToken: string
    webhookUrl: string
  }) => Promise<void>
}

// ─── Telegram entity schemas ─────────────────────────────────────────────────

const safeIntegerSchema = z
  .number()
  .int()
  .min(Number.MIN_SAFE_INTEGER)
  .max(Number.MAX_SAFE_INTEGER)

export const telegramUserSchema = z.object({
  id: safeIntegerSchema,
  is_bot: z.boolean(),
  first_name: z.string(),
  last_name: z.string().optional(),
  username: z.string().optional(),
  language_code: z.string().optional(),
  is_premium: z.boolean().optional(),
  added_to_attachment_menu: z.boolean().optional(),
  can_join_groups: z.boolean().optional(),
  can_read_all_group_messages: z.boolean().optional(),
  supports_guest_queries: z.boolean().optional(),
  supports_inline_queries: z.boolean().optional(),
  can_connect_to_business: z.boolean().optional(),
  has_main_web_app: z.boolean().optional(),
  has_topics_enabled: z.boolean().optional(),
  allows_users_to_create_topics: z.boolean().optional(),
  can_manage_bots: z.boolean().optional(),
  supports_join_request_queries: z.boolean().optional(),
})
export type TelegramUser = z.infer<typeof telegramUserSchema>

type CanonicalTelegramUser = {
  id: number
  isBot: boolean
  firstName: string
  lastName?: string
  username?: string
  languageCode?: string
  isPremium?: boolean
  addedToAttachmentMenu?: boolean
  canJoinGroups?: boolean
  canReadAllGroupMessages?: boolean
  supportsGuestQueries?: boolean
  supportsInlineQueries?: boolean
  canConnectToBusiness?: boolean
  hasMainWebApp?: boolean
  hasTopicsEnabled?: boolean
  allowsUsersToCreateTopics?: boolean
  canManageBots?: boolean
  supportsJoinRequestQueries?: boolean
}

const toCanonicalTelegramUser = (user: TelegramUser): CanonicalTelegramUser => {
  const canonicalUser: CanonicalTelegramUser = {
    id: user.id,
    isBot: user.is_bot,
    firstName: user.first_name,
  }

  if (user.last_name !== undefined) {
    canonicalUser.lastName = user.last_name
  }
  if (user.username !== undefined) {
    canonicalUser.username = user.username
  }
  if (user.language_code !== undefined) {
    canonicalUser.languageCode = user.language_code
  }
  if (user.is_premium !== undefined) {
    canonicalUser.isPremium = user.is_premium
  }
  if (user.added_to_attachment_menu !== undefined) {
    canonicalUser.addedToAttachmentMenu = user.added_to_attachment_menu
  }
  if (user.can_join_groups !== undefined) {
    canonicalUser.canJoinGroups = user.can_join_groups
  }
  if (user.can_read_all_group_messages !== undefined) {
    canonicalUser.canReadAllGroupMessages = user.can_read_all_group_messages
  }
  if (user.supports_guest_queries !== undefined) {
    canonicalUser.supportsGuestQueries = user.supports_guest_queries
  }
  if (user.supports_inline_queries !== undefined) {
    canonicalUser.supportsInlineQueries = user.supports_inline_queries
  }
  if (user.can_connect_to_business !== undefined) {
    canonicalUser.canConnectToBusiness = user.can_connect_to_business
  }
  if (user.has_main_web_app !== undefined) {
    canonicalUser.hasMainWebApp = user.has_main_web_app
  }
  if (user.has_topics_enabled !== undefined) {
    canonicalUser.hasTopicsEnabled = user.has_topics_enabled
  }
  if (user.allows_users_to_create_topics !== undefined) {
    canonicalUser.allowsUsersToCreateTopics = user.allows_users_to_create_topics
  }
  if (user.can_manage_bots !== undefined) {
    canonicalUser.canManageBots = user.can_manage_bots
  }
  if (user.supports_join_request_queries !== undefined) {
    canonicalUser.supportsJoinRequestQueries =
      user.supports_join_request_queries
  }

  return canonicalUser
}

const telegramMessageEntityTypeSchema = z.enum([
  "mention",
  "hashtag",
  "cashtag",
  "bot_command",
  "url",
  "email",
  "phone_number",
  "bold",
  "italic",
  "underline",
  "strikethrough",
  "spoiler",
  "blockquote",
  "expandable_blockquote",
  "code",
  "pre",
  "text_link",
  "text_mention",
  "custom_emoji",
  "date_time",
] satisfies TelegramMessageEntityType[])

const telegramWebhookMessageEntitySchema = z
  .object({
    type: telegramMessageEntityTypeSchema,
    offset: safeIntegerSchema.nonnegative(),
    length: safeIntegerSchema.positive(),
    url: z.string().optional(),
    user: telegramUserSchema.optional(),
    language: z.string().optional(),
    custom_emoji_id: z.string().optional(),
    unix_time: safeIntegerSchema.optional(),
    date_time_format: z.string().optional(),
  })
  .transform((entity) => {
    const range = {
      offset: entity.offset,
      length: entity.length,
    }

    switch (entity.type) {
      case "text_link":
        return { type: entity.type, ...range, url: entity.url }
      case "text_mention":
        return {
          type: entity.type,
          ...range,
          user: entity.user ? toCanonicalTelegramUser(entity.user) : undefined,
        }
      case "pre":
        return { type: entity.type, ...range, language: entity.language }
      case "custom_emoji":
        return {
          type: entity.type,
          ...range,
          customEmojiId: entity.custom_emoji_id,
        }
      case "date_time":
        return {
          type: entity.type,
          ...range,
          unixTime: entity.unix_time,
          dateTimeFormat: entity.date_time_format,
        }
      default:
        return { type: entity.type, ...range }
    }
  })
  .pipe(z.any())
  .pipe(canonicalTelegramMessageEntitySchema)

export type TelegramIncomingMessageEntity = z.infer<
  typeof telegramWebhookMessageEntitySchema
>

const telegramMessageEntitiesSchema = z
  .array(telegramWebhookMessageEntitySchema)
  .max(TELEGRAM_MESSAGE_MAX_ENTITIES)
  .superRefine((entities, ctx) => {
    if (!validateTelegramEntityNesting(entities)) {
      ctx.addIssue({
        code: "custom",
        message: "Telegram message entities have invalid nesting",
      })
    }
  })

const telegramCaptionEntitiesSchema = z
  .array(telegramWebhookMessageEntitySchema)
  .max(TELEGRAM_CAPTION_MAX_ENTITIES)
  .superRefine((entities, ctx) => {
    if (!validateTelegramEntityNesting(entities)) {
      ctx.addIssue({
        code: "custom",
        message: "Telegram caption entities have invalid nesting",
      })
    }
  })

const richMessageRootWithoutAccessorsSchema = z.custom<Record<string, unknown>>(
  (value) => {
    if (!(value && typeof value === "object" && !Array.isArray(value))) {
      return false
    }

    return Object.values(Object.getOwnPropertyDescriptors(value)).every(
      (descriptor) => "value" in descriptor,
    )
  },
  "Telegram rich_message must be an accessor-free object",
)

const telegramWebhookRichMessageSchema = richMessageRootWithoutAccessorsSchema
  .pipe(
    z.strictObject({
      is_rtl: z.boolean().optional(),
      skip_entity_detection: z.boolean().optional(),
      media: z.array(z.unknown()).optional(),
      html: z.string().optional(),
      markdown: z.string().optional(),
      blocks: z.array(z.unknown()).optional(),
    }),
  )
  .transform((richMessage) => {
    const canonicalRichMessage: Record<string, unknown> = {}

    if (richMessage.is_rtl !== undefined) {
      canonicalRichMessage.isRtl = richMessage.is_rtl
    }
    if (richMessage.skip_entity_detection !== undefined) {
      canonicalRichMessage.skipEntityDetection =
        richMessage.skip_entity_detection
    }
    if (richMessage.media !== undefined) {
      canonicalRichMessage.media = richMessage.media
    }
    if (richMessage.html !== undefined) {
      canonicalRichMessage.html = richMessage.html
    }
    if (richMessage.markdown !== undefined) {
      canonicalRichMessage.markdown = richMessage.markdown
    }
    if (richMessage.blocks !== undefined) {
      canonicalRichMessage.blocks = richMessage.blocks
    }

    return canonicalRichMessage
  })
  .pipe(z.any())
  .pipe(canonicalTelegramRichMessageSchema)

const RICH_MESSAGE_CANONICAL_KEYS: Readonly<Record<string, string>> = {
  custom_emoji_id: "customEmojiId",
  alternative_text: "alternativeText",
  unix_time: "unixTime",
  date_time_format: "dateTimeFormat",
}
const MAX_RICH_MESSAGE_METADATA_NODES = 20_000

type RichCloneFrame = {
  source: Record<string, unknown> | unknown[]
  target: Record<string, unknown> | unknown[]
}

const cloneCanonicalRichMessage = (value: unknown): unknown => {
  if (!(value && typeof value === "object")) {
    return value
  }

  const root: Record<string, unknown> | unknown[] = Array.isArray(value)
    ? []
    : {}
  const stack: RichCloneFrame[] = [
    {
      source: value as Record<string, unknown> | unknown[],
      target: root,
    },
  ]
  let visitedNodes = 0

  while (stack.length > 0) {
    visitedNodes += 1
    if (visitedNodes > MAX_RICH_MESSAGE_METADATA_NODES) {
      throw new Error("Telegram rich_message metadata is too large")
    }

    const frame = stack.pop()
    if (!frame) {
      break
    }

    const descriptors = Object.getOwnPropertyDescriptors(frame.source)
    for (const [rawKey, descriptor] of Object.entries(descriptors)) {
      if (Array.isArray(frame.source) && rawKey === "length") {
        continue
      }
      if (!(descriptor.enumerable && "value" in descriptor)) {
        continue
      }

      const key = RICH_MESSAGE_CANONICAL_KEYS[rawKey] ?? rawKey
      if (
        key !== rawKey &&
        Object.hasOwn(frame.source, key) &&
        descriptors[key] &&
        "value" in descriptors[key] &&
        descriptors[key].value !== undefined
      ) {
        throw new Error(
          `Telegram rich_message contains both ${rawKey} and ${key}`,
        )
      }

      const child = descriptor.value
      if (child && typeof child === "object") {
        const clonedChild: Record<string, unknown> | unknown[] = Array.isArray(
          child,
        )
          ? []
          : {}
        Object.defineProperty(frame.target, key, {
          configurable: true,
          enumerable: true,
          value: clonedChild,
          writable: true,
        })
        stack.push({ source: child, target: clonedChild })
      } else {
        Object.defineProperty(frame.target, key, {
          configurable: true,
          enumerable: true,
          value: child,
          writable: true,
        })
      }
    }
  }

  return root
}

export const telegramIncomingRichMessageSchema =
  telegramWebhookRichMessageSchema
    .transform(cloneCanonicalRichMessage)
    .pipe(z.any())
    .pipe(canonicalTelegramRichMessageSchema)
export type TelegramIncomingRichMessage = z.infer<
  typeof telegramIncomingRichMessageSchema
>

export const telegramChatSchema = z.object({
  id: safeIntegerSchema,
  type: z.enum(["private", "group", "supergroup", "channel"]).or(z.string()),
  title: z.string().optional(),
  username: z.string().optional(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
})
export type TelegramChat = z.infer<typeof telegramChatSchema>

export const telegramPhotoSizeSchema = z.object({
  file_id: z.string(),
  file_unique_id: z.string(),
  width: z.number(),
  height: z.number(),
  file_size: z.number().optional(),
})
export type TelegramPhotoSize = z.infer<typeof telegramPhotoSizeSchema>

export const telegramFileSchema = z.object({
  file_id: z.string(),
  file_unique_id: z.string(),
  file_size: z.number().optional(),
  file_name: z.string().optional(),
  mime_type: z.string().optional(),
})
export type TelegramFile = z.infer<typeof telegramFileSchema>

export const telegramStickerSchema = z.object({
  file_id: z.string(),
  file_unique_id: z.string(),
  width: z.number(),
  height: z.number(),
  type: z.string().optional(),
  emoji: z.string().optional(),
  custom_emoji_id: z.string().optional(),
})
export type TelegramSticker = z.infer<typeof telegramStickerSchema>

export const telegramMessageSchema = z
  .object({
    message_id: safeIntegerSchema,
    from: telegramUserSchema.optional(),
    chat: telegramChatSchema,
    date: safeIntegerSchema,
    text: z.string().optional(),
    entities: telegramMessageEntitiesSchema.optional(),
    caption: z.string().optional(),
    caption_entities: telegramCaptionEntitiesSchema.optional(),
    effect_id: z.string().optional(),
    has_media_spoiler: z.boolean().optional(),
    rich_message: telegramIncomingRichMessageSchema.optional(),
    photo: z.array(telegramPhotoSizeSchema).optional(),
    document: telegramFileSchema.optional(),
    audio: telegramFileSchema.optional(),
    video: telegramFileSchema.optional(),
    voice: telegramFileSchema.optional(),
    sticker: telegramStickerSchema.optional(),
  })
  .superRefine((message, ctx) => {
    if (message.entities !== undefined) {
      if (message.text === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["entities"],
          message: "Telegram entities require message text",
        })
      } else if (
        !validateTelegramEntityRanges(message.text, message.entities)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["entities"],
          message: "Telegram message entity ranges are invalid",
        })
      }
    }

    if (message.caption_entities !== undefined) {
      if (message.caption === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["caption_entities"],
          message: "Telegram caption_entities require a caption",
        })
      } else if (
        !validateTelegramEntityRanges(message.caption, message.caption_entities)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["caption_entities"],
          message: "Telegram caption entity ranges are invalid",
        })
      }
    }
  })
export type TelegramMessage = z.infer<typeof telegramMessageSchema>

export const telegramCallbackQuerySchema = z.object({
  id: z.string(),
  from: telegramUserSchema,
  message: telegramMessageSchema.optional(),
  data: z.string().optional(),
})
export type TelegramCallbackQuery = z.infer<typeof telegramCallbackQuerySchema>

export const telegramUpdateSchema = z.object({
  update_id: safeIntegerSchema,
  message: telegramMessageSchema.optional(),
  callback_query: telegramCallbackQuerySchema.optional(),
})
export type TelegramUpdate = z.infer<typeof telegramUpdateSchema>

// ─── Outgoing message types ───────────────────────────────────────────────────

export type TelegramParseMode = "HTML" | "Markdown" | "MarkdownV2"

type TelegramMessageEntityBase = {
  offset: number
  length: number
}

type TelegramSimpleMessageEntityType = Exclude<
  TelegramMessageEntityType,
  "custom_emoji" | "date_time" | "pre" | "text_link" | "text_mention"
>

export type TelegramMessageEntity = TelegramMessageEntityBase &
  (
    | { type: TelegramSimpleMessageEntityType }
    | { type: "text_link"; url: string }
    | { type: "text_mention"; user: TelegramUser }
    | { type: "pre"; language?: string }
    | { type: "custom_emoji"; custom_emoji_id: string }
    | { type: "date_time"; unix_time: number; date_time_format?: string }
  )

export type TelegramLinkPreviewOptions = {
  is_disabled?: boolean
  url?: string
  prefer_small_media?: boolean
  prefer_large_media?: boolean
  show_above_text?: boolean
}

export type TelegramButtonStyle = "danger" | "primary" | "success"

type TelegramInlineKeyboardButtonPresentation = {
  text: string
  icon_custom_emoji_id?: string
  style?: TelegramButtonStyle
}

export type TelegramInlineKeyboardButton =
  TelegramInlineKeyboardButtonPresentation &
    (
      | { url: string; callback_data?: never }
      | { callback_data: string; url?: never }
    )

export type TelegramInlineKeyboardMarkup = {
  inline_keyboard: TelegramInlineKeyboardButton[][]
}

export type TelegramKeyboardButton = {
  text: string
  icon_custom_emoji_id?: string
  style?: TelegramButtonStyle
}

export type TelegramReplyKeyboardMarkup = {
  keyboard: TelegramKeyboardButton[][]
  is_persistent?: boolean
  resize_keyboard?: boolean
  one_time_keyboard?: boolean
  input_field_placeholder?: string
  selective?: boolean
}

export type TelegramReplyMarkup =
  | TelegramInlineKeyboardMarkup
  | TelegramReplyKeyboardMarkup

type TelegramTextFormatting =
  | {
      parse_mode?: TelegramParseMode
      entities?: never
    }
  | {
      parse_mode?: never
      entities?: TelegramMessageEntity[]
    }

type TelegramCaptionFormatting =
  | {
      parse_mode?: TelegramParseMode
      caption_entities?: never
    }
  | {
      parse_mode?: never
      caption_entities?: TelegramMessageEntity[]
    }

type TelegramDeliveryOptions = {
  disable_notification?: boolean
  protect_content?: boolean
  message_effect_id?: string
  reply_markup?: TelegramReplyMarkup
}

export type TelegramSendMessageRequest = TelegramTextFormatting &
  TelegramDeliveryOptions & {
    chat_id: number | string
    text: string
    link_preview_options?: TelegramLinkPreviewOptions
  }

export type TelegramSendPhotoRequest = TelegramCaptionFormatting &
  TelegramDeliveryOptions & {
    chat_id: number | string
    photo: string
    caption?: string
    show_caption_above_media?: boolean
    has_spoiler?: boolean
  }

export type TelegramSendDocumentRequest = TelegramCaptionFormatting &
  TelegramDeliveryOptions & {
    chat_id: number | string
    document: string
    caption?: string
  }

export type TelegramSendAudioRequest = TelegramCaptionFormatting &
  TelegramDeliveryOptions & {
    chat_id: number | string
    audio: string
    caption?: string
  }

export type TelegramSendVideoRequest = TelegramCaptionFormatting &
  TelegramDeliveryOptions & {
    chat_id: number | string
    video: string
    caption?: string
    show_caption_above_media?: boolean
    has_spoiler?: boolean
  }

export type TelegramSendAnimationRequest = TelegramCaptionFormatting &
  TelegramDeliveryOptions & {
    chat_id: number | string
    animation: string
    caption?: string
    show_caption_above_media?: boolean
    has_spoiler?: boolean
  }

type TelegramInputRichMessageCommon = {
  is_rtl?: boolean
  skip_entity_detection?: boolean
  media?: TelegramInputRichMessageMedia[]
}

type TelegramFinalInputRichBlock = Omit<TelegramInputRichBlock, "type"> & {
  type: Exclude<TelegramRichBlockType, "thinking">
}

type TelegramInputRichMessageRepresentation<Block> =
  | {
      html: string
      markdown?: never
      blocks?: never
    }
  | {
      html?: never
      markdown: string
      blocks?: never
    }
  | {
      html?: never
      markdown?: never
      blocks: Block[]
    }

export type TelegramInputRichMessage = TelegramInputRichMessageCommon &
  TelegramInputRichMessageRepresentation<TelegramFinalInputRichBlock>

export type TelegramInputRichMessageDraft = TelegramInputRichMessageCommon &
  TelegramInputRichMessageRepresentation<TelegramInputRichBlock>

export type TelegramSendRichMessageRequest = {
  business_connection_id?: string
  chat_id: number | string
  message_thread_id?: number
  direct_messages_topic_id?: number
  rich_message: TelegramInputRichMessage
  disable_notification?: boolean
  protect_content?: boolean
  allow_paid_broadcast?: boolean
  message_effect_id?: string
  reply_markup?: TelegramReplyMarkup
}

export type TelegramSendRichMessageDraftRequest = {
  chat_id: number
  message_thread_id?: number
  draft_id: number
  rich_message: TelegramInputRichMessageDraft
}

export type TelegramGetCustomEmojiStickersRequest = {
  custom_emoji_ids: string[]
}

export type TelegramSendChatActionRequest = {
  chat_id: number | string
  action:
    | "typing"
    | "upload_photo"
    | "record_video"
    | "upload_video"
    | "upload_document"
}

export type TelegramApiResponse<T> = {
  ok: boolean
  result: T
}

export type TelegramBotInfo = {
  id: number
  first_name: string
  username?: string
}

export type TelegramGetFileResponse = {
  file_id: string
  file_unique_id: string
  file_size?: number
  file_path?: string
}
