import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { receiveMessage } from "../src/handlers/message/incoming-message"

const mocks = vi.hoisted(() => ({
  getTelegramFileUrl: vi.fn(),
}))

vi.mock("../src/apis/bot", () => ({
  getTelegramFileUrl: mocks.getTelegramFileUrl,
}))

const telegramIncomingPathPattern = /^telegram\/incoming\//

const ctx = {
  auth: {
    secretText: "telegram-token",
  },
} as never

describe("receiveMessage", () => {
  beforeEach(() => {
    mocks.getTelegramFileUrl.mockReset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test("stores locale from message sender language_code", async () => {
    const result = await receiveMessage({
      ctx,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-1",
        payload: {
          update_id: 1,
          message: {
            message_id: 10,
            from: {
              id: 100,
              is_bot: false,
              first_name: "Ada",
              last_name: "Lovelace",
              language_code: "vi",
            },
            chat: {
              id: 100,
              type: "private",
            },
            date: 1_765_440_000,
            text: "hello",
          },
        },
      },
    })

    expect(result.contact.locale).toBe("vi")
  })

  test("stores locale from callback query sender language_code", async () => {
    const result = await receiveMessage({
      ctx,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-1",
        payload: {
          update_id: 1,
          callback_query: {
            id: "callback-1",
            from: {
              id: 100,
              is_bot: false,
              first_name: "Ada",
              language_code: "vi",
            },
            data: "button-1",
          },
        },
      },
    })

    expect(result.contact.locale).toBe("vi")
  })

  test("leaves locale undefined when message sender is absent", async () => {
    const result = await receiveMessage({
      ctx,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-1",
        payload: {
          update_id: 1,
          message: {
            message_id: 10,
            chat: {
              id: 100,
              type: "private",
            },
            date: 1_765_440_000,
            text: "hello",
          },
        },
      },
    })

    expect(result.contact.locale).toBeUndefined()
  })

  test("keeps an ordinary text result deep-equal to the legacy shape", async () => {
    const result = await receiveMessage({
      ctx,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-1",
        payload: {
          update_id: 2,
          message: {
            message_id: 11,
            from: {
              id: 100,
              is_bot: false,
              first_name: "Ada",
              last_name: "Lovelace",
              language_code: "en",
            },
            chat: {
              id: 100,
              type: "private",
            },
            date: 1_765_440_000,
            text: "hello",
            ignored_future_field: "not persisted",
          },
        },
      },
    })

    expect(result).toEqual({
      message: {
        sourceId: "11",
        messageType: "incoming",
        text: "hello",
        contentType: "text",
        attachments: [],
      },
      contact: {
        sourceId: "100",
        firstName: "Ada",
        lastName: "Lovelace",
        locale: "en",
      },
      postbackAction: null,
      quickReplyAction: null,
      ref: null,
    })
  })

  test("keeps start-reference extraction unchanged", async () => {
    const result = await receiveMessage({
      ctx,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-1",
        payload: {
          update_id: 3,
          message: {
            message_id: 12,
            from: {
              id: 100,
              is_bot: false,
              first_name: "Ada",
            },
            chat: {
              id: 100,
              type: "private",
            },
            date: 1_765_440_000,
            text: "/start campaign-42",
          },
        },
      },
    })

    expect(result.message.text).toBe("/start campaign-42")
    expect(result.ref).toBe("campaign-42")
  })

  test("keeps photo download and upload behavior unchanged", async () => {
    const putObject = vi.fn().mockResolvedValue(undefined)
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: { putObject },
    } as never
    mocks.getTelegramFileUrl.mockResolvedValue(
      "https://cdn.example.com/telegram/photo.jpg",
    )
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(Uint8Array.from([1, 2, 3]), {
        status: 200,
        headers: { "Content-Type": "image/jpeg" },
      }),
    )
    vi.stubGlobal("fetch", fetchMock)

    const result = await receiveMessage({
      ctx: attachmentCtx,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-1",
        payload: {
          update_id: 4,
          message: {
            message_id: 13,
            from: {
              id: 100,
              is_bot: false,
              first_name: "Ada",
            },
            chat: {
              id: 100,
              type: "private",
            },
            date: 1_765_440_000,
            caption: "photo caption",
            photo: [
              {
                file_id: "small-photo",
                file_unique_id: "small-unique",
                width: 90,
                height: 90,
                file_size: 100,
              },
              {
                file_id: "large-photo",
                file_unique_id: "large-unique",
                width: 640,
                height: 640,
                file_size: 300,
              },
            ],
          },
        },
      },
    })

    expect(mocks.getTelegramFileUrl).toHaveBeenCalledWith(
      { secretText: "telegram-token" },
      "large-photo",
    )
    expect(fetchMock).toHaveBeenCalledWith(
      "https://cdn.example.com/telegram/photo.jpg",
    )
    expect(putObject).toHaveBeenCalledWith(
      expect.stringMatching(telegramIncomingPathPattern),
      Buffer.from([1, 2, 3]),
      {
        ACL: "public-read",
        ContentType: "image/jpeg",
      },
    )
    expect(result.message).toEqual({
      sourceId: "13",
      messageType: "incoming",
      text: "photo caption",
      contentType: "text",
      attachments: [
        {
          sourceId: expect.any(String),
          originPath: expect.stringMatching(telegramIncomingPathPattern),
          fileType: "image",
          mimeType: "image/jpeg",
          size: 3,
        },
      ],
    })
  })
})
