import {
  type Context,
  contentTypes,
  guessFileTypeFromMimeType,
  type IncomingAttachment,
  type IncomingContact,
  type IncomingMessage,
  messageTypes,
  type ReceivedMessageResult,
  type TelegramIncomingMessageMetadata,
} from "@chatbotx.io/sdk"
import { createId } from "@chatbotx.io/utils"
import { getTelegramFileUrl } from "../../apis/bot"
import { TelegramException } from "../../exception"
import { logger } from "../../lib/logger"
import type {
  TelegramAuthValue,
  TelegramIncomingRichMessage,
  TelegramMessage,
  TelegramPhotoSize,
  TelegramUpdate,
} from "../../schema"
import { telegramUpdateSchema } from "../../schema"

export const receiveMessage = async ({
  ctx,
  data,
}: {
  ctx: Context<TelegramAuthValue>
  data: {
    integrationType: string
    integrationIdentifier: string
    payload: unknown
  }
}): Promise<ReceivedMessageResult> => {
  const update = telegramUpdateSchema.parse(data.payload)

  if (update.callback_query) {
    return receiveCallbackQuery(update)
  }

  if (!update.message) {
    throw new TelegramException("No message or callback_query in update")
  }

  return await getMessageResult(ctx, update.message)
}

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined

const flattenRichText = (value: unknown): string => {
  const parts: string[] = []
  const stack: unknown[] = [value]
  let visited = 0

  while (stack.length > 0 && visited < 20_000) {
    visited += 1
    const item = stack.pop()
    if (typeof item === "string") {
      parts.push(item)
      continue
    }
    if (Array.isArray(item)) {
      for (let index = item.length - 1; index >= 0; index -= 1) {
        stack.push(item[index])
      }
      continue
    }
    const record = asRecord(item)
    if (!record) {
      continue
    }
    if (
      record.type === "custom_emoji" &&
      typeof record.alternativeText === "string"
    ) {
      parts.push(record.alternativeText)
    } else if (record.text !== undefined) {
      stack.push(record.text)
    }
  }

  return parts.join("")
}

const getRichMessagePlainText = (
  richMessage: TelegramIncomingRichMessage,
): string => {
  if (typeof richMessage.markdown === "string") {
    return richMessage.markdown
  }
  if (typeof richMessage.html === "string") {
    return richMessage.html
  }

  const lines: string[] = []
  const blocks = Array.isArray(richMessage.blocks) ? richMessage.blocks : []
  const stack: unknown[] = [...blocks].reverse()
  let visited = 0
  const append = (value: unknown) => {
    const text = flattenRichText(value).trim()
    if (text) {
      lines.push(text)
    }
  }

  while (stack.length > 0 && visited < 20_000) {
    visited += 1
    const block = asRecord(stack.pop())
    if (!block) {
      continue
    }

    if (block.type === "mathematical_expression") {
      append(block.expression)
    } else if (block.type === "details") {
      append(block.summary)
    } else if (block.type === "table") {
      append(block.caption)
      if (Array.isArray(block.cells)) {
        for (const row of block.cells) {
          if (!Array.isArray(row)) {
            continue
          }
          for (const cell of row) {
            append(asRecord(cell)?.text)
          }
        }
      }
    } else if (
      ["animation", "audio", "photo", "video", "voice_note"].includes(
        String(block.type),
      )
    ) {
      const caption = asRecord(block.caption)
      append(caption?.text ?? block.caption)
      append(caption?.credit)
    } else {
      append(block.text)
    }

    if (Array.isArray(block.blocks)) {
      for (let index = block.blocks.length - 1; index >= 0; index -= 1) {
        stack.push(block.blocks[index])
      }
    }
  }

  return lines.join("\n")
}

const getTelegramMetadata = (
  message: TelegramMessage,
): TelegramIncomingMessageMetadata | undefined => {
  const hasMetadata =
    message.entities !== undefined ||
    message.caption_entities !== undefined ||
    message.effect_id !== undefined ||
    message.has_media_spoiler !== undefined ||
    message.show_caption_above_media !== undefined ||
    message.rich_message !== undefined
  if (!hasMetadata) {
    return
  }

  const metadata: TelegramIncomingMessageMetadata = {
    chatType: message.chat.type,
  }
  if (message.entities !== undefined) {
    metadata.entities = message.entities
  }
  if (message.effect_id !== undefined) {
    metadata.messageEffectId = message.effect_id
  }
  if (message.has_media_spoiler !== undefined) {
    metadata.hasMediaSpoiler = message.has_media_spoiler
  }
  if (message.show_caption_above_media !== undefined) {
    metadata.showCaptionAboveMedia = message.show_caption_above_media
  }
  if (message.caption_entities !== undefined && message.caption !== undefined) {
    metadata.caption = {
      text: message.caption,
      entities: message.caption_entities,
    }
  }
  if (message.rich_message !== undefined) {
    metadata.richMessage = message.rich_message
  }
  return metadata
}

