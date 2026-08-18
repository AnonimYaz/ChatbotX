import { inspect } from "node:util"
import { ChannelErrorCategory } from "@chatbotx.io/sdk"
import { isHTTPError } from "ky"
import { afterEach, describe, expect, test, vi } from "vitest"

const loggerError = vi.hoisted(() => vi.fn())

vi.mock("../src/lib/logger", () => ({
  logger: {
    debug: vi.fn(),
    error: loggerError,
  },
}))

import { sendTelegramMessage } from "../src/apis/bot"
import {
  parseOriginError,
  rescue,
  sanitizeTelegramOriginError,
  TelegramAPIException,
  TelegramWebhookException,
} from "../src/exception"
import { mapToChannelError } from "../src/lib/error-mapper"
import {
  redactTelegramBotTokens,
  sanitizeTelegramStructuredMetadata,
} from "../src/lib/error-sanitizer"

const SYNTHETIC_BOT_TOKEN = "123456789:TEST_ONLY_FAKE_SECRET"
const BARE_SYNTHETIC_BOT_TOKEN = SYNTHETIC_BOT_TOKEN
const API_DESCRIPTION = "Bad Request: chat not found"

const captureRejection = async (
  promise: Promise<unknown>,
): Promise<unknown> => {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error("Expected promise to reject")
}

const serialize = (value: unknown): string =>
  inspect(value, { depth: 12, getters: true })

const json = (value: unknown): string => {
  try {
    return JSON.stringify(value) ?? ""
  } catch {
    return "[unserializable]"
  }
}

afterEach(() => {
  loggerError.mockReset()
  vi.unstubAllGlobals()
})

