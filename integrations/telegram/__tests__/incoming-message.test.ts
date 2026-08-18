import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  receiveMessage,
  TELEGRAM_INCOMING_FILE_DEADLINE_MS,
} from "../src/handlers/message/incoming-message"

const mocks = vi.hoisted(() => ({
  getTelegramFileUrl: vi.fn(),
  loggerError: vi.fn(),
}))

vi.mock("../src/apis/bot", () => ({
  getTelegramFileUrl: mocks.getTelegramFileUrl,
}))

vi.mock("../src/lib/logger", () => ({
  logger: { error: mocks.loggerError },
}))

const telegramIncomingPathPattern = /^telegram\/incoming\//

const ctx = {
  auth: {
    secretText: "telegram-token",
  },
} as never

type TestPutObject = (
  path: string,
  body: Buffer,
  options: unknown,
  signal: AbortSignal,
) => unknown

let generatedUploadId = 0
const createDeadlineUploader = (putObject: TestPutObject) => ({
  putObject,
  putObjectWithDeadline: async (
    pathPrefix: string,
    body: Buffer,
    options: unknown,
    deadline: { signal: AbortSignal },
  ) => {
    generatedUploadId += 1
    const path = `${pathPrefix}/generated-upload-${generatedUploadId}`
    await putObject(path, body, options, deadline.signal)
    return { path }
  },
  supportsUploadDeadline: true as const,
})

const createAttachmentPayload = (message: Record<string, unknown>) => ({
  update_id: 100,
  message: {
    message_id: 100,
    chat: { id: 100, type: "private" },
    date: 1_765_440_000,
    ...message,
  },
})

const receiveAttachmentMessage = (
  attachmentCtx: typeof ctx,
  message: Record<string, unknown>,
) =>
  receiveMessage({
    ctx: attachmentCtx,
    data: {
      integrationType: "telegram",
      integrationIdentifier: "bot-1",
      payload: createAttachmentPayload(message),
    },
  })

