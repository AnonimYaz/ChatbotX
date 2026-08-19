import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => {
  const get = vi.fn()
  const post = vi.fn()
  return {
    createTelegramClient: vi.fn(() => ({ get, post })),
    get,
    post,
  }
})

vi.mock("../src/lib/http-client", () => ({
  createTelegramClient: mocks.createTelegramClient,
}))

vi.mock("../src/lib/logger", () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
  },
}))

import {
  getCustomEmojiStickers,
  getStickerSet,
  getTelegramFileUrl,
  sendTelegramAnimation,
  sendTelegramAudio,
  sendTelegramDocument,
  sendTelegramMessage,
  sendTelegramPhoto,
  sendTelegramRichMessage,
  sendTelegramRichMessageDraft,
  sendTelegramVideo,
} from "../src/apis/bot"
import { TelegramAPIException } from "../src/exception"
import type {
  TelegramAuthValue,
  TelegramSendAnimationRequest,
  TelegramSendAudioRequest,
  TelegramSendDocumentRequest,
  TelegramSendMessageRequest,
  TelegramSendPhotoRequest,
  TelegramSendRichMessageDraftRequest,
  TelegramSendRichMessageRequest,
  TelegramSendVideoRequest,
  TelegramSticker,
  TelegramStickerSet,
} from "../src/schema"

const SYNTHETIC_BOT_TOKEN = "123456789:TEST_ONLY_BOT_TOKEN"
const auth = {
  secretText: SYNTHETIC_BOT_TOKEN,
} as TelegramAuthValue

beforeEach(() => {
  mocks.createTelegramClient.mockClear()
  mocks.get.mockReset()
  mocks.post.mockReset()
})

