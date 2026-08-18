import { SdkException } from "@chatbotx.io/sdk"
import { isHTTPError } from "ky"
import {
  redactTelegramBotTokens,
  sanitizeTelegramEndpoint,
  sanitizeTelegramRequestMetadata,
  sanitizeTelegramStructuredMetadata,
  type TelegramRequestMetadata,
} from "./lib/error-sanitizer"
import { logger } from "./lib/logger"

function asObject<T>(value: unknown): T | undefined {
  return typeof value === "object" && value !== null ? (value as T) : undefined
}

const FALLBACK_HTTP_STATUS = 400
const FALLBACK_ERROR_MESSAGE = "Telegram API call failed"

type ErrorBody = {
  error_code?: number
  description?: string
}
type OriginShape = {
  httpStatus?: unknown
  errorBody?: unknown
  request?: unknown
}

export type ChannelErrorSource = {
  httpStatusCode: number
  code?: number | string
  subCode?: number | string | null
  type?: string
  message?: string
}

export type SanitizedTelegramOriginError = Error & {
  httpStatus: number
  errorBody?: ErrorBody
  request?: TelegramRequestMetadata
}

const normalizeHttpStatus = (value: unknown): number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  Number.isInteger(value) &&
  value >= 100 &&
  value <= 599
    ? value
    : FALLBACK_HTTP_STATUS

const sanitizeErrorBody = (body: unknown): ErrorBody | undefined => {
  const shaped = asObject<{
    error_code?: unknown
    description?: unknown
  }>(body)
  if (!shaped) {
    return
  }

  return {
    error_code:
      typeof shaped.error_code === "number" &&
      Number.isFinite(shaped.error_code)
        ? shaped.error_code
        : undefined,
    description:
      typeof shaped.description === "string"
        ? redactTelegramBotTokens(shaped.description)
        : undefined,
  }
}

export function parseOriginError(originError: unknown): ChannelErrorSource {
  if (isHTTPError(originError)) {
    const body = sanitizeErrorBody(asObject<ErrorBody>(originError.data))
    return {
      httpStatusCode: normalizeHttpStatus(originError.response.status),
      code: body?.error_code,
      message: body?.description,
    }
  }

  const shaped = asObject<OriginShape>(originError)
  if (shaped?.httpStatus !== undefined) {
    const body = sanitizeErrorBody(shaped.errorBody)
    return {
      httpStatusCode: normalizeHttpStatus(shaped.httpStatus),
      code: body?.error_code,
      message: body?.description,
    }
  }

  return {
    httpStatusCode: FALLBACK_HTTP_STATUS,
    message:
      originError instanceof Error
        ? redactTelegramBotTokens(originError.message)
        : undefined,
  }
}

const extractRequestMetadata = (
  originError: unknown,
): TelegramRequestMetadata | undefined => {
  const request = asObject<{
    endpoint?: unknown
    method?: unknown
    url?: unknown
  }>(asObject<OriginShape>(originError)?.request)
  if (!request) {
    return
  }

  return sanitizeTelegramRequestMetadata(request)
}

export const sanitizeTelegramOriginError = (
  originError: unknown,
): SanitizedTelegramOriginError => {
  const source = parseOriginError(originError)
  const safeError = new Error(
    source.message ?? FALLBACK_ERROR_MESSAGE,
  ) as SanitizedTelegramOriginError
  safeError.name = "TelegramOriginError"
  safeError.httpStatus = source.httpStatusCode

  const errorBody: ErrorBody = {
    error_code: typeof source.code === "number" ? source.code : undefined,
    description: source.message,
  }
  if (
    errorBody.error_code !== undefined ||
    errorBody.description !== undefined
  ) {
    safeError.errorBody = errorBody
  }

  const request = extractRequestMetadata(originError)
  if (request) {
    safeError.request = request
  }

  return safeError
}

const sanitizeOptionalString = <T extends string | number | null | undefined>(
  value: T,
): T =>
  (typeof value === "string" ? redactTelegramBotTokens(value) : value) as T

export class TelegramException extends SdkException {
  constructor(
    message: string,
    httpStatusCode: number = FALLBACK_HTTP_STATUS,
    code: string | number = "telegramError",
    subCode?: string | number | null,
    type?: string,
    originError?: unknown,
  ) {
    super(
      redactTelegramBotTokens(message),
      sanitizeOptionalString(code),
      normalizeHttpStatus(httpStatusCode),
      sanitizeOptionalString(subCode),
      sanitizeOptionalString(type),
    )
    if (originError !== undefined) {
      this.setOriginError(sanitizeTelegramOriginError(originError))
    }
  }
}

export class TelegramWebhookException extends TelegramException {
  readonly webhookData?: unknown

  constructor(message: string, webhookData?: unknown) {
    super(`Webhook error: ${message}`)
    this.webhookData = sanitizeTelegramStructuredMetadata(webhookData)
  }
}

export class TelegramAPIException extends TelegramException {}

/**
 * Wraps an async API call with standardized Telegram error handling.
 * Preserves only sanitized Telegram response and request metadata on
 * `originError` for the mapToChannelError() step.
 */
export const rescue = async <T>(
  endpoint: string,
  fn: () => Promise<T>,
): Promise<T> => {
  try {
    return await fn()
  } catch (error) {
    let originError: unknown = error
    if (error instanceof TelegramException) {
      originError = error.getOriginError() ?? error
    }

    const safeOriginError = sanitizeTelegramOriginError(originError)
    const sdkException = parseOriginError(safeOriginError)
    const safeEndpoint = sanitizeTelegramEndpoint(endpoint)

    logger.error(
      {
        err: safeOriginError,
        endpoint: safeEndpoint,
        httpStatusCode: sdkException.httpStatusCode,
        code: sdkException.code,
      },
      `Telegram API call failed: ${safeEndpoint}`,
    )

    throw new TelegramAPIException(
      sdkException.message ?? safeEndpoint,
      sdkException.httpStatusCode,
      sdkException.code,
      sdkException.subCode,
      sdkException.type,
      safeOriginError,
    )
  }
}
