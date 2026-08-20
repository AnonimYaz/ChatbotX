import type { TelegramAuthValue } from "@chatbotx.io/integration-telegram"

export type TelegramCustomEmojiPreviewSource = Readonly<{
  auth: TelegramAuthValue
  fileId: string
  format: "image" | "video"
}>

export type TelegramCustomEmojiPreviewDependencies = Readonly<{
  getFileUrl: (
    auth: TelegramAuthValue,
    fileId: string,
    signal?: AbortSignal,
  ) => Promise<string | undefined>
  fetchFile: (input: string, init: RequestInit) => Promise<Response>
}>

const MAX_TELEGRAM_PREVIEW_BYTES = 2_000_000
const TELEGRAM_PREVIEW_TIMEOUT_MS = 10_000
const ALLOWED_PREVIEW_CONTENT_TYPES = new Set([
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/webm",
])
const GENERIC_BINARY_CONTENT_TYPE = "application/octet-stream"

const detectGenericPreviewContentType = (
  body: ArrayBuffer,
): "image/webp" | undefined => {
  const bytes = new Uint8Array(body)
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp"
  }
  return
}

const assertTelegramFileUrl = (value: string): string => {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error("Invalid Telegram preview URL")
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== "api.telegram.org" ||
    !url.pathname.startsWith("/file/bot") ||
    url.username !== "" ||
    url.password !== "" ||
    url.port !== ""
  ) {
    throw new Error("Invalid Telegram preview URL")
  }
  return url.toString()
}

const readBoundedBody = async (response: Response): Promise<ArrayBuffer> => {
  if (!response.body) {
    return new ArrayBuffer(0)
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      totalBytes += value.byteLength
      if (totalBytes > MAX_TELEGRAM_PREVIEW_BYTES) {
        await reader.cancel()
        throw new Error("Telegram preview is too large")
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const body = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  return body.buffer
}

export const proxyTelegramCustomEmojiPreview = async (
  source: TelegramCustomEmojiPreviewSource,
  dependencies: TelegramCustomEmojiPreviewDependencies,
): Promise<Response> => {
  const signal = AbortSignal.timeout(TELEGRAM_PREVIEW_TIMEOUT_MS)
  const fileUrl = await dependencies.getFileUrl(
    source.auth,
    source.fileId,
    signal,
  )
  if (!fileUrl) {
    throw new Error("Telegram preview file not found")
  }

  const upstream = await dependencies.fetchFile(
    assertTelegramFileUrl(fileUrl),
    {
      redirect: "error",
      signal,
    },
  )
  if (!upstream.ok) {
    throw new Error("Telegram preview download failed")
  }

  const declaredContentType = upstream.headers
    .get("content-type")
    ?.split(";", 1)[0]
  if (
    !(
      declaredContentType &&
      (ALLOWED_PREVIEW_CONTENT_TYPES.has(declaredContentType) ||
        declaredContentType === GENERIC_BINARY_CONTENT_TYPE)
    )
  ) {
    throw new Error("Unsupported Telegram preview content type")
  }
  const declaredLength = Number(upstream.headers.get("content-length") ?? "0")
  if (
    !Number.isFinite(declaredLength) ||
    declaredLength < 0 ||
    declaredLength > MAX_TELEGRAM_PREVIEW_BYTES
  ) {
    throw new Error("Telegram preview is too large")
  }

  const body = await readBoundedBody(upstream)
  const contentType =
    declaredContentType === GENERIC_BINARY_CONTENT_TYPE
      ? detectGenericPreviewContentType(body)
      : declaredContentType
  if (!contentType) {
    throw new Error("Unsupported Telegram preview content type")
  }

  return new Response(body, {
    headers: {
      "cache-control": "private, max-age=86400, stale-while-revalidate=604800",
      "content-type": contentType,
      "x-content-type-options": "nosniff",
    },
  })
}
