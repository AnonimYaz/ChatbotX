import type {
  TelegramInputRichBlock,
  TelegramInputRichMessageMedia,
  TelegramMessageEntityType,
  TelegramRichBlockType,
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

export const telegramUserSchema = z.object({
  id: z.number(),
  is_bot: z.boolean(),
  first_name: z.string(),
  last_name: z.string().optional(),
  username: z.string().optional(),
  language_code: z.string().optional(),
})
export type TelegramUser = z.infer<typeof telegramUserSchema>

export const telegramChatSchema = z.object({
  id: z.number(),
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

export const telegramMessageSchema = z.object({
  message_id: z.number(),
  from: telegramUserSchema.optional(),
  chat: telegramChatSchema,
  date: z.number(),
  text: z.string().optional(),
  caption: z.string().optional(),
  photo: z.array(telegramPhotoSizeSchema).optional(),
  document: telegramFileSchema.optional(),
  audio: telegramFileSchema.optional(),
  video: telegramFileSchema.optional(),
  voice: telegramFileSchema.optional(),
  sticker: telegramStickerSchema.optional(),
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
  update_id: z.number(),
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
