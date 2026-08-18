const REDACTED_BOT_TOKEN = "bot[REDACTED]"
const TELEGRAM_BOT_URL_TOKEN =
  /((?:https?:\/\/)?api\.telegram\.org\/(?:file\/)?)(bot[^/\s?#]+)/giu
const BARE_TELEGRAM_BOT_TOKEN = /\bbot\d+:[^\s/?#"'<>]+/giu
const TELEGRAM_ENDPOINT = /^[a-z][a-z0-9_]*$/iu
const HTTP_METHOD = /^[a-z]+$/iu

export type TelegramRequestMetadata = {
  method: string
  endpoint: string
}

export const redactTelegramBotTokens = (value: string): string =>
  value
    .replace(TELEGRAM_BOT_URL_TOKEN, `$1${REDACTED_BOT_TOKEN}`)
    .replace(BARE_TELEGRAM_BOT_TOKEN, REDACTED_BOT_TOKEN)

const sanitizeMetadataValue = (
  value: unknown,
  seen: WeakMap<object, unknown>,
): unknown => {
  if (typeof value === "string") {
    return redactTelegramBotTokens(value)
  }
  if (value === null || typeof value !== "object") {
    return value
  }

  const existing = seen.get(value)
  if (existing !== undefined) {
    return existing
  }

  if (Array.isArray(value)) {
    const sanitized: unknown[] = []
    seen.set(value, sanitized)
    for (const item of value) {
      sanitized.push(sanitizeMetadataValue(item, seen))
    }
    return sanitized
  }

  if (value instanceof Error) {
    const sanitized = new Error(redactTelegramBotTokens(value.message))
    seen.set(value, sanitized)
    sanitized.name = redactTelegramBotTokens(value.name)
    if (typeof value.stack === "string") {
      sanitized.stack = redactTelegramBotTokens(value.stack)
    }
    return sanitized
  }

  const sanitized: Record<string, unknown> = {}
  seen.set(value, sanitized)
  for (const [key, item] of Object.entries(value)) {
    sanitized[redactTelegramBotTokens(key)] = sanitizeMetadataValue(item, seen)
  }
  return sanitized
}

export const sanitizeTelegramStructuredMetadata = (value: unknown): unknown =>
  sanitizeMetadataValue(value, new WeakMap())

export const sanitizeTelegramEndpoint = (endpoint: unknown): string => {
  if (typeof endpoint !== "string") {
    return "unknown"
  }

  const redacted = redactTelegramBotTokens(endpoint)
  return TELEGRAM_ENDPOINT.test(redacted) ? redacted : "unknown"
}

const sanitizeHttpMethod = (method: unknown): string =>
  typeof method === "string" && HTTP_METHOD.test(method)
    ? method.toUpperCase()
    : "UNKNOWN"

export const getTelegramRequestMetadata = (request: {
  method?: unknown
  url?: unknown
}): TelegramRequestMetadata => {
  const method = sanitizeHttpMethod(request.method)

  if (typeof request.url !== "string") {
    return { method, endpoint: "unknown" }
  }

  try {
    const url = new URL(request.url)
    if (url.protocol !== "https:" || url.hostname !== "api.telegram.org") {
      return { method, endpoint: "unknown" }
    }

    const segments = url.pathname.split("/").filter(Boolean)
    const botSegment = segments.findIndex((segment) =>
      segment.toLowerCase().startsWith("bot"),
    )
    const endpoint = sanitizeTelegramEndpoint(segments[botSegment + 1])
    return { method, endpoint }
  } catch {
    return { method, endpoint: "unknown" }
  }
}

export const sanitizeTelegramRequestMetadata = (request: {
  endpoint?: unknown
  method?: unknown
  url?: unknown
}): TelegramRequestMetadata => {
  if (typeof request.url === "string") {
    return getTelegramRequestMetadata(request)
  }

  return {
    method: sanitizeHttpMethod(request.method),
    endpoint: sanitizeTelegramEndpoint(request.endpoint),
  }
}