const getMessageResult = async (
  ctx: Context<TelegramAuthValue>,
  message: TelegramMessage,
): Promise<ReceivedMessageResult> => {
  const contactId = String(message.from?.id ?? message.chat.id)

  const attachments = await getMessageAttachments(ctx, message)
  const telegramMetadata = getTelegramMetadata(message)

  const incomingMessage: IncomingMessage = {
    sourceId: String(message.message_id),
    messageType: messageTypes.enum.incoming,
    text:
      message.text ??
      message.caption ??
      (message.rich_message
        ? getRichMessagePlainText(message.rich_message)
        : undefined),
    contentType: contentTypes.enum.text,
    attachments,
    ...(telegramMetadata
      ? { contentAttributes: { telegram: telegramMetadata } }
      : {}),
  }

  const contact: IncomingContact = {
    sourceId: contactId,
    firstName: message.from?.first_name,
    lastName: message.from?.last_name,
    locale: message.from?.language_code,
  }

  // Calculate ref from /start command
  let ref: string | null = null
  if (message.text?.startsWith("/start")) {
    ref = message.text.split(" ")[1]
  }

  return {
    message: incomingMessage,
    contact,
    postbackAction: null,
    quickReplyAction: null,
    ref,
  }
}

const receiveCallbackQuery = (
  update: TelegramUpdate,
): ReceivedMessageResult => {
  const callbackQuery = update.callback_query
  if (!callbackQuery) {
    throw new TelegramException("Missing callback_query")
  }

  const userId = callbackQuery.from.id
  const chatId = callbackQuery.message?.chat.id ?? userId
  const payload = callbackQuery.data ?? ""

  const incomingMessage: IncomingMessage = {
    sourceId: String(callbackQuery.id),
    messageType: messageTypes.enum.incoming,
    text: payload,
    contentType: contentTypes.enum.text,
    attachments: [],
  }

  const contact: IncomingContact = {
    sourceId: String(chatId),
    firstName: callbackQuery.from.first_name,
    lastName: callbackQuery.from.last_name,
    locale: callbackQuery.from.language_code,
  }

  return {
    message: incomingMessage,
    contact,
    postbackAction: payload,
    quickReplyAction: null,
    ref: null,
  }
}

const getMessageAttachments = async (
  ctx: Context<TelegramAuthValue>,
  message: TelegramMessage,
): Promise<IncomingAttachment[]> => {
  const attachments: IncomingAttachment[] = []
  if (!ctx.uploader) {
    return attachments
  }
  const sources: TelegramAttachmentSource[] = []

  if (message.photo) {
    const largestPhoto = getLargestPhoto(message.photo)
    if (largestPhoto) {
      sources.push({ fileId: largestPhoto.file_id, mimeType: "image/jpeg" })
    }
  }

  if (message.document) {
    sources.push({
      fileId: message.document.file_id,
      mimeType: message.document.mime_type ?? "application/octet-stream",
    })
  }

  if (message.audio) {
    sources.push({
      fileId: message.audio.file_id,
      mimeType: message.audio.mime_type ?? "audio/mpeg",
    })
  }

  if (message.video) {
    sources.push({
      fileId: message.video.file_id,
      mimeType: message.video.mime_type ?? "video/mp4",
    })
  }

  if (message.voice) {
    sources.push({
      fileId: message.voice.file_id,
      mimeType: message.voice.mime_type ?? "audio/ogg",
    })
  }

  if (message.rich_message) {
    sources.push(...getRichMessageAttachmentSources(message.rich_message))
  }

  const uniqueSources: TelegramAttachmentSource[] = []
  const seenFileIds = new Set<string>()
  for (const source of sources) {
    if (seenFileIds.has(source.fileId)) {
      continue
    }
    seenFileIds.add(source.fileId)
    uniqueSources.push(source)
    if (uniqueSources.length === TELEGRAM_MAX_INCOMING_ATTACHMENTS) {
      break
    }
  }

  let downloadedBytes = 0
  for (const source of uniqueSources) {
    const remainingAggregateBytes =
      TELEGRAM_MAX_INCOMING_ATTACHMENT_BYTES - downloadedBytes
    if (remainingAggregateBytes <= 0) {
      break
    }
    const result = await downloadAndUploadFile(
      ctx,
      source.fileId,
      source.mimeType,
      remainingAggregateBytes,
    )
    downloadedBytes += result.consumedBytes
    if (result.attachment) {
      attachments.push(result.attachment)
    }
    if (result.aggregateLimitExceeded) {
      break
    }
  }

  return attachments
}

