import { SdkException } from "@chatbotx.io/sdk"
import { isHTTPError } from "ky"
import {
  getOwnDataProperty,
  getSafeResponseProperty,
  redactTelegramBotTokens,
  sanitizeTelegramEndpoint,
  sanitizeTelegramRequestMetadata,
  sanitizeTelegramStructuredMetadata,
  type TelegramRequestMetadata,
} from "./lib/error-sanitizer"
import { logger } from "./lib/logger"

const FALLBACK_HTTP_STATUS = 400
const FALLBACK_ERROR_MESSAGE = "Telegram API call failed"

type ErrorBody = {
  error_code?: number
  description?: string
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

const safelyIsHttpError = (value: unknown): boolean => {
  try {
    return isHTTPError(value)
  } catch {
    return false
  }
}

const safelyIsError = (value: unknown): value is Error => {
  try {
    return value instanceof Error
  } catch {
    return false
  }
}

const sanitizeErrorBody = (body: unknown): ErrorBody | undefined => {
  if (typeof body !== "object" || body === null) {
    return
  }

  const errorCode = getOwnDataProperty(body, "error_code")
  const description = getOwnDataProperty(body, "description")

  return {
    error_code:
      typeof errorCode === "number" && Number.isFinite(errorCode)
        ? errorCode
        : undefined,
    description:
      typeof description === "string"
        ? redactTelegramBotTokens(description)
        : undefined,
  }
}

export function parseOriginError(originError: unknown): ChannelErrorSource {
  if (safelyIsHttpError(originError)) {
    const body = sanitizeErrorBody(getOwnDataProperty(originError, "data"))
    const response = getOwnDataProperty(originError, "response")
    return {
      httpStatusCode: normalizeHttpStatus(
        getSafeResponseProperty(response, "status"),
      ),
      code: body?.error_code,
      message: body?.description,
    }
  }

  const httpStatus = getOwnDataProperty(originError, "httpStatus")
  if (httpStatus !== undefined) {
    const body = sanitizeErrorBody(getOwnDataProperty(originError, "errorBody"))
    return {
      httpStatusCode: normalizeHttpStatus(httpStatus),
      code: body?.error_code,
      message: body?.description,
    }
  }

  const errorMessage = safelyIsError(originError)
    ? getOwnDataProperty(originError, "message")
    : undefined

  return {
    httpStatusCode: FALLBACK_HTTP_STATUS,
    message:
      typeof errorMessage === "string"
        ? redactTelegramBotTokens(errorMessage)
        : undefined,
  }
}

const extractRequestMetadata = (
  originError: unknown,
): TelegramRequestMetadata | undefined => {
  const request = getOwnDataProperty(originError, "request")
  if (typeof request !== "object" || request === null) {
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

const safelyIsTelegramException = (
  value: unknown,
): value is TelegramException => {
  try {
    return value instanceof TelegramException
  } catch {
    return false
  }
}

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
    if (safelyIsTelegramException(error)) {
      try {
        originError = SdkException.prototype.getOriginError.call(error) ?? error
      } catch {
        originError = undefined
      }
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
