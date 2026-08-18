import {
  type TelegramMessageOptions,
  telegramMessageOptionsSchema,
} from "@chatbotx.io/flow-config"
import { z } from "zod"
import { TelegramAPIException } from "../../../exception"

type UnknownRecord = Record<string, unknown>

// Reuse the shared strict field schemas while preserving the existing
// PAYLOAD_INVALID path for structurally valid, conflicting representations.
const telegramOutgoingOptionsSchema = z.strictObject(
  telegramMessageOptionsSchema.shape,
)

export type TelegramMediaKind =
  | "animation"
  | "audio"
  | "document"
  | "photo"
  | "video"

export type TelegramOutgoingOptions = TelegramMessageOptions

type ReplyMarkup = UnknownRecord | undefined

type TextPayloadProps = {
  chatId: string
  includeReplyMarkup?: boolean
  options?: TelegramOutgoingOptions
  replyMarkup?: ReplyMarkup
  text: string
}

type MediaPayloadProps = {
  chatId: string
  fallbackCaption?: string
  fallbackParseMode?: "HTML"
  includeCaption?: boolean
  includeReplyMarkup?: boolean
  kind: TelegramMediaKind
  options?: TelegramOutgoingOptions
  replyMarkup?: ReplyMarkup
  url: string
}

type RichPayloadProps = {
  chatId: string
  includeReplyMarkup?: boolean
  options: TelegramOutgoingOptions
  replyMarkup?: ReplyMarkup
}

export type TelegramRichDraftPayload = {
  chat_id: number
  draft_id: number
  rich_message: UnknownRecord
}

export type TelegramRichDraftSequence = {
  intervalMs: number
  payloads: TelegramRichDraftPayload[]
}

const MAX_DRAFT_INTERVAL_MS = 60_000
const MAX_RICH_DRAFT_UPDATES = 20
const GIF_URL_PATTERN = /\.gif(?:$|[?#])/i

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const invalidPayload = (message: string): never => {
  throw new TelegramAPIException(message, 400, 400)
}

const toSnakeCase = (key: string): string =>
  key.replace(/[A-Z]/g, (character) => `_${character.toLowerCase()}`)

const serializeValue = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(serializeValue)
  }
  if (!isRecord(value)) {
    return value
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter(([, nestedValue]) => nestedValue !== undefined)
      .map(([key, nestedValue]) => [
        toSnakeCase(key),
        serializeValue(nestedValue),
      ]),
  )
}

export const serializeTelegramObject = (value: UnknownRecord): UnknownRecord =>
  serializeValue(value) as UnknownRecord

export const getTelegramOptions = (
  carrier: unknown,
): TelegramOutgoingOptions | undefined => {
  if (!(isRecord(carrier) && isRecord(carrier.telegram))) {
    return
  }
  const options = telegramOutgoingOptionsSchema.safeParse(carrier.telegram)
  return options.success ? options.data : undefined
}

const validateEntities = (
  text: string,
  entities: readonly UnknownRecord[],
): void => {
  for (const entity of entities) {
    const { length, offset } = entity
    if (
      !(Number.isInteger(offset) && Number.isInteger(length)) ||
      (offset as number) < 0 ||
      (length as number) <= 0 ||
      (offset as number) + (length as number) > text.length
    ) {
      invalidPayload("Telegram entity offsets do not match the resolved text")
    }
  }
}

export const serializeTelegramEntities = (
  text: string,
  entities: readonly UnknownRecord[],
): UnknownRecord[] => {
  validateEntities(text, entities)
  return entities.map(serializeTelegramObject)
}

const addDeliveryFields = (
  payload: UnknownRecord,
  options: TelegramOutgoingOptions,
): void => {
  if (options.disableNotification !== undefined) {
    payload.disable_notification = options.disableNotification
  }
  if (options.protectContent !== undefined) {
    payload.protect_content = options.protectContent
  }
  if (options.messageEffectId !== undefined) {
    payload.message_effect_id = options.messageEffectId
  }
}

const addTextPresentation = (
  payload: UnknownRecord,
  fallbackText: string,
  options: TelegramOutgoingOptions,
): void => {
  if (options.html !== undefined && options.entities !== undefined) {
    invalidPayload("Telegram HTML and entities are mutually exclusive")
  }

  if (options.html !== undefined) {
    payload.text = options.html
    payload.parse_mode = "HTML"
  } else if (options.entities !== undefined) {
    payload.entities = serializeTelegramEntities(fallbackText, options.entities)
  }

  if (options.linkPreviewOptions !== undefined) {
    payload.link_preview_options = serializeTelegramObject(
      options.linkPreviewOptions,
    )
  }
}

export const buildTelegramTextPayload = ({
  chatId,
  includeReplyMarkup = false,
  options,
  replyMarkup,
  text,
}: TextPayloadProps): UnknownRecord => {
  const payload: UnknownRecord = { chat_id: chatId, text }

  if (options) {
    addTextPresentation(payload, text, options)
    addDeliveryFields(payload, options)
  }

  if (includeReplyMarkup) {
    payload.reply_markup = replyMarkup
  }

  return payload
}

const supportsCaptionPresentation = (kind: TelegramMediaKind): boolean =>
  kind === "animation" || kind === "photo" || kind === "video"