type TelegramRichMediaType =
  | "animation"
  | "audio"
  | "photo"
  | "video"
  | "voice_note"

type TelegramAttachmentSource = {
  fileId: string
  mimeType: string
}

const TELEGRAM_MAX_INCOMING_ATTACHMENTS = 10
const TELEGRAM_MAX_INCOMING_FILE_BYTES = 20 * 1024 * 1024
const TELEGRAM_MAX_INCOMING_ATTACHMENT_BYTES = 50 * 1024 * 1024
export const TELEGRAM_INCOMING_FILE_DEADLINE_MS = 15_000

const waitForTelegramFileWork = <T>(
  operation: Promise<T>,
  signal: AbortSignal,
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new Error("Telegram attachment download deadline exceeded"))
    }
    signal.addEventListener("abort", onAbort, { once: true })
    Promise.resolve(operation).then(
      (value) => {
        signal.removeEventListener("abort", onAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort)
        reject(error)
      },
    )
  })

const telegramRichMediaTypes = new Set<TelegramRichMediaType>([
  "animation",
  "audio",
  "photo",
  "video",
  "voice_note",
])

const telegramRichMediaMimeTypes: Readonly<
  Record<TelegramRichMediaType, string>
> = {
  animation: "video/mp4",
  audio: "audio/mpeg",
  photo: "image/jpeg",
  video: "video/mp4",
  voice_note: "audio/ogg",
}

const telegramUriSchemePattern = /^[a-z][a-z\d+.-]*:/i

const isTelegramRichMediaType = (
  value: unknown,
): value is TelegramRichMediaType =>
  typeof value === "string" &&
  telegramRichMediaTypes.has(value as TelegramRichMediaType)

const isTelegramFileId = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.trim() === value &&
  !telegramUriSchemePattern.test(value) &&
  !value.startsWith("//")

const getRichMediaMimeType = (
  type: TelegramRichMediaType,
  media: Record<string, unknown>,
): string => {
  const explicitMimeType = media.mime_type ?? media.mimeType
  if (typeof explicitMimeType === "string") {
    return explicitMimeType
  }
  return telegramRichMediaMimeTypes[type]
}

const getLargestRichPhoto = (
  value: unknown,
): Record<string, unknown> | undefined => {
  if (!Array.isArray(value)) {
    return asRecord(value)
  }

  return value.reduce<Record<string, unknown> | undefined>((largest, photo) => {
    const record = asRecord(photo)
    if (!record) {
      return largest
    }
    if (!largest) {
      return record
    }
    return typeof record.file_size === "number" &&
      typeof largest.file_size === "number" &&
      record.file_size > largest.file_size
      ? record
      : largest
  }, undefined)
}

const getRichMessageAttachmentSources = (
  richMessage: TelegramIncomingRichMessage,
): TelegramAttachmentSource[] => {
  const sources: TelegramAttachmentSource[] = []
  const append = (
    type: unknown,
    fileId: unknown,
    media: Record<string, unknown>,
  ) => {
    if (!(isTelegramRichMediaType(type) && isTelegramFileId(fileId))) {
      return
    }
    sources.push({
      fileId,
      mimeType: getRichMediaMimeType(type, media),
    })
  }

  if (Array.isArray(richMessage.media)) {
    for (const mediaItem of richMessage.media) {
      const media = asRecord(asRecord(mediaItem)?.media)
      if (media) {
        append(media.type, media.media, media)
      }
    }
  }

  const blocks = Array.isArray(richMessage.blocks) ? richMessage.blocks : []
  const stack: unknown[] = [...blocks].reverse()
  while (stack.length > 0) {
    const block = asRecord(stack.pop())
    if (!block) {
      continue
    }

    const type = block.type
    if (isTelegramRichMediaType(type)) {
      const mediaValue =
        block[type] ?? (type === "voice_note" ? block.voiceNote : undefined)
      const media =
        type === "photo"
          ? getLargestRichPhoto(mediaValue)
          : asRecord(mediaValue)
      if (media) {
        append(type, media.file_id ?? media.fileId, media)
      }
    }

    if (Array.isArray(block.blocks)) {
      for (let index = block.blocks.length - 1; index >= 0; index -= 1) {
        stack.push(block.blocks[index])
      }
    }
  }

  return sources
}

