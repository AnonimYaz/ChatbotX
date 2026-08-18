import { isProxy } from "node:util/types"
import {
  type TelegramMessageOptions,
  telegramMessageOptionsSchema,
} from "@chatbotx.io/flow-config"
import { TelegramAPIException } from "../../../exception"

type UnknownRecord = Record<string, unknown>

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

export type TelegramPreparedRichOutput = {
  drafts: TelegramRichDraftSequence
  finalPayload: UnknownRecord
}

const MAX_DRAFT_INTERVAL_MS = 60_000
const MAX_RICH_DRAFT_UPDATES = 20
const GIF_URL_PATTERN = /\.gif(?:$|[?#])/i
const NUMERIC_CHAT_ID_PATTERN = /^-?[1-9]\d*$/
export const MAX_TELEGRAM_PREFLIGHT_DEPTH = 32
export const MAX_TELEGRAM_PREFLIGHT_NODES = 2048
export const MAX_TELEGRAM_PREFLIGHT_PROPERTIES = 8192
export const MAX_TELEGRAM_PREFLIGHT_STRING_LENGTH = 65_536
export const MAX_TELEGRAM_PREFLIGHT_TOTAL_STRING_LENGTH = 524_288
const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"])

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value)

export const canonicalizeTelegramMetadata = (
  value: unknown,
): UnknownRecord | undefined => {
  const seen = new WeakSet<object>()
  let nodes = 0
  let properties = 0
  let totalStringLength = 0

  const visit = (current: unknown, depth: number): unknown => {
    if (depth > MAX_TELEGRAM_PREFLIGHT_DEPTH) {
      throw new TypeError("Telegram metadata is too deeply nested")
    }
    if (typeof current === "string") {
      totalStringLength += current.length
      if (
        current.length > MAX_TELEGRAM_PREFLIGHT_STRING_LENGTH ||
        totalStringLength > MAX_TELEGRAM_PREFLIGHT_TOTAL_STRING_LENGTH
      ) {
        throw new TypeError(
          "Telegram metadata strings exceed the preflight limit",
        )
      }
      return current
    }
    if (
      current === null ||
      current === undefined ||
      typeof current === "boolean" ||
      typeof current === "number"
    ) {
      return current
    }
    if (typeof current !== "object") {
      throw new TypeError("Telegram metadata contains an unsupported value")
    }

    if (isProxy(current)) {
      throw new TypeError("Telegram metadata proxies are forbidden")
    }
    nodes += 1
    if (nodes > MAX_TELEGRAM_PREFLIGHT_NODES || seen.has(current)) {
      throw new TypeError(
        "Telegram metadata has excessive or repeated structure",
      )
    }
    seen.add(current)

    const prototype = Object.getPrototypeOf(current)
    if (Array.isArray(current)) {
      if (prototype !== Array.prototype) {
        throw new TypeError("Telegram metadata arrays must be plain")
      }
      const lengthDescriptor = Object.getOwnPropertyDescriptor(
        current,
        "length",
      )
      if (!(lengthDescriptor && "value" in lengthDescriptor)) {
        throw new TypeError("Telegram metadata array length is invalid")
      }
      const length = lengthDescriptor.value
      if (
        !Number.isSafeInteger(length) ||
        length < 0 ||
        length > MAX_TELEGRAM_PREFLIGHT_PROPERTIES - properties
      ) {
        throw new TypeError("Telegram metadata arrays must be dense")
      }
      properties += length
      if (properties > MAX_TELEGRAM_PREFLIGHT_PROPERTIES) {
        throw new TypeError("Telegram metadata has too many properties")
      }
      const output: unknown[] = []
      for (let index = 0; index < length; index += 1) {
        const descriptor = Object.getOwnPropertyDescriptor(
          current,
          String(index),
        )
        if (!(descriptor?.enumerable && "value" in descriptor)) {
          throw new TypeError("Telegram metadata arrays require own data items")
        }
        output.push(visit(descriptor.value, depth + 1))
      }
      // The numeric walk consumes the property budget before either native
      // snapshot can allocate in proportion to attacker-controlled own keys.
      // Proxies have already been rejected, so these snapshots cannot trap.
      if (
        Object.getOwnPropertyNames(current).length !== length + 1 ||
        Object.getOwnPropertySymbols(current).length !== 0
      ) {
        throw new TypeError(
          "Telegram metadata arrays contain hidden properties",
        )
      }
      return output
    }

    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError("Telegram metadata objects must be plain")
    }
    const output: UnknownRecord = {}
    let ownEnumerableProperties = 0
    for (const key in current) {
      if (Object.hasOwn(current, key)) {
        if (properties >= MAX_TELEGRAM_PREFLIGHT_PROPERTIES) {
          throw new TypeError("Telegram metadata has too many properties")
        }
        const descriptor = Object.getOwnPropertyDescriptor(current, key)
        properties += 1
        ownEnumerableProperties += 1
        if (DANGEROUS_KEYS.has(key)) {
          throw new TypeError("Telegram metadata contains a forbidden key")
        }
        if (!(descriptor?.enumerable && "value" in descriptor)) {
          throw new TypeError("Telegram metadata requires own data properties")
        }
        output[key] = visit(descriptor.value, depth + 1)
      } else {
        throw new TypeError("Telegram metadata cannot inherit properties")
      }
    }
    // Proxy traps are excluded above. These native own-key snapshots happen only
    // after bounded streaming capture, and are used solely to reject hidden keys.
    if (
      Object.getOwnPropertyNames(current).length !== ownEnumerableProperties ||
      Object.getOwnPropertySymbols(current).length !== 0
    ) {
      throw new TypeError("Telegram metadata contains hidden properties")
    }
    return output
  }

  try {
    const canonical = visit(value, 0)
    return isRecord(canonical) ? canonical : undefined
  } catch {
    return
  }
}