describe("Telegram HTTP error redaction", () => {
  test("redacts bare tokens adjacent to leading word characters", () => {
    expect(
      [
        `x${BARE_SYNTHETIC_BOT_TOKEN}`,
        `_${BARE_SYNTHETIC_BOT_TOKEN}`,
        `prefixbot${BARE_SYNTHETIC_BOT_TOKEN}`,
      ].map(redactTelegramBotTokens),
    ).toEqual(["xbot[REDACTED]", "_bot[REDACTED]", "prefixbot[REDACTED]"])
  })

  test("keeps Telegram error mapping usable without exposing the bot token", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: false,
            error_code: 401,
            description: API_DESCRIPTION,
          }),
          {
            status: 401,
            statusText: "Unauthorized",
            headers: { "Content-Type": "application/json" },
          },
        ),
    )
    vi.stubGlobal("fetch", fetchMock)

    const thrown = await captureRejection(
      sendTelegramMessage(
        { secretText: SYNTHETIC_BOT_TOKEN } as never,
        { chat_id: "42", text: "hello" } as never,
      ),
    )

    expect(thrown).toBeInstanceOf(TelegramAPIException)
    const error = thrown as TelegramAPIException
    const origin = error.getOriginError() as
      | (Error & {
          request?: { endpoint?: string; method?: string; url?: string }
        })
      | undefined

    const leakSurfaces = [
      error.message,
      error.stack,
      json(error),
      serialize(error),
      json(error.cause),
      serialize(error.cause),
      origin?.message,
      origin?.stack,
      json(origin),
      serialize(origin),
      origin?.request?.url,
      json(loggerError.mock.calls),
      serialize(loggerError.mock.calls),
    ].join("\n")

    expect(leakSurfaces).not.toContain(SYNTHETIC_BOT_TOKEN)
    expect(error).toMatchObject({
      message: API_DESCRIPTION,
      code: 401,
      httpStatusCode: 401,
    })
    expect(isHTTPError(origin)).toBe(false)
    expect(origin).toMatchObject({
      httpStatus: 401,
      errorBody: {
        error_code: 401,
        description: API_DESCRIPTION,
      },
      request: {
        method: "POST",
        endpoint: "sendMessage",
      },
    })
    expect(origin).not.toHaveProperty("response")
    expect(origin).not.toHaveProperty("options")
    expect(origin).not.toHaveProperty("request.url")

    expect(loggerError).toHaveBeenCalledTimes(2)
    expect(loggerError.mock.calls[0]?.[0]).toMatchObject({
      status: 401,
      statusText: "Unauthorized",
      method: "POST",
      endpoint: "sendMessage",
    })
    expect(loggerError.mock.calls[0]?.[0]).not.toHaveProperty("url")
    expect(loggerError.mock.calls[1]?.[0]).toMatchObject({
      endpoint: "sendMessage",
      httpStatusCode: 401,
      code: 401,
    })
    expect(loggerError.mock.calls[1]?.[0]).toHaveProperty("err")

    const mapped = mapToChannelError(error)
    expect(mapped).toMatchObject({
      message: API_DESCRIPTION,
      code: 401,
      httpStatusCode: 401,
      category: ChannelErrorCategory.INVALID_RECIPIENT,
    })
  })

  test("redacts a realistic bare token and Telegram URLs across a mocked Ky failure", async () => {
    const apiUrl = `https://api.telegram.org/bot${BARE_SYNTHETIC_BOT_TOKEN}/sendMessage`
    const fileUrl = `https://api.telegram.org/file/bot${BARE_SYNTHETIC_BOT_TOKEN}/documents/report.pdf`
    const rawDescription =
      `Transport failed for ${BARE_SYNTHETIC_BOT_TOKEN} via ${apiUrl} and ${fileUrl}; ` +
      "ordinary ratio 12:34"
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: false,
            error_code: 400,
            description: rawDescription,
          }),
          {
            status: 400,
            statusText: `Failed ${BARE_SYNTHETIC_BOT_TOKEN}`,
            headers: { "Content-Type": "application/json" },
          },
        ),
    )
    vi.stubGlobal("fetch", fetchMock)

    const thrown = await captureRejection(
      sendTelegramMessage(
        { secretText: BARE_SYNTHETIC_BOT_TOKEN } as never,
        { chat_id: "42", text: "hello" } as never,
      ),
    )

    expect(thrown).toBeInstanceOf(TelegramAPIException)
    const error = thrown as TelegramAPIException
    const origin = error.getOriginError()
    const leakSurfaces = [
      error.message,
      error.stack,
      json(error),
      serialize(error),
      json(error.cause),
      serialize(error.cause),
      json(origin),
      serialize(origin),
      json(loggerError.mock.calls),
      serialize(loggerError.mock.calls),
    ].join("\n")

    expect(leakSurfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
    expect(error.message).toBe(
      "Transport failed for bot[REDACTED] via https://api.telegram.org/bot[REDACTED]/sendMessage and https://api.telegram.org/file/bot[REDACTED]/documents/report.pdf; ordinary ratio 12:34",
    )
    expect(origin).toMatchObject({
      httpStatus: 400,
      errorBody: {
        error_code: 400,
        description: error.message,
      },
      request: {
        method: "POST",
        endpoint: "sendMessage",
      },
    })
    expect(loggerError).toHaveBeenCalledTimes(2)
    expect(loggerError.mock.calls[0]?.[0]).toMatchObject({
      status: 400,
      statusText: "Failed bot[REDACTED]",
      method: "POST",
      endpoint: "sendMessage",
    })
    expect(mapToChannelError(error)).toMatchObject({
      message: error.message,
      code: 400,
      httpStatusCode: 400,
      category: ChannelErrorCategory.PAYLOAD_INVALID,
    })
  })

  test("redacts bare tokens and fails closed for malformed request URLs", async () => {
    const fileUrl = `https://api.telegram.org/file/${BARE_SYNTHETIC_BOT_TOKEN}/documents/report.pdf`
    const rawError = Object.assign(
      new Error(
        `Transport failed for ${BARE_SYNTHETIC_BOT_TOKEN} while downloading ${fileUrl}`,
      ),
      {
        cause: new Error(`Cause contains ${BARE_SYNTHETIC_BOT_TOKEN}`),
        request: {
          method: "post",
          url: `not a url/${BARE_SYNTHETIC_BOT_TOKEN}/sendMessage`,
        },
      },
    )

    const thrown = await captureRejection(
      rescue("sendMessage", () => {
        throw rawError
      }),
    )

    expect(thrown).toBeInstanceOf(TelegramAPIException)
    const error = thrown as TelegramAPIException
    const origin = error.getOriginError()
    const leakSurfaces = [
      error.message,
      error.stack,
      json(error),
      serialize(error),
      json(error.cause),
      serialize(error.cause),
      json(origin),
      serialize(origin),
      json(loggerError.mock.calls),
      serialize(loggerError.mock.calls),
    ].join("\n")

    expect(leakSurfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
    expect(error.message).toBe(
      "Transport failed for bot[REDACTED] while downloading https://api.telegram.org/file/bot[REDACTED]/documents/report.pdf",
    )
    expect(origin).toMatchObject({
      httpStatus: 400,
      errorBody: {
        description:
          "Transport failed for bot[REDACTED] while downloading https://api.telegram.org/file/bot[REDACTED]/documents/report.pdf",
      },
      request: {
        method: "POST",
        endpoint: "unknown",
      },
    })
    expect(loggerError).toHaveBeenCalledTimes(1)
    expect(loggerError.mock.calls[0]?.[0]).toMatchObject({
      endpoint: "sendMessage",
      httpStatusCode: 400,
    })
  })

  test("uses a numeric fallback for token-shaped malformed status metadata", async () => {
    const rawError = {
      httpStatus: BARE_SYNTHETIC_BOT_TOKEN,
      errorBody: {
        error_code: 429,
        description: `Retry failed for ${BARE_SYNTHETIC_BOT_TOKEN}`,
      },
      request: {
        method: "post",
        endpoint: "sendMessage",
      },
      metadata: {
        statusSource: BARE_SYNTHETIC_BOT_TOKEN,
      },
    }

    const parsed = parseOriginError(rawError)
    const safeOrigin = sanitizeTelegramOriginError(rawError)
    const thrown = await captureRejection(
      rescue("sendMessage", () => {
        throw rawError
      }),
    )

    expect(thrown).toBeInstanceOf(TelegramAPIException)
    const error = thrown as TelegramAPIException
    const leakSurfaces = [
      json(parsed),
      serialize(parsed),
      json(safeOrigin),
      serialize(safeOrigin),
      error.message,
      error.stack,
      json(error),
      serialize(error),
      json(error.getOriginError()),
      serialize(error.getOriginError()),
      json(loggerError.mock.calls),
      serialize(loggerError.mock.calls),
    ].join("\n")

    expect(leakSurfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
    expect(parsed).toEqual({
      httpStatusCode: 400,
      code: 429,
      message: "Retry failed for bot[REDACTED]",
    })
    expect(safeOrigin).toMatchObject({
      httpStatus: 400,
      errorBody: {
        error_code: 429,
        description: "Retry failed for bot[REDACTED]",
      },
      request: {
        method: "POST",
        endpoint: "sendMessage",
      },
    })
    expect(error).toMatchObject({
      httpStatusCode: 400,
      code: 429,
      message: "Retry failed for bot[REDACTED]",
    })
    expect(loggerError).toHaveBeenCalledTimes(1)
    expect(loggerError.mock.calls[0]?.[0]).toMatchObject({
      endpoint: "sendMessage",
      httpStatusCode: 400,
      code: 429,
    })
  })

  test("accepts only finite integer HTTP statuses from origin metadata", () => {
    const invalidStatuses = [
      99,
      600,
      200.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]

    expect(
      invalidStatuses.map(
        (httpStatus) => parseOriginError({ httpStatus }).httpStatusCode,
      ),
    ).toEqual([400, 400, 400, 400, 400])
    expect(parseOriginError({ httpStatus: 100 }).httpStatusCode).toBe(100)
    expect(parseOriginError({ httpStatus: 599 }).httpStatusCode).toBe(599)
  })

  test("fails closed without invoking hostile origin accessors", async () => {
    let getterCalls = 0
    const rawError = Object.defineProperty({}, "httpStatus", {
      enumerable: true,
      get() {
        getterCalls += 1
        throw new Error(`Accessor exposed ${BARE_SYNTHETIC_BOT_TOKEN}`)
      },
    })

    const parsed = parseOriginError(rawError)
    const safeOrigin = sanitizeTelegramOriginError(rawError)
    const thrown = await captureRejection(
      rescue("sendMessage", () => {
        throw rawError
      }),
    )

    expect(getterCalls).toBe(0)
    expect(parsed).toEqual({
      httpStatusCode: 400,
      message: undefined,
    })
    expect(thrown).toBeInstanceOf(TelegramAPIException)
    const error = thrown as TelegramAPIException
    const surfaces = [
      json(parsed),
      serialize(parsed),
      json(safeOrigin),
      serialize(safeOrigin),
      error.message,
      error.stack,
      json(error),
      serialize(error),
      json(error.getOriginError()),
      serialize(error.getOriginError()),
      json(loggerError.mock.calls),
      serialize(loggerError.mock.calls),
    ].join("\n")

    expect(surfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
    expect(surfaces).not.toContain("Accessor exposed")
  })

  test("preserves safe origin data while ignoring nested accessors", async () => {
    let getterCalls = 0
    const errorBody = { error_code: 401 }
    Object.defineProperty(errorBody, "description", {
      enumerable: true,
      get() {
        getterCalls += 1
        throw new Error(`Description exposed ${BARE_SYNTHETIC_BOT_TOKEN}`)
      },
    })
    const request = { endpoint: "sendMessage" }
    for (const key of ["method", "url"] as const) {
      Object.defineProperty(request, key, {
        enumerable: true,
        get() {
          getterCalls += 1
          throw new Error(`Request exposed ${BARE_SYNTHETIC_BOT_TOKEN}`)
        },
      })
    }
    const rawError = {
      httpStatus: 401,
      errorBody,
      request,
    }

    const parsed = parseOriginError(rawError)
    const safeOrigin = sanitizeTelegramOriginError(rawError)
    const thrown = await captureRejection(
      rescue("sendMessage", () => {
        throw rawError
      }),
    )

    expect(getterCalls).toBe(0)
    expect(parsed).toEqual({
      httpStatusCode: 401,
      code: 401,
      message: undefined,
    })
    expect(safeOrigin).toMatchObject({
      httpStatus: 401,
      errorBody: { error_code: 401 },
      request: {
        endpoint: "sendMessage",
        method: "UNKNOWN",
      },
    })
    expect(thrown).toBeInstanceOf(TelegramAPIException)
    const surfaces = [
      json(safeOrigin),
      serialize(safeOrigin),
      json(thrown),
      serialize(thrown),
      json(loggerError.mock.calls),
      serialize(loggerError.mock.calls),
    ].join("\n")
    expect(surfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
  })

  test("fails closed for throwing and revoked origin proxies", async () => {
    const throwingProxy = new Proxy(
      {},
      {
        getPrototypeOf() {
          throw new Error(`Proxy exposed ${BARE_SYNTHETIC_BOT_TOKEN}`)
        },
      },
    )
    const revocable = Proxy.revocable({}, {})
    revocable.revoke()

    for (const rawError of [throwingProxy, revocable.proxy]) {
      const thrown = await captureRejection(
        rescue("sendMessage", () => {
          throw rawError
        }),
      )

      expect(thrown).toBeInstanceOf(TelegramAPIException)
      const error = thrown as TelegramAPIException
      const surfaces = [
        error.message,
        error.stack,
        json(error),
        serialize(error),
        json(error.getOriginError()),
        serialize(error.getOriginError()),
        json(loggerError.mock.calls),
        serialize(loggerError.mock.calls),
      ].join("\n")
      expect(surfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
      expect(surfaces).not.toContain("Proxy exposed")
    }
  })

  test("sanitizes unknown structured metadata before exception storage and logging", async () => {
    const fileUrl = `https://api.telegram.org/file/${BARE_SYNTHETIC_BOT_TOKEN}/photos/avatar.jpg`
    const malformedUrl = `not a url/${BARE_SYNTHETIC_BOT_TOKEN}/getFile`
    const webhookError = new TelegramWebhookException("File webhook failed", {
      token: BARE_SYNTHETIC_BOT_TOKEN,
      urls: [fileUrl, malformedUrl],
      nested: {
        detail: `Credential ${BARE_SYNTHETIC_BOT_TOKEN}`,
      },
    })

    const thrown = await captureRejection(
      rescue("getFile", () => {
        throw webhookError
      }),
    )
    const leakSurfaces = [
      json(webhookError),
      serialize(webhookError),
      json(webhookError.webhookData),
      serialize(webhookError.webhookData),
      json(thrown),
      serialize(thrown),
      json(loggerError.mock.calls),
      serialize(loggerError.mock.calls),
    ].join("\n")

    expect(leakSurfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
    expect(webhookError.webhookData).toEqual({
      token: "bot[REDACTED]",
      urls: [
        "https://api.telegram.org/file/bot[REDACTED]/photos/avatar.jpg",
        "not a url/bot[REDACTED]/getFile",
      ],
      nested: {
        detail: "Credential bot[REDACTED]",
      },
    })
    expect(loggerError).toHaveBeenCalledTimes(1)
  })

  test("bounds ten-thousand-level structured metadata without throwing or leaking", () => {
    const metadata: Record<string, unknown> = {}
    let cursor = metadata
    for (let depth = 0; depth < 10_000; depth += 1) {
      const next: Record<string, unknown> = {}
      cursor.next = next
      cursor = next
    }
    cursor.secret = BARE_SYNTHETIC_BOT_TOKEN

    let webhookError: TelegramWebhookException | undefined
    expect(() => {
      webhookError = new TelegramWebhookException("Deep metadata", metadata)
    }).not.toThrow()

    const surfaces = [
      json(webhookError?.webhookData),
      serialize(webhookError?.webhookData),
    ].join("\n")
    expect(surfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
  })

  test("stops expanding structured metadata at the object-node budget", () => {
    const metadata = Array.from(
      { length: 50_001 },
      (): Record<string, unknown> => ({}),
    )
    metadata[metadata.length - 1] = { secret: BARE_SYNTHETIC_BOT_TOKEN }

    const sanitized = sanitizeTelegramStructuredMetadata(metadata)
    const surfaces = [json(sanitized), serialize(sanitized)].join("\n")

    expect(surfaces).toContain("[Truncated]")
    expect(surfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
  })

  test("rejects an object that exceeds the structured-metadata property budget", () => {
    const metadata: Record<string, string> = {}
    for (let index = 0; index <= 100_000; index += 1) {
      metadata[`property_${index}`] =
        index === 100_000 ? BARE_SYNTHETIC_BOT_TOKEN : "original text"
    }

    const sanitized = sanitizeTelegramStructuredMetadata(metadata)
    const surfaces = [json(sanitized), serialize(sanitized)].join("\n")

    expect(surfaces).toContain("[Truncated]")
    expect(surfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
    expect(surfaces).not.toContain("original text")
  })

  test("never invokes structured-metadata accessors", () => {
    let getterCalls = 0
    const metadata = { safe: "retained" }
    Object.defineProperty(metadata, "credential", {
      enumerable: true,
      get() {
        getterCalls += 1
        return BARE_SYNTHETIC_BOT_TOKEN
      },
    })

    const sanitized = sanitizeTelegramStructuredMetadata(metadata)
    const surfaces = [json(sanitized), serialize(sanitized)].join("\n")

    expect(getterCalls).toBe(0)
    expect(sanitized).toMatchObject({ safe: "retained" })
    expect(surfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
  })

  test("fails closed for throwing structured-metadata proxies", () => {
    const metadata = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error(`Proxy trap exposed ${BARE_SYNTHETIC_BOT_TOKEN}`)
        },
      },
    )

    let sanitized: unknown
    expect(() => {
      sanitized = sanitizeTelegramStructuredMetadata(metadata)
    }).not.toThrow()
    const surfaces = [json(sanitized), serialize(sanitized)].join("\n")

    expect(surfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
    expect(surfaces).not.toContain("Proxy trap exposed")
  })

  test("replaces structured-metadata cycles with a safe marker", () => {
    const metadata: Record<string, unknown> = {
      secret: BARE_SYNTHETIC_BOT_TOKEN,
    }
    metadata.self = metadata

    const sanitized = sanitizeTelegramStructuredMetadata(metadata)
    const surfaces = [json(sanitized), serialize(sanitized)].join("\n")

    expect(sanitized).toMatchObject({ self: "[Circular]" })
    expect(surfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
    expect(json(sanitized)).not.toBe("[unserializable]")
  })

  test("fails closed for unsupported structured-metadata prototypes", () => {
    const metadata = Object.create({
      inherited: BARE_SYNTHETIC_BOT_TOKEN,
    }) as Record<string, unknown>
    metadata.detail = `Original ${BARE_SYNTHETIC_BOT_TOKEN}`

    const sanitized = sanitizeTelegramStructuredMetadata(metadata)
    const surfaces = [json(sanitized), serialize(sanitized)].join("\n")

    expect(surfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
    expect(surfaces).not.toContain("Original")
  })

  test("sanitizes nested Error metadata without retaining its credential", () => {
    const nestedError = new Error(
      `Nested failure for ${BARE_SYNTHETIC_BOT_TOKEN}`,
    )
    nestedError.stack =
      `Error: ${BARE_SYNTHETIC_BOT_TOKEN}\n` +
      `    at ${BARE_SYNTHETIC_BOT_TOKEN}:1:1`

    const sanitized = sanitizeTelegramStructuredMetadata({ nestedError })
    const surfaces = [json(sanitized), serialize(sanitized)].join("\n")

    expect(sanitized).toMatchObject({
      nestedError: {
        message: "Nested failure for bot[REDACTED]",
      },
    })
    expect(surfaces).not.toContain(BARE_SYNTHETIC_BOT_TOKEN)
  })
})