const addCaptionFields = (
  payload: UnknownRecord,
  kind: TelegramMediaKind,
  options: TelegramOutgoingOptions,
  fallbackCaption?: string,
  fallbackParseMode?: "HTML",
): void => {
  const caption = options.caption
  let usesFallback = true

  if (caption) {
    const html = typeof caption.html === "string" ? caption.html : undefined
    const text = typeof caption.text === "string" ? caption.text : undefined
    const entities = Array.isArray(caption.entities)
      ? (caption.entities as UnknownRecord[])
      : undefined

    if (html !== undefined && entities !== undefined) {
      invalidPayload(
        "Telegram caption HTML and entities are mutually exclusive",
      )
    }
    if (entities !== undefined && text === undefined) {
      invalidPayload("Telegram caption entities require caption text")
    }

    if (html !== undefined) {
      payload.caption = html
      payload.parse_mode = "HTML"
      usesFallback = false
    } else if (text !== undefined) {
      payload.caption = text
      usesFallback = false
      if (entities !== undefined) {
        payload.caption_entities = serializeTelegramEntities(text, entities)
      }
    }

    if (supportsCaptionPresentation(kind)) {
      if (caption.hasSpoiler !== undefined) {
        payload.has_spoiler = caption.hasSpoiler
      }
      if (caption.showCaptionAboveMedia !== undefined) {
        payload.show_caption_above_media = caption.showCaptionAboveMedia
      }
    }
  }

  if (usesFallback && fallbackCaption !== undefined) {
    payload.caption = fallbackCaption
    if (fallbackParseMode !== undefined) {
      payload.parse_mode = fallbackParseMode
    }
  }
}

export const buildTelegramMediaPayload = ({
  chatId,
  fallbackCaption,
  fallbackParseMode,
  includeCaption = true,
  includeReplyMarkup = false,
  kind,
  options,
  replyMarkup,
  url,
}: MediaPayloadProps): UnknownRecord => {
  const payload: UnknownRecord = { chat_id: chatId, [kind]: url }

  if (options) {
    if (includeCaption) {
      addCaptionFields(
        payload,
        kind,
        options,
        fallbackCaption,
        fallbackParseMode,
      )
    }
    addDeliveryFields(payload, options)
  } else if (includeCaption && fallbackCaption !== undefined) {
    payload.caption = fallbackCaption
    if (fallbackParseMode !== undefined) {
      payload.parse_mode = fallbackParseMode
    }
  }

  if (includeReplyMarkup) {
    payload.reply_markup = replyMarkup
  }

  return payload
}

const validateRichMessage = (richMessage: UnknownRecord): void => {
  const representationCount = [
    richMessage.html,
    richMessage.markdown,
    richMessage.blocks,
  ].filter((value) => value !== undefined).length

  if (representationCount !== 1) {
    invalidPayload("Telegram rich messages require exactly one representation")
  }
}

export const serializeTelegramRichMessage = (
  richMessage: UnknownRecord,
): UnknownRecord => {
  validateRichMessage(richMessage)
  return serializeTelegramObject(richMessage)
}

export const buildTelegramRichMessagePayload = ({
  chatId,
  includeReplyMarkup = false,
  options,
  replyMarkup,
}: RichPayloadProps): UnknownRecord => {
  const richMessage = options.richMessage
  const serializedRichMessage = richMessage
    ? serializeTelegramRichMessage(richMessage)
    : invalidPayload("Telegram rich message options are missing")

  const payload: UnknownRecord = {
    chat_id: chatId,
    rich_message: serializedRichMessage,
  }
  addDeliveryFields(payload, options)

  if (includeReplyMarkup) {
    payload.reply_markup = replyMarkup
  }

  return payload
}

export const buildTelegramRichDrafts = (
  chatId: string,
  options: TelegramOutgoingOptions,
): TelegramRichDraftSequence => {
  const sequence = options.draftSequence
  if (!sequence) {
    return { intervalMs: 0, payloads: [] }
  }

  const numericChatId = Number(chatId)
  const draftId = sequence.draftId
  const intervalMs = sequence.intervalMs ?? 0
  const updates = sequence.updates ?? []

  if (!Number.isSafeInteger(numericChatId)) {
    invalidPayload("Telegram rich drafts require a numeric chat id")
  }
  if (!Number.isSafeInteger(draftId) || (draftId as number) <= 0) {
    invalidPayload("Telegram rich draft ids must be positive integers")
  }
  if (
    !Number.isInteger(intervalMs) ||
    intervalMs < 0 ||
    intervalMs > MAX_DRAFT_INTERVAL_MS
  ) {
    invalidPayload("Telegram rich draft intervals are out of bounds")
  }
  if (updates.length === 0 || updates.length > MAX_RICH_DRAFT_UPDATES) {
    invalidPayload("Telegram rich draft updates are out of bounds")
  }

  return {
    intervalMs,
    payloads: updates.map((richMessage) => ({
      chat_id: numericChatId,
      draft_id: draftId as number,
      rich_message: serializeTelegramRichMessage(richMessage),
    })),
  }
}

export const isGifAttachment = (attachment: {
  fileType?: unknown
  mimeType?: unknown
  url?: unknown
}): boolean => {
  if (attachment.fileType === "gif") {
    return true
  }
  if (
    typeof attachment.mimeType === "string" &&
    attachment.mimeType.toLowerCase() === "image/gif"
  ) {
    return true
  }
  return (
    typeof attachment.url === "string" && GIF_URL_PATTERN.test(attachment.url)
  )
}
