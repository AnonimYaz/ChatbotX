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

const SYNTHETIC_BOT_TOKEN = "123456789:TEST_ONLY_FAKE_SECRET"
const BARE_SYNTHETIC_BOT_TOKEN = "bot123:secret"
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
})