describe("receiveMessage", () => {
  beforeEach(() => {
    generatedUploadId = 0
    mocks.getTelegramFileUrl.mockReset()
    mocks.loggerError.mockReset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllTimers()
    vi.useRealTimers()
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

    expect(result.message?.text).toBe("/start campaign-42")
    expect(result.ref).toBe("campaign-42")
  })

  test("keeps photo download and upload behavior unchanged", async () => {
    const putObject = vi.fn().mockResolvedValue(undefined)
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: createDeadlineUploader(putObject),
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
      expect.any(AbortSignal),
    )
    expect(fetchMock).toHaveBeenCalledWith(
      "https://cdn.example.com/telegram/photo.jpg",
      { signal: expect.any(AbortSignal) },
    )
    expect(putObject).toHaveBeenCalledWith(
      expect.stringMatching(telegramIncomingPathPattern),
      Buffer.from([1, 2, 3]),
      {
        ACL: "public-read",
        ContentType: "image/jpeg",
      },
      expect.any(AbortSignal),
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

  test("uses the uploader-owned unique destination and absolute deadline", async () => {
    const putObject = vi.fn(() => {
      throw new Error("ordinary putObject must not be used")
    })
    const putObjectWithDeadline = vi.fn().mockResolvedValue({
      path: "public/ws/workspace-1/telegram/uploader-generated-id",
    })
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "public/ws/workspace-1/telegram",
      uploader: {
        putObject,
        putObjectWithDeadline,
        supportsUploadDeadline: true,
      },
    } as never
    mocks.getTelegramFileUrl.mockResolvedValue(
      "https://telegram-files.example/deadline-upload",
    )
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Response(Uint8Array.of(1, 2, 3))),
    )

    const beforeUpload = Date.now()
    const result = await receiveAttachmentMessage(attachmentCtx, {
      document: {
        file_id: "deadline-upload",
        file_unique_id: "deadline-upload-unique",
        mime_type: "application/pdf",
      },
    })

    expect(putObject).not.toHaveBeenCalled()
    expect(putObjectWithDeadline).toHaveBeenCalledWith(
      "public/ws/workspace-1/telegram",
      Buffer.from([1, 2, 3]),
      { ACL: "public-read", ContentType: "application/pdf" },
      {
        deadlineAt: expect.any(Number),
        signal: expect.any(AbortSignal),
      },
    )
    const deadline = putObjectWithDeadline.mock.calls[0]?.[3].deadlineAt
    expect(deadline).toBeGreaterThanOrEqual(
      beforeUpload + TELEGRAM_INCOMING_FILE_DEADLINE_MS,
    )
    expect(result.message?.attachments).toEqual([
      expect.objectContaining({
        originPath: "public/ws/workspace-1/telegram/uploader-generated-id",
      }),
    ])
  })

  test("uploads safe rich media IDs in deterministic order without duplicates or arbitrary URL fetches", async () => {
    const putObject = vi.fn().mockResolvedValue(undefined)
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: createDeadlineUploader(putObject),
    } as never
    mocks.getTelegramFileUrl.mockImplementation(
      (_auth, fileId: string) => `https://telegram-files.example/${fileId}`,
    )
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(Uint8Array.from([1, 2, 3]), {
          status: 200,
        }),
    )
    vi.stubGlobal("fetch", fetchMock)

    const result = await receiveMessage({
      ctx: attachmentCtx,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-1",
        payload: {
          update_id: 5,
          message: {
            message_id: 14,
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
            rich_message: {
              media: [
                {
                  id: "rich-photo",
                  media: { type: "photo", media: "rich-photo-file-id" },
                },
                {
                  id: "provider-audio",
                  media: {
                    type: "audio",
                    media: "https://provider.example/audio?token=secret",
                  },
                },
                {
                  id: "rich-video",
                  media: { type: "video", media: "block-video-file-id" },
                },
              ],
              blocks: [
                {
                  type: "photo",
                  photo: [
                    {
                      file_id: "block-photo-small-id",
                      file_unique_id: "block-photo-small-unique",
                      width: 90,
                      height: 90,
                      file_size: 100,
                    },
                    {
                      file_id: "block-photo-large-id",
                      file_unique_id: "block-photo-large-unique",
                      width: 640,
                      height: 480,
                      file_size: 300,
                    },
                  ],
                },
                {
                  type: "details",
                  summary: "Media details",
                  blocks: [
                    {
                      type: "video",
                      video: {
                        file_id: "block-video-file-id",
                        file_unique_id: "block-video-unique",
                      },
                    },
                    {
                      type: "animation",
                      animation: {
                        file_id: "block-animation-file-id",
                        file_unique_id: "block-animation-unique",
                      },
                    },
                    {
                      type: "audio",
                      audio: {
                        file_id: "block-audio-file-id",
                        file_unique_id: "block-audio-unique",
                        mime_type: "audio/ogg",
                      },
                    },
                    {
                      type: "voice_note",
                      voice_note: {
                        file_id: "block-voice-file-id",
                        file_unique_id: "block-voice-unique",
                      },
                    },
                  ],
                },
              ],
            },
          },
        },
      },
    })

    const expectedFileIds = [
      "rich-photo-file-id",
      "block-video-file-id",
      "block-photo-large-id",
      "block-animation-file-id",
      "block-audio-file-id",
      "block-voice-file-id",
    ]
    expect(
      mocks.getTelegramFileUrl.mock.calls.map(([, fileId]) => fileId),
    ).toEqual(expectedFileIds)
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(
      expectedFileIds.map(
        (fileId) => `https://telegram-files.example/${fileId}`,
      ),
    )
    expect(fetchMock).not.toHaveBeenCalledWith(
      "https://provider.example/audio?token=secret",
    )
    expect(
      putObject.mock.calls.map(([, , options]) => options.ContentType),
    ).toEqual([
      "image/jpeg",
      "video/mp4",
      "image/jpeg",
      "video/mp4",
      "audio/ogg",
      "audio/ogg",
    ])
    expect(
      result.message?.attachments?.map(({ mimeType }) => mimeType),
    ).toEqual([
      "image/jpeg",
      "video/mp4",
      "image/jpeg",
      "video/mp4",
      "audio/ogg",
      "audio/ogg",
    ])
    expect(result.message?.attachments).toEqual(
      expect.arrayContaining([
        expect.not.objectContaining({
          url: "https://provider.example/audio?token=secret",
        }),
      ]),
    )
  })

  test("limits deterministic unique attachment sources before starting network work", async () => {
    const completedUploads: string[] = []
    const putObject = vi.fn((originPath: string) => {
      completedUploads.push(originPath)
    })
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: createDeadlineUploader(putObject),
    } as never
    mocks.getTelegramFileUrl.mockImplementation((_auth, fileId: string) => {
      expect(completedUploads).toHaveLength(
        mocks.getTelegramFileUrl.mock.calls.length - 1,
      )
      return `https://telegram-files.example/${fileId}`
    })
    const fetchMock = vi.fn(() => new Response(Uint8Array.of(1)))
    vi.stubGlobal("fetch", fetchMock)

    const richMedia = Array.from({ length: 7 }, (_, index) => ({
      id: `rich-${index}`,
      media: { type: "photo", media: `rich-file-${index}` },
    }))
    const result = await receiveAttachmentMessage(attachmentCtx, {
      photo: [
        {
          file_id: "top-photo",
          file_unique_id: "top-photo-unique",
          width: 100,
          height: 100,
        },
      ],
      document: {
        file_id: "top-document",
        file_unique_id: "top-document-unique",
      },
      audio: { file_id: "top-audio", file_unique_id: "top-audio-unique" },
      video: { file_id: "top-video", file_unique_id: "top-video-unique" },
      voice: { file_id: "top-voice", file_unique_id: "top-voice-unique" },
      rich_message: { blocks: [{ type: "divider" }], media: richMedia },
    })

    const expectedFileIds = [
      "top-photo",
      "top-document",
      "top-audio",
      "top-video",
      "top-voice",
      "rich-file-0",
      "rich-file-1",
      "rich-file-2",
      "rich-file-3",
      "rich-file-4",
    ]
    expect(
      mocks.getTelegramFileUrl.mock.calls.map(([, fileId]) => fileId),
    ).toEqual(expectedFileIds)
    expect(fetchMock).toHaveBeenCalledTimes(10)
    expect(putObject).toHaveBeenCalledTimes(10)
    expect(result.message?.attachments).toHaveLength(10)
  })

  test("rejects oversized Content-Length before reading or uploading", async () => {
    const cancel = vi.fn()
    const putObject = vi.fn()
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: createDeadlineUploader(putObject),
    } as never
    mocks.getTelegramFileUrl.mockResolvedValue(
      "https://telegram-files.example/big",
    )
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        let emitted = 0
        return new Response(
          new ReadableStream({
            pull(controller) {
              emitted += 1
              controller.enqueue(Uint8Array.of(emitted))
              if (emitted === 2) {
                controller.close()
              }
            },
            cancel,
          }),
          { headers: { "Content-Length": String(20 * 1024 * 1024 + 1) } },
        )
      }),
    )

    const result = await receiveAttachmentMessage(attachmentCtx, {
      document: { file_id: "big", file_unique_id: "big-unique" },
    })

    expect(cancel).toHaveBeenCalledTimes(1)
    expect(putObject).not.toHaveBeenCalled()
    expect(result.message?.attachments).toEqual([])
  })

  test("cancels an oversized chunked body without uploading partial bytes", async () => {
    const cancel = vi.fn()
    const putObject = vi.fn()
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: createDeadlineUploader(putObject),
    } as never
    mocks.getTelegramFileUrl.mockResolvedValue(
      "https://telegram-files.example/chunked",
    )
    const chunk = new Uint8Array(11 * 1024 * 1024)
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        let emitted = 0
        return new Response(
          new ReadableStream({
            pull(controller) {
              emitted += 1
              controller.enqueue(chunk)
              if (emitted === 3) {
                controller.close()
              }
            },
            cancel,
          }),
        )
      }),
    )

    const result = await receiveAttachmentMessage(attachmentCtx, {
      document: { file_id: "chunked", file_unique_id: "chunked-unique" },
    })

    expect(cancel).toHaveBeenCalledTimes(1)
    expect(putObject).not.toHaveBeenCalled()
    expect(result.message?.attachments).toEqual([])
  })

  test("counts a timed-out body's consumed chunk and stops at the aggregate limit", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    const putObject = vi.fn()
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: createDeadlineUploader(putObject),
    } as never
    mocks.getTelegramFileUrl.mockImplementation(
      (_auth, fileId: string) => `https://telegram-files.example/${fileId}`,
    )
    const cancel = vi.fn()
    const twentyMiB = new Uint8Array(20 * 1024 * 1024)
    const fetchMock = vi.fn((url: string) => {
      if (url.endsWith("third")) {
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new Uint8Array(10 * 1024 * 1024))
            },
            cancel,
          }),
        )
      }
      return new Response(twentyMiB)
    })
    vi.stubGlobal("fetch", fetchMock)

    const resultPromise = receiveAttachmentMessage(attachmentCtx, {
      rich_message: {
        blocks: [{ type: "divider" }],
        media: ["first", "second", "third", "fourth"].map((fileId) => ({
          id: fileId,
          media: { type: "photo", media: fileId },
        })),
      },
    })

    await vi.advanceTimersByTimeAsync(TELEGRAM_INCOMING_FILE_DEADLINE_MS)
    const result = await resultPromise

    expect(cancel).toHaveBeenCalledTimes(1)
    expect(
      mocks.getTelegramFileUrl.mock.calls.map(([, fileId]) => fileId),
    ).toEqual(["first", "second", "third"])
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(putObject).toHaveBeenCalledTimes(2)
    expect(result.message?.attachments).toHaveLength(2)
  })

  test("returns at the deadline when cancelling a stalled reader never settles", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    const putObject = vi.fn()
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: createDeadlineUploader(putObject),
    } as never
    mocks.getTelegramFileUrl.mockResolvedValue(
      "https://telegram-files.example/stalled-reader",
    )
    const cancel = vi.fn(() => new Promise<void>(() => undefined))
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(Uint8Array.of(1, 2, 3))
              },
              cancel,
            }),
          ),
      ),
    )

    const resultPromise = receiveAttachmentMessage(attachmentCtx, {
      document: {
        file_id: "stalled-reader",
        file_unique_id: "stalled-reader-unique",
      },
    })

    let result: Awaited<typeof resultPromise> | undefined
    let settled = false
    resultPromise.then((value) => {
      result = value
      settled = true
    })

    await vi.advanceTimersByTimeAsync(TELEGRAM_INCOMING_FILE_DEADLINE_MS)
    await vi.advanceTimersByTimeAsync(0)

    expect(cancel).toHaveBeenCalledTimes(1)
    expect(settled).toBe(true)
    expect(result?.message?.attachments).toEqual([])
    expect(putObject).not.toHaveBeenCalled()
  })

  test("bounds stalled Telegram file lookup within the per-file deadline", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout")
    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout")
    const putObject = vi.fn()
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: createDeadlineUploader(putObject),
    } as never
    let lookupSignal: AbortSignal | undefined
    mocks.getTelegramFileUrl.mockImplementation(
      (_auth, _fileId, signal: AbortSignal) => {
        lookupSignal = signal
        return new Promise<string>((_resolve, reject) => {
          signal.addEventListener("abort", () => {
            reject(new Error("synthetic aborted lookup"))
          })
        })
      },
    )
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)

    const resultPromise = receiveAttachmentMessage(attachmentCtx, {
      document: {
        file_id: "stalled-lookup",
        file_unique_id: "stalled-lookup-unique",
      },
    })

    await vi.advanceTimersByTimeAsync(TELEGRAM_INCOMING_FILE_DEADLINE_MS)
    const result = await resultPromise

    expect(lookupSignal?.aborted).toBe(true)
    expect(setTimeoutSpy).toHaveBeenCalledTimes(1)
    expect(clearTimeoutSpy).toHaveBeenCalledTimes(1)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(putObject).not.toHaveBeenCalled()
    expect(result.message?.attachments).toEqual([])

    await vi.advanceTimersByTimeAsync(TELEGRAM_INCOMING_FILE_DEADLINE_MS)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(putObject).not.toHaveBeenCalled()
  })

  test("bounds stalled upload within the same per-file deadline", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout")
    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout")
    mocks.getTelegramFileUrl.mockResolvedValue(
      "https://telegram-files.example/stalled-upload",
    )
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Response(Uint8Array.of(1, 2, 3))),
    )
    let uploadSignal: AbortSignal | undefined
    let completedUploads = 0
    const putObject = vi.fn((_path, _body, _options, signal: AbortSignal) => {
      uploadSignal = signal
      return new Promise<void>((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          reject(new Error("synthetic aborted upload"))
        })
      }).then(() => {
        completedUploads += 1
      })
    })
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: createDeadlineUploader(putObject),
    } as never

    const resultPromise = receiveAttachmentMessage(attachmentCtx, {
      document: {
        file_id: "stalled-upload",
        file_unique_id: "stalled-upload-unique",
      },
    })
    await vi.advanceTimersByTimeAsync(TELEGRAM_INCOMING_FILE_DEADLINE_MS)
    const result = await resultPromise

    expect(uploadSignal?.aborted).toBe(true)
    expect(setTimeoutSpy).toHaveBeenCalledTimes(1)
    expect(clearTimeoutSpy).toHaveBeenCalledTimes(1)
    expect(result.message?.attachments).toEqual([])
    expect(completedUploads).toBe(0)

    await vi.advanceTimersByTimeAsync(TELEGRAM_INCOMING_FILE_DEADLINE_MS)
    expect(completedUploads).toBe(0)
  })

  test("aborts stalled response headers and continues to the next source", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    const putObject = vi.fn()
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: createDeadlineUploader(putObject),
    } as never
    mocks.getTelegramFileUrl.mockImplementation(
      (_auth, fileId: string) => `https://telegram-files.example/${fileId}`,
    )
    let stalledSignal: AbortSignal | undefined
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.endsWith("stalled")) {
        stalledSignal = init?.signal ?? undefined
        return new Promise<Response>((_resolve, reject) => {
          stalledSignal?.addEventListener("abort", () => {
            reject(new Error("synthetic aborted request"))
          })
        })
      }
      return new Response(Uint8Array.of(1, 2, 3))
    })
    vi.stubGlobal("fetch", fetchMock)

    const fileIds = ["stalled", "later-valid"]
    const resultPromise = receiveAttachmentMessage(attachmentCtx, {
      rich_message: {
        blocks: [{ type: "divider" }],
        media: fileIds.map((fileId) => ({
          id: fileId,
          media: { type: "photo", media: fileId },
        })),
      },
    })

    await vi.advanceTimersByTimeAsync(TELEGRAM_INCOMING_FILE_DEADLINE_MS)
    const result = await resultPromise

    expect(stalledSignal?.aborted).toBe(true)
    expect(
      mocks.getTelegramFileUrl.mock.calls.map(([, fileId]) => fileId),
    ).toEqual(fileIds)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0]?.[1]).toEqual({
      signal: expect.any(AbortSignal),
    })
    expect(putObject).toHaveBeenCalledTimes(1)
    expect(result.message?.attachments?.map(({ size }) => size)).toEqual([3])
  })

  test("counts completed downloads when uploads fail and stops at the aggregate limit", async () => {
    let uploadAttempts = 0
    const putObject = () => {
      uploadAttempts += 1
      throw new Error("storage unavailable")
    }
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: createDeadlineUploader(putObject),
    } as never
    mocks.getTelegramFileUrl.mockImplementation(
      (_auth, fileId: string) => `https://telegram-files.example/${fileId}`,
    )
    const tenMiB = new Uint8Array(10 * 1024 * 1024)
    const fetchMock = vi.fn(
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(tenMiB)
              controller.close()
            },
          }),
          { headers: { "Content-Length": String(tenMiB.byteLength) } },
        ),
    )
    vi.stubGlobal("fetch", fetchMock)

    const fileIds = Array.from({ length: 10 }, (_, index) => `file-${index}`)
    const result = await receiveAttachmentMessage(attachmentCtx, {
      rich_message: {
        blocks: [{ type: "divider" }],
        media: fileIds.map((fileId) => ({
          id: fileId,
          media: { type: "photo", media: fileId },
        })),
      },
    })

    expect(
      mocks.getTelegramFileUrl.mock.calls.map(([, fileId]) => fileId),
    ).toEqual(fileIds.slice(0, 5))
    expect(fetchMock).toHaveBeenCalledTimes(5)
    expect(uploadAttempts).toBe(5)
    expect(result.message?.attachments).toEqual([])
  })

  test("cancels a non-2xx response body once and continues to the next source", async () => {
    const cancel = vi.fn()
    const putObject = vi.fn()
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: createDeadlineUploader(putObject),
    } as never
    mocks.getTelegramFileUrl.mockImplementation(
      (_auth, fileId: string) => `https://telegram-files.example/${fileId}`,
    )
    const fetchMock = vi.fn((url: string) => {
      if (url.endsWith("unavailable")) {
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(Uint8Array.of(9))
            },
            cancel,
          }),
          { status: 503 },
        )
      }
      return new Response(Uint8Array.from([1, 2, 3]))
    })
    vi.stubGlobal("fetch", fetchMock)

    const result = await receiveAttachmentMessage(attachmentCtx, {
      rich_message: {
        blocks: [{ type: "divider" }],
        media: ["unavailable", "available"].map((fileId) => ({
          id: fileId,
          media: { type: "photo", media: fileId },
        })),
      },
    })

    expect(cancel).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(putObject).toHaveBeenCalledTimes(1)
    expect(result.message?.attachments).toEqual([
      expect.objectContaining({ mimeType: "image/jpeg", size: 3 }),
    ])
  })

  test("swallows non-2xx body cancellation failure and continues without leaking an upload", async () => {
    const cancellationError = new Error("cancel failed")
    const cancel = vi.fn().mockRejectedValue(cancellationError)
    const putObject = vi.fn()
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: createDeadlineUploader(putObject),
    } as never
    mocks.getTelegramFileUrl.mockImplementation(
      (_auth, fileId: string) => `https://telegram-files.example/${fileId}`,
    )
    const fetchMock = vi.fn((url: string) => {
      if (url.endsWith("denied")) {
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(Uint8Array.of(9))
            },
            cancel,
          }),
          { status: 403 },
        )
      }
      return new Response(Uint8Array.from([4, 5]))
    })
    vi.stubGlobal("fetch", fetchMock)

    const result = await receiveAttachmentMessage(attachmentCtx, {
      rich_message: {
        blocks: [{ type: "divider" }],
        media: ["denied", "available"].map((fileId) => ({
          id: fileId,
          media: { type: "photo", media: fileId },
        })),
      },
    })

    expect(cancel).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(putObject).toHaveBeenCalledTimes(1)
    expect(putObject).toHaveBeenCalledWith(
      expect.stringMatching(telegramIncomingPathPattern),
      Buffer.from([4, 5]),
      { ACL: "public-read", ContentType: "image/jpeg" },
      expect.any(AbortSignal),
    )
    expect(result.message?.attachments).toEqual([
      expect.objectContaining({ mimeType: "image/jpeg", size: 2 }),
    ])
  })

  test("streams and uploads complete small attachment bodies", async () => {
    const putObject = vi.fn()
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: createDeadlineUploader(putObject),
    } as never
    mocks.getTelegramFileUrl.mockResolvedValue(
      "https://telegram-files.example/small",
    )
    const arrayBuffer = vi.spyOn(Response.prototype, "arrayBuffer")
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(Uint8Array.from([1, 2]))
                controller.enqueue(Uint8Array.from([3, 4]))
                controller.close()
              },
            }),
            { headers: { "Content-Length": "4" } },
          ),
      ),
    )

    const result = await receiveAttachmentMessage(attachmentCtx, {
      document: {
        file_id: "small",
        file_unique_id: "small-unique",
        mime_type: "application/pdf",
      },
    })

    expect(arrayBuffer).not.toHaveBeenCalled()
    expect(putObject).toHaveBeenCalledWith(
      expect.stringMatching(telegramIncomingPathPattern),
      Buffer.from([1, 2, 3, 4]),
      { ACL: "public-read", ContentType: "application/pdf" },
      expect.any(AbortSignal),
    )
    expect(result.message?.attachments).toEqual([
      expect.objectContaining({ mimeType: "application/pdf", size: 4 }),
    ])
  })

  test("fails closed before attachment work when the uploader cannot guarantee cancellation", async () => {
    const putObject = vi.fn(() => new Promise<void>(() => undefined))
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    const attachmentCtx = {
      auth: { secretText: "telegram-token" },
      storagePrefix: "telegram/incoming",
      uploader: { putObject },
    } as never

    const result = await receiveAttachmentMessage(attachmentCtx, {
      caption: "attachment caption",
      document: {
        file_id: "legacy-uploader-document",
        file_unique_id: "legacy-uploader-document-unique",
      },
    })

    expect(mocks.getTelegramFileUrl).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(putObject).not.toHaveBeenCalled()
    expect(result.message).toEqual({
      sourceId: "100",
      messageType: "incoming",
      text: "attachment caption",
      contentType: "text",
      attachments: [],
    })
  })

  test("fails closed before attachment network work when no uploader exists", async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)

    const result = await receiveMessage({
      ctx,
      data: {
        integrationType: "telegram",
        integrationIdentifier: "bot-1",
        payload: {
          update_id: 6,
          message: {
            message_id: 15,
            chat: { id: 100, type: "private" },
            date: 1_765_440_000,
            caption: "attachment caption",
            document: {
              file_id: "document-file-id",
              file_unique_id: "document-unique-id",
              mime_type: "application/pdf",
            },
          },
        },
      },
    })

    expect(mocks.getTelegramFileUrl).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.message).toEqual(
      expect.objectContaining({
        sourceId: "15",
        text: "attachment caption",
        attachments: [],
      }),
    )
  })

  test("does not log token-bearing Telegram file URLs on download failure", async () => {
    const tokenBearingUrl =
      "https://api.telegram.org/file/bot123456:secret/document.pdf"
    mocks.getTelegramFileUrl.mockResolvedValue(tokenBearingUrl)
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockRejectedValue(new Error(`Request failed for ${tokenBearingUrl}`)),
    )

    const result = await receiveAttachmentMessage(
      {
        auth: { secretText: "telegram-token" },
        storagePrefix: "telegram/incoming",
        uploader: createDeadlineUploader(vi.fn()),
      } as never,
      {
        document: {
          file_id: "document-file-id",
          file_unique_id: "document-unique-id",
        },
      },
    )

    expect(result.message?.attachments).toEqual([])
    expect(mocks.loggerError).toHaveBeenCalled()
    const loggedValues = mocks.loggerError.mock.calls
      .flat()
      .map((value) => String(value))
      .join(" ")
    expect(loggedValues).not.toContain(tokenBearingUrl)
  })
})