describe("Telegram Bot API transport", () => {
  test("passes the caller abort signal to getFile", async () => {
    const controller = new AbortController()
    mocks.get.mockResolvedValueOnce({
      ok: true,
      result: { file_path: "documents/example.pdf" },
    })

    const result = await getTelegramFileUrl(
      auth,
      "telegram-file-id",
      controller.signal,
    )

    expect(result).toContain("documents/example.pdf")
    expect(mocks.get).toHaveBeenCalledWith("getFile", {
      searchParams: { file_id: "telegram-file-id" },
      signal: controller.signal,
    })
  })

  test("preserves the legacy sendMessage payload when modern options are absent", async () => {
    const payload: TelegramSendMessageRequest = {
      chat_id: "legacy-chat",
      text: "Hello",
    }
    mocks.post.mockResolvedValueOnce({ ok: true, result: { message_id: 100 } })

    const messageId = await sendTelegramMessage(auth, payload)

    expect(messageId).toBe(100)
    expect(mocks.post).toHaveBeenCalledWith("sendMessage", { json: payload })
    expect(mocks.post.mock.calls[0]?.[1]?.json).toBe(payload)
    expect(payload).toEqual({ chat_id: "legacy-chat", text: "Hello" })
  })

  test("posts modern text entities, previews, delivery options, and reply keyboard appearance unchanged", async () => {
    const payload: TelegramSendMessageRequest = {
      chat_id: 42,
      text: "Ada 👍 tomorrow code link",
      entities: [
        {
          type: "text_mention",
          offset: 0,
          length: 3,
          user: {
            id: 7,
            is_bot: false,
            first_name: "Ada",
          },
        },
        {
          type: "custom_emoji",
          offset: 4,
          length: 2,
          custom_emoji_id: "5368324170671202286",
        },
        {
          type: "date_time",
          offset: 7,
          length: 8,
          unix_time: 1_700_000_000,
          date_time_format: "wDT",
        },
        {
          type: "pre",
          offset: 16,
          length: 4,
          language: "typescript",
        },
        {
          type: "text_link",
          offset: 21,
          length: 4,
          url: "https://example.com",
        },
      ],
      link_preview_options: {
        is_disabled: false,
        url: "https://example.com",
        prefer_large_media: true,
        show_above_text: true,
      },
      disable_notification: true,
      protect_content: true,
      message_effect_id: "effect-1",
      reply_markup: {
        keyboard: [
          [
            {
              text: "Continue",
              icon_custom_emoji_id: "5368324170671202286",
              style: "success",
            },
          ],
        ],
        resize_keyboard: true,
        one_time_keyboard: true,
      },
    }
    mocks.post.mockResolvedValueOnce({ ok: true, result: { message_id: 101 } })

    const messageId = await sendTelegramMessage(auth, payload)

    expect(messageId).toBe(101)
    expect(mocks.createTelegramClient).toHaveBeenCalledWith(auth.secretText)
    expect(mocks.post).toHaveBeenCalledWith("sendMessage", { json: payload })
    expect(mocks.post.mock.calls[0]?.[1]?.json).toBe(payload)
  })

  test("posts rich messages with exact snake_case wrapper and inline button appearance", async () => {
    const payload: TelegramSendRichMessageRequest = {
      chat_id: "@rich-channel",
      rich_message: {
        blocks: [{ type: "paragraph", text: "Hello rich world" }],
        media: [
          {
            id: "hero",
            media: {
              type: "photo",
              media: "https://example.com/hero.png",
            },
          },
        ],
        is_rtl: true,
        skip_entity_detection: true,
      },
      disable_notification: true,
      protect_content: true,
      message_effect_id: "effect-rich",
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "Confirm",
              callback_data: "confirm",
              icon_custom_emoji_id: "5368324170671202286",
              style: "primary",
            },
            {
              text: "Details",
              url: "https://example.com/details",
              style: "danger",
            },
          ],
        ],
      },
    }
    mocks.post.mockResolvedValueOnce({ ok: true, result: { message_id: 202 } })

    const messageId = await sendTelegramRichMessage(auth, payload)

    expect(messageId).toBe(202)
    expect(mocks.post).toHaveBeenCalledWith("sendRichMessage", {
      json: payload,
    })
    expect(mocks.post.mock.calls[0]?.[1]?.json).toBe(payload)
  })

  test("posts final and partial rich drafts under the exact rich_message key", async () => {
    const finalPayload: TelegramSendRichMessageDraftRequest = {
      chat_id: 42,
      draft_id: 73,
      message_thread_id: 9,
      rich_message: {
        html: "<b>Final preview</b>",
      },
    }
    const partialPayload: TelegramSendRichMessageDraftRequest = {
      chat_id: 42,
      draft_id: 73,
      rich_message: {
        blocks: [{ type: "thinking", text: "Thinking..." }],
      },
    }
    mocks.post
      .mockResolvedValueOnce({ ok: true, result: true })
      .mockResolvedValueOnce({ ok: true, result: false })

    const finalResult = await sendTelegramRichMessageDraft(auth, finalPayload)
    const partialResult = await sendTelegramRichMessageDraft(
      auth,
      partialPayload,
    )

    expect([finalResult, partialResult]).toEqual([true, false])
    expect(mocks.post.mock.calls).toEqual([
      ["sendRichMessageDraft", { json: finalPayload }],
      ["sendRichMessageDraft", { json: partialPayload }],
    ])
    expect(mocks.post.mock.calls[0]?.[1]?.json).toBe(finalPayload)
    expect(mocks.post.mock.calls[1]?.[1]?.json).toBe(partialPayload)
  })

  test("keeps rich-message API descriptions while redacting bot tokens", async () => {
    const payload: TelegramSendRichMessageRequest = {
      chat_id: 42,
      rich_message: {
        blocks: [{ type: "paragraph", text: "Hello" }],
      },
    }
    mocks.post.mockRejectedValueOnce({
      httpStatus: 400,
      errorBody: {
        error_code: 400,
        description: `Bad rich message via ${SYNTHETIC_BOT_TOKEN}`,
      },
      request: {
        method: "post",
        endpoint: "sendRichMessage",
      },
    })

    const error = await sendTelegramRichMessage(auth, payload).catch(
      (cause: unknown) => cause,
    )

    expect(error).toBeInstanceOf(TelegramAPIException)
    const apiError = error as TelegramAPIException
    expect(apiError).toMatchObject({
      message: "Bad rich message via bot[REDACTED]",
      code: 400,
      httpStatusCode: 400,
    })
    const leakSurfaces = [
      apiError.message,
      apiError.stack,
      JSON.stringify(apiError),
      JSON.stringify(apiError.getOriginError()),
    ].join("\n")
    expect(leakSurfaces).not.toContain(SYNTHETIC_BOT_TOKEN)
  })

  test("posts custom emoji identifiers and extracts Sticker results", async () => {
    const customEmojiIds = ["5368324170671202286", "5368324170671202287"]
    const stickers: TelegramSticker[] = [
      {
        file_id: "sticker-file",
        file_unique_id: "sticker-unique",
        type: "custom_emoji",
        width: 100,
        height: 100,
        emoji: "👍",
        custom_emoji_id: customEmojiIds[0],
      },
    ]
    mocks.post.mockResolvedValueOnce({ ok: true, result: stickers })

    const result = await getCustomEmojiStickers(auth, customEmojiIds)

    expect(result).toBe(stickers)
    expect(mocks.post).toHaveBeenCalledWith("getCustomEmojiStickers", {
      json: { custom_emoji_ids: customEmojiIds },
    })
  })

  test("gets a named custom emoji sticker set", async () => {
    const stickerSet: TelegramStickerSet = {
      name: "favorite_pack_by_example_bot",
      title: "Favorite pack",
      sticker_type: "custom_emoji",
      stickers: [
        {
          file_id: "sticker-file",
          file_unique_id: "sticker-unique",
          type: "custom_emoji",
          width: 100,
          height: 100,
          emoji: "👍",
          custom_emoji_id: "5368324170671202286",
          thumbnail: {
            file_id: "thumbnail-file",
            file_unique_id: "thumbnail-unique",
            width: 100,
            height: 100,
          },
        },
      ],
    }
    mocks.post.mockResolvedValueOnce({ ok: true, result: stickerSet })

    const result = await getStickerSet(auth, stickerSet.name)

    expect(result).toBe(stickerSet)
    expect(mocks.post).toHaveBeenCalledWith("getStickerSet", {
      json: { name: stickerSet.name },
    })
  })

  test("posts each media payload unchanged with supported caption and delivery fields", async () => {
    const captionEntities = [
      {
        type: "bold" as const,
        offset: 0,
        length: 7,
      },
    ]
    const replyMarkup = {
      inline_keyboard: [
        [
          {
            text: "Open",
            url: "https://example.com",
            icon_custom_emoji_id: "5368324170671202286",
            style: "primary" as const,
          },
        ],
      ],
    }
    const photoPayload: TelegramSendPhotoRequest = {
      chat_id: 42,
      photo: "photo-file",
      caption: "Caption",
      caption_entities: captionEntities,
      show_caption_above_media: true,
      has_spoiler: true,
      disable_notification: true,
      protect_content: true,
      message_effect_id: "photo-effect",
      reply_markup: replyMarkup,
    }
    const videoPayload: TelegramSendVideoRequest = {
      chat_id: 42,
      video: "video-file",
      caption: "Caption",
      caption_entities: captionEntities,
      show_caption_above_media: true,
      has_spoiler: true,
      disable_notification: true,
      protect_content: true,
      message_effect_id: "video-effect",
      reply_markup: replyMarkup,
    }
    const documentPayload: TelegramSendDocumentRequest = {
      chat_id: 42,
      document: "document-file",
      caption: "Caption",
      caption_entities: captionEntities,
      disable_notification: true,
      protect_content: true,
      message_effect_id: "document-effect",
      reply_markup: replyMarkup,
    }
    const audioPayload: TelegramSendAudioRequest = {
      chat_id: 42,
      audio: "audio-file",
      caption: "Caption",
      caption_entities: captionEntities,
      disable_notification: true,
      protect_content: true,
      message_effect_id: "audio-effect",
      reply_markup: replyMarkup,
    }
    const animationPayload: TelegramSendAnimationRequest = {
      chat_id: 42,
      animation: "animation-file",
      caption: "Caption",
      caption_entities: captionEntities,
      show_caption_above_media: true,
      has_spoiler: true,
      disable_notification: true,
      protect_content: true,
      message_effect_id: "animation-effect",
      reply_markup: replyMarkup,
    }
    mocks.post
      .mockResolvedValueOnce({ ok: true, result: { message_id: 301 } })
      .mockResolvedValueOnce({ ok: true, result: { message_id: 302 } })
      .mockResolvedValueOnce({ ok: true, result: { message_id: 303 } })
      .mockResolvedValueOnce({ ok: true, result: { message_id: 304 } })
      .mockResolvedValueOnce({ ok: true, result: { message_id: 305 } })

    const messageIds = [
      await sendTelegramPhoto(auth, photoPayload),
      await sendTelegramVideo(auth, videoPayload),
      await sendTelegramDocument(auth, documentPayload),
      await sendTelegramAudio(auth, audioPayload),
      await sendTelegramAnimation(auth, animationPayload),
    ]

    expect(messageIds).toEqual([301, 302, 303, 304, 305])
    expect(mocks.post.mock.calls).toEqual([
      ["sendPhoto", { json: photoPayload }],
      ["sendVideo", { json: videoPayload }],
      ["sendDocument", { json: documentPayload }],
      ["sendAudio", { json: audioPayload }],
      ["sendAnimation", { json: animationPayload }],
    ])
    for (const [index, payload] of [
      photoPayload,
      videoPayload,
      documentPayload,
      audioPayload,
      animationPayload,
    ].entries()) {
      expect(mocks.post.mock.calls[index]?.[1]?.json).toBe(payload)
    }
  })
})