const downloadAndUploadFile = async (
  ctx: Context<TelegramAuthValue>,
  fileId: string,
  mimeType: string,
  remainingAggregateBytes: number,
): Promise<{
  attachment: IncomingAttachment | null
  aggregateLimitExceeded: boolean
  consumedBytes: number
}> => {
  let consumedBytes = 0
  try {
    const uploader = ctx.uploader
    if (
      uploader?.supportsUploadDeadline !== true ||
      !uploader.putObjectWithDeadline
    ) {
      return {
        attachment: null,
        aggregateLimitExceeded: false,
        consumedBytes,
      }
    }

    const maximumBytes = Math.min(
      TELEGRAM_MAX_INCOMING_FILE_BYTES,
      remainingAggregateBytes,
    )
    const controller = new AbortController()
    const deadlineAt = Date.now() + TELEGRAM_INCOMING_FILE_DEADLINE_MS
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
    let readerFinished = false
    let readerCancelled = false
    const cancelReader = () => {
      if (!reader || readerFinished || readerCancelled) {
        return
      }
      readerCancelled = true
      reader.cancel().catch(() => undefined)
    }
    const deadlineTimer = setTimeout(() => {
      controller.abort()
    }, TELEGRAM_INCOMING_FILE_DEADLINE_MS)
    let bytes: Buffer | undefined
    let byteLength = 0

    try {
      const fileUrl = await waitForTelegramFileWork(
        getTelegramFileUrl(ctx.auth, fileId, controller.signal),
        controller.signal,
      )
      if (!fileUrl) {
        return {
          attachment: null,
          aggregateLimitExceeded: false,
          consumedBytes,
        }
      }

      const response = await waitForTelegramFileWork(
        fetch(fileUrl, { signal: controller.signal }),
        controller.signal,
      )
      if (!response.ok) {
        response.body?.cancel().catch(() => undefined)
        return {
          attachment: null,
          aggregateLimitExceeded: false,
          consumedBytes,
        }
      }
      if (!response.body) {
        return {
          attachment: null,
          aggregateLimitExceeded: false,
          consumedBytes,
        }
      }

      const contentLengthHeader = response.headers.get("content-length")
      const contentLength = contentLengthHeader
        ? Number(contentLengthHeader)
        : undefined
      if (
        contentLength !== undefined &&
        Number.isSafeInteger(contentLength) &&
        contentLength >= 0 &&
        contentLength > maximumBytes
      ) {
        response.body.cancel().catch(() => undefined)
        return {
          attachment: null,
          aggregateLimitExceeded: false,
          consumedBytes,
        }
      }

      reader = response.body.getReader()
      const chunks: Uint8Array[] = []
      while (true) {
        const { done, value } = await waitForTelegramFileWork(
          reader.read(),
          controller.signal,
        )
        if (done) {
          readerFinished = true
          break
        }
        if (byteLength + value.byteLength > maximumBytes) {
          consumedBytes = byteLength + value.byteLength
          cancelReader()
          return {
            attachment: null,
            aggregateLimitExceeded:
              remainingAggregateBytes < TELEGRAM_MAX_INCOMING_FILE_BYTES &&
              byteLength + value.byteLength > remainingAggregateBytes,
            consumedBytes,
          }
        }
        chunks.push(value)
        byteLength += value.byteLength
        consumedBytes = byteLength
      }
      bytes = Buffer.concat(chunks, byteLength)
      const upload = await uploader.putObjectWithDeadline(
        ctx.storagePrefix,
        bytes,
        {
          ACL: "public-read",
          ContentType: mimeType,
        },
        { deadlineAt, signal: controller.signal },
      )

      return {
        attachment: {
          sourceId: createId(),
          originPath: upload.path,
          fileType: guessFileTypeFromMimeType(mimeType),
          mimeType,
          size: byteLength,
        },
        aggregateLimitExceeded: false,
        consumedBytes,
      }
    } finally {
      clearTimeout(deadlineTimer)
      cancelReader()
    }
  } catch {
    logger.error("downloadAndUploadFile error")
    return {
      attachment: null,
      aggregateLimitExceeded: false,
      consumedBytes,
    }
  }
}

const getLargestPhoto = (
  photos: TelegramPhotoSize[],
): TelegramPhotoSize | undefined =>
  photos.reduce<TelegramPhotoSize | undefined>((largest, photo) => {
    if (!largest) {
      return photo
    }
    return typeof photo.file_size === "number" &&
      typeof largest.file_size === "number" &&
      photo.file_size > largest.file_size
      ? photo
      : largest
  }, undefined)
