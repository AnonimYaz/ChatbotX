import ky, { isHTTPError, type KyInstance } from "ky"
import {
  parseOriginError,
  sanitizeTelegramOriginError,
  TelegramAPIException,
} from "../exception"
import {
  getTelegramRequestMetadata,
  redactTelegramBotTokens,
} from "./error-sanitizer"
import { logger } from "./logger"

type GetOptions = {
  searchParams?: Record<string, string>
  signal?: AbortSignal
}

type PostOptions = {
  json?: unknown
}

class TelegramHttpClient {
  private readonly client: KyInstance

  constructor(botToken: string) {
    this.client = ky.create({
      baseUrl: `https://api.telegram.org/bot${botToken}/`,
      timeout: 30_000,
      retry: {
        limit: 3,
        methods: ["get", "post"],
        statusCodes: [408, 413, 429, 500, 502, 503, 504],
        backoffLimit: 1000,
      },
      hooks: {
        beforeError: [
          ({ error, request }) => {
            if (isHTTPError(error)) {
              const requestMetadata = getTelegramRequestMetadata(request)
              const statusText = redactTelegramBotTokens(
                error.response.statusText,
              )
              logger.error(
                {
                  status: error.response.status,
                  statusText,
                  ...requestMetadata,
                },
                `HTTP ${error.response.status}: ${statusText}`,
              )
            }
            return error
          },
        ],
      },
    })
  }

  private toException(error: unknown): TelegramAPIException {
    const sdkException = parseOriginError(error)
    const safeOriginError = sanitizeTelegramOriginError(error)

    return new TelegramAPIException(
      sdkException.message ?? "Telegram API call failed",
      sdkException.httpStatusCode,
      sdkException.code,
      sdkException.subCode,
      sdkException.type,
      safeOriginError,
    )
  }

  private async request<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call()
    } catch (error) {
      throw this.toException(error)
    }
  }

  get<T>(endpoint: string, options?: GetOptions): Promise<T> {
    return this.request(() => this.client.get(endpoint, options).json<T>())
  }

  post<T>(endpoint: string, options?: PostOptions): Promise<T> {
    return this.request(() => this.client.post(endpoint, options).json<T>())
  }
}

export const createTelegramClient = (botToken: string): TelegramHttpClient =>
  new TelegramHttpClient(botToken)