export const readOwnTelegramMetadata = (
  carrier: unknown,
  key: string,
): unknown => {
  try {
    if (typeof carrier !== "object" || carrier === null) {
      return
    }
    if (isProxy(carrier)) {
      return
    }
    const descriptor = Object.getOwnPropertyDescriptor(carrier, key)
    return descriptor?.enumerable && "value" in descriptor
      ? descriptor.value
      : undefined
  } catch {
    return
  }
}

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
  entityText?: string,
): TelegramOutgoingOptions | undefined => {
  const canonical = canonicalizeTelegramMetadata(
    readOwnTelegramMetadata(carrier, "telegram"),
  )
  if (!canonical) {
    return
  }
  const options = telegramMessageOptionsSchema.safeParse(canonical)
  if (!options.success) {
    return
  }
  if (
    options.data.entities !== undefined &&
    entityText !== undefined &&
    !hasValidEntityRanges(entityText, options.data.entities)
  ) {
    return
  }
  return options.data
}

const hasValidEntityRanges = (
  text: string,
  entities: readonly UnknownRecord[],
): boolean =>
  entities.every((entity) => {
    const { length, offset } = entity
    return (
      Number.isInteger(offset) &&
      Number.isInteger(length) &&
      (offset as number) >= 0 &&
      (length as number) > 0 &&
      (offset as number) + (length as number) <= text.length
    )
  })

export const serializeTelegramEntities = (
  text: string,
  entities: readonly UnknownRecord[],
): UnknownRecord[] => {
  if (!hasValidEntityRanges(text, entities)) {
    invalidPayload("Telegram entity offsets do not match the resolved text")
  }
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

  if (
    !(
      NUMERIC_CHAT_ID_PATTERN.test(chatId) &&
      Number.isSafeInteger(numericChatId)
    )
  ) {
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

export const prepareTelegramRichOutput = (
  props: RichPayloadProps,
): TelegramPreparedRichOutput | undefined => {
  try {
    const finalPayload = buildTelegramRichMessagePayload(props)
    const drafts = buildTelegramRichDrafts(props.chatId, props.options)
    return { drafts, finalPayload }
  } catch {
    return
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
