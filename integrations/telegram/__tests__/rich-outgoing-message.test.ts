import { ChannelErrorCategory } from "@chatbotx.io/sdk"
import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  sendTelegramAnimation: vi.fn(),
  sendTelegramAudio: vi.fn(),
  sendTelegramDocument: vi.fn(),
  sendTelegramMessage: vi.fn(),
  sendTelegramPhoto: vi.fn(),
  sendTelegramRichMessage: vi.fn(),
  sendTelegramRichMessageDraft: vi.fn(),
  sendTelegramVideo: vi.fn(),
}))

vi.mock("../src/apis/bot", () => mocks)

vi.mock("../src/lib/logger", () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}))

import { TelegramAPIException } from "../src/exception"
import { messageHandlers } from "../src/handlers/message"
import { sendMessage } from "../src/handlers/message/outgoing-message"
import { preflightManualTelegramMetadata } from "../src/handlers/message/outgoing-message/metadata-preflight"
// biome-ignore lint/performance/noNamespaceImport: verify the arbitrary-object serializer is not exported
import * as telegramOptionsModule from "../src/handlers/message/outgoing-message/telegram-options"

const SYNTHETIC_BOT_TOKEN = "123456789:TEST_ONLY_BOT_TOKEN"
const CUSTOM_EMOJI_ID = "5368324170671202286"
const auth = { secretText: SYNTHETIC_BOT_TOKEN }
const contact = { id: "contact-1", sourceId: "42" }

const canonicalButtons = [
  {
    id: "quick-postback",
    label: "Continue",
    buttonType: "postback",
    postback: "flow-1::continue",
    telegram: {
      iconCustomEmojiId: CUSTOM_EMOJI_ID,
      style: "success",
    },
  },
  {
    id: "quick-url",
    label: "Details",
    buttonType: "url",
    url: "https://example.com/details",
    telegram: { style: "primary" },
  },
] as const

type ManualMessageOverrides = {
  attachments?: Record<string, unknown>[]
  contact?: Record<string, unknown>
  contentAttributes?: unknown
  contentType?: string
  quickReplies?: readonly Record<string, unknown>[]
  sendFrom?: "inbox"
  telegramMetadataEnvelope?: string | null
  text?: string | null
}

const sendManualMessage = (
  overrides: ManualMessageOverrides = {},
  canonicalBoundary = true,
) => {
  const readOwnTelegram = (carrier: unknown) => {
    if (typeof carrier !== "object" || carrier === null) {
      return {}
    }
    try {
      const descriptor = Object.getOwnPropertyDescriptor(carrier, "telegram")
      return descriptor?.enumerable && "value" in descriptor
        ? (descriptor.value ?? {})
        : {}
    } catch {
      return {}
    }
  }
  const derivedTelegramMetadataEnvelope = canonicalBoundary
    ? JSON.stringify({
        root: readOwnTelegram(overrides.contentAttributes),
        buttons: (overrides.quickReplies ?? []).map((button) =>
          readOwnTelegram(button),
        ),
        cards: [],
      })
    : undefined
  const input = {
    ctx: { auth },
    data: {
      contact: overrides.contact ?? contact,
      message: {
        id: "message-1",
        workspaceId: "workspace-1",
        conversationId: "conversation-1",
        contentType: overrides.contentType ?? "text",
        messageType: "outgoing",
        text: overrides.text === undefined ? "Hello" : overrides.text,
        attachments: overrides.attachments,
        contentAttributes: overrides.contentAttributes,
      },
      quickReplies: overrides.quickReplies,
      sendFrom: overrides.sendFrom,
      telegramMetadataEnvelope:
        overrides.telegramMetadataEnvelope === null
          ? undefined
          : (overrides.telegramMetadataEnvelope ??
            derivedTelegramMetadataEnvelope),
    },
  } as never
  // messageHandlers models production integration dispatch from the worker DTO.
  // The direct export is intentionally a fail-closed legacy/lower-level seam.
  return canonicalBoundary
    ? messageHandlers.sendMessage(input)
    : sendMessage(input)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.sendTelegramMessage.mockResolvedValue(101)
  mocks.sendTelegramPhoto.mockResolvedValue(102)
  mocks.sendTelegramVideo.mockResolvedValue(103)
  mocks.sendTelegramAudio.mockResolvedValue(104)
  mocks.sendTelegramDocument.mockResolvedValue(105)
  mocks.sendTelegramAnimation.mockResolvedValue(106)
  mocks.sendTelegramRichMessage.mockResolvedValue(107)
  mocks.sendTelegramRichMessageDraft.mockResolvedValue(true)
})

describe("Telegram rich outgoing manual messages", () => {
  const expectNoBotApiCalls = () => {
    for (const mock of Object.values(mocks)) {
      expect(mock).not.toHaveBeenCalled()
    }
  }

  const expectExactLegacyFallback = async (
    telegram: unknown,
    sourceId = "42",
  ) => {
    const result = await sendManualMessage(
      {
        text: "Atomic legacy fallback",
        contact: { id: "contact-atomic", sourceId },
        contentAttributes: { telegram } as Record<string, unknown>,
      },
      false,
    )
    expect(mocks.sendTelegramMessage).toHaveBeenCalledTimes(1)
    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: sourceId,
      text: "Atomic legacy fallback",
      reply_markup: undefined,
    })
    expect(mocks.sendTelegramRichMessageDraft).not.toHaveBeenCalled()
    expect(mocks.sendTelegramRichMessage).not.toHaveBeenCalled()
    expect(result).toEqual({ messageIds: ["101"] })
  }

  test("keeps every arbitrary-object Telegram serializer module-private", () => {
    let accessorCalls = 0
    const accessor = {}
    Object.defineProperty(accessor, "html", {
      enumerable: true,
      get() {
        accessorCalls += 1
        return "unsafe"
      },
    })
    const cyclic: Record<string, unknown> = { html: "unsafe" }
    cyclic.self = cyclic
    const repeated = { html: "unsafe" }
    const hostileValues = [
      accessor,
      new Proxy(
        { html: "unsafe" },
        {
          ownKeys: () => {
            throw new Error("must not be reached")
          },
        },
      ),
      cyclic,
      { blocks: [repeated, repeated] },
    ]

    const serializerEntrypoints = [
      "serializeTelegramObject",
      "serializeTelegramEntities",
      "serializeTelegramRichMessage",
    ].map((name) => (telegramOptionsModule as Record<string, unknown>)[name])

    expect(serializerEntrypoints).toEqual([undefined, undefined, undefined])
    expect(serializerEntrypoints).not.toContainEqual(expect.any(Function))
    expect(hostileValues).toHaveLength(4)
    expect(accessorCalls).toBe(0)
  })

  test("deep-freezes the canonical manual metadata plan", () => {
    const contentAttributes = {}
    const quickReply = canonicalButtons[0]
    const plan = preflightManualTelegramMetadata({
      contentAttributes,
      quickReplies: [quickReply],
      telegramMetadataEnvelope: JSON.stringify({
        root: {
          caption: { text: "Frozen caption" },
          linkPreviewOptions: { isDisabled: true },
          protectContent: true,
        },
        buttons: [{ style: "success" }],
        cards: [],
      }),
      text: "Frozen fallback",
    })

    expect(plan).not.toBeNull()
    expect(Object.isFrozen(plan)).toBe(true)
    const options = plan?.options.get(contentAttributes)
    expect(Object.isFrozen(options)).toBe(true)
    expect(Object.isFrozen(options?.caption)).toBe(true)
    expect(Object.isFrozen(options?.linkPreviewOptions)).toBe(true)
    expect(Object.isFrozen(plan?.appearances.get(quickReply))).toBe(true)
  })

  test("seals manual metadata lookup facades against casted mutation", () => {
    const contentAttributes = {}
    const quickReply = canonicalButtons[0]
    const plan = preflightManualTelegramMetadata({
      contentAttributes,
      quickReplies: [quickReply],
      telegramMetadataEnvelope: JSON.stringify({
        root: { protectContent: true },
        buttons: [{ style: "success" }],
        cards: [],
      }),
      text: "Identity lookup",
    })

    expect(plan).not.toBeNull()
    if (!plan) {
      throw new Error("expected a manual metadata plan")
    }
    expect(plan.options.get(contentAttributes)).toMatchObject({
      protectContent: true,
    })
    expect(plan.appearances.get(quickReply)).toEqual({ style: "success" })

    for (const lookup of [plan.options, plan.appearances]) {
      const widened = lookup as WeakMap<object, unknown>
      expect(Object.isFrozen(lookup)).toBe(true)
      expect(widened.set).toBeUndefined()
      expect(widened.delete).toBeUndefined()
      expect(() => widened.set({}, {})).toThrow(TypeError)
      expect(() => widened.delete({})).toThrow(TypeError)
    }
  })

  test.each([
    null,
    undefined,
    false,
    0,
    "not-an-object",
  ])("falls back completely when the manual root carrier is unbindable (%s)", async (contentAttributes) => {
    await sendManualMessage({
      text: "Unbindable root",
      contentAttributes,
      quickReplies: [canonicalButtons[0]],
      telegramMetadataEnvelope: JSON.stringify({
        root: { protectContent: true },
        buttons: [{ style: "success" }],
        cards: [],
      }),
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Unbindable root",
      reply_markup: {
        inline_keyboard: [
          [{ callback_data: "flow-1::continue", text: "Continue" }],
        ],
      },
    })
  })

  test("uses only a complete bounded raw envelope for manual enrichment", async () => {
    await sendManualMessage({
      text: "Safe fallback",
      contentAttributes: {
        telegram: { html: "<i>forged persisted object</i>" },
      },
      quickReplies: [canonicalButtons[0]],
      telegramMetadataEnvelope: JSON.stringify({
        root: { html: "<b>Trusted raw envelope</b>", protectContent: true },
        buttons: [{ style: "danger" }],
        cards: [],
      }),
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "<b>Trusted raw envelope</b>",
      parse_mode: "HTML",
      protect_content: true,
      reply_markup: {
        inline_keyboard: [
          [
            {
              callback_data: "flow-1::continue",
              style: "danger",
              text: "Continue",
            },
          ],
        ],
      },
    })
  })

  test("ignores forged direct Telegram objects at the canonical boundary", async () => {
    await sendManualMessage({
      text: "Legacy only",
      contentAttributes: {
        telegram: { html: "<b>Must be ignored</b>", protectContent: true },
      },
      telegramMetadataEnvelope: null,
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Legacy only",
      reply_markup: undefined,
    })
  })

  test.each([
    ["malformed", "{not-json"],
    ["oversized", "x".repeat(64 * 1024 + 1)],
  ])("falls back operation-wide for a %s raw envelope", async (_label, envelope) => {
    await sendManualMessage({
      text: "Atomic legacy",
      contentAttributes: { telegram: { protectContent: true } },
      quickReplies: [canonicalButtons[0]],
      telegramMetadataEnvelope: envelope,
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Atomic legacy",
      reply_markup: {
        inline_keyboard: [
          [{ callback_data: "flow-1::continue", text: "Continue" }],
        ],
      },
    })
  })

  test("falls back atomically when one raw button entry is malformed", async () => {
    await sendManualMessage({
      text: "Atomic tree",
      contentAttributes: { telegram: { protectContent: true } },
      quickReplies: [canonicalButtons[0]],
      telegramMetadataEnvelope: JSON.stringify({
        root: { protectContent: true },
        buttons: [{ style: "sparkly" }],
        cards: [],
      }),
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Atomic tree",
      reply_markup: {
        inline_keyboard: [
          [{ callback_data: "flow-1::continue", text: "Continue" }],
        ],
      },
    })
  })

  test("discards the whole Telegram object without invoking hostile metadata", async () => {
    let accessorCalls = 0
    const accessor = {
      richMessage: { html: "<b>Unsafe</b>" },
      protectContent: true,
    }
    Object.defineProperty(accessor, "messageEffectId", {
      enumerable: true,
      get() {
        accessorCalls += 1
        return "must-not-be-read"
      },
    })
    const sparseEntities = new Array(1)
    const customEntities = Object.setPrototypeOf(
      [{ type: "bold", offset: 0, length: 6 }],
      Object.create(Array.prototype),
    )
    const cyclic: Record<string, unknown> = {
      richMessage: { html: "unsafe" },
      protectContent: true,
    }
    cyclic.linkPreviewOptions = cyclic
    const repeatedDraft = { html: "repeated" }
    const revoked = Proxy.revocable(
      { richMessage: { html: "unsafe" }, protectContent: true },
      {},
    )
    revoked.revoke()
    let tooDeep: Record<string, unknown> = { type: "paragraph", text: "bottom" }
    for (let depth = 0; depth < 80; depth += 1) {
      tooDeep = { type: "quote", blocks: [tooDeep] }
    }

    const hostileValues: unknown[] = [
      {
        richMessage: { html: "unsafe" },
        protectContent: true,
        unknownRoot: true,
      },
      {
        html: "unsafe",
        protectContent: true,
        linkPreviewOptions: { isDisabled: true, unknownNested: true },
      },
      accessor,
      {
        richMessage: { html: "unsafe" },
        protectContent: true,
        [Symbol("hidden")]: true,
      },
      { protectContent: true, entities: sparseEntities },
      { protectContent: true, entities: customEntities },
      cyclic,
      {
        richMessage: { html: "final" },
        protectContent: true,
        draftSequence: { draftId: 7, updates: [repeatedDraft, repeatedDraft] },
      },
      revoked.proxy,
      new Proxy(
        { richMessage: { html: "unsafe" }, protectContent: true },
        {
          ownKeys: () => {
            throw new Error("must be contained")
          },
        },
      ),
      { richMessage: { blocks: [tooDeep] }, protectContent: true },
      {
        richMessage: { html: "final" },
        protectContent: true,
        draftSequence: {
          draftId: 7,
          updates: Array.from({ length: 2001 }, () => ({ html: "x" })),
        },
      },
    ]

    for (const telegram of hostileValues) {
      vi.clearAllMocks()
      await expectExactLegacyFallback(telegram)
    }
    expect(accessorCalls).toBe(0)
  })

  test.each([
    "chat-name",
    "1e2",
    "42.5",
    "NaN",
  ])("falls back before any rich call for draft chat id %s", async (sourceId) => {
    await expectExactLegacyFallback(
      {
        richMessage: { html: "final" },
        protectContent: true,
        draftSequence: {
          draftId: 9,
          intervalMs: 0,
          updates: [{ html: "draft" }],
        },
      },
      sourceId,
    )
  })

  test.each([
    ["missing id", { intervalMs: 0, updates: [{ html: "draft" }] }],
    ["noninteger id", { draftId: 1.5, updates: [{ html: "draft" }] }],
    [
      "invalid interval",
      { draftId: 1, intervalMs: -1, updates: [{ html: "draft" }] },
    ],
    ["empty updates", { draftId: 1, updates: [] }],
    [
      "invalid representation",
      { draftId: 1, updates: [{ html: "draft", markdown: "draft" }] },
    ],
  ])("falls back atomically for malformed draft %s", async (_label, draftSequence) => {
    await expectExactLegacyFallback({
      richMessage: { html: "final" },
      protectContent: true,
      draftSequence,
    })
  })

  test("validates the final rich payload before sending any valid draft", async () => {
    await expectExactLegacyFallback({
      richMessage: { blocks: [{ type: "thinking", text: "not final-safe" }] },
      protectContent: true,
      draftSequence: { draftId: 9, updates: [{ html: "valid draft" }] },
    })
  })

  test("prepares text and every attachment before the first call and rebuilds the exact legacy sequence", async () => {
    const result = await sendManualMessage({
      text: "Atomic text",
      attachments: [
        { fileType: "image", url: "https://example.com/first.jpg" },
        { fileType: "video", url: "https://example.com/second.mp4" },
      ],
      contentAttributes: {
        telegram: {
          html: "<b>Atomic text</b>",
          entities: [{ type: "bold", offset: 0, length: 6 }],
          caption: {
            html: "<b>Bad caption</b>",
            text: "Bad caption",
            entities: [{ type: "bold", offset: 99, length: 2 }],
          },
          protectContent: true,
        },
      },
    })

    expect(mocks.sendTelegramMessage.mock.calls[0]).toEqual([
      auth,
      { chat_id: "42", text: "Atomic text", reply_markup: undefined },
    ])
    expect(mocks.sendTelegramPhoto.mock.calls[0]).toEqual([
      auth,
      { chat_id: "42", photo: "https://example.com/first.jpg" },
    ])
    expect(mocks.sendTelegramVideo.mock.calls[0]).toEqual([
      auth,
      { chat_id: "42", video: "https://example.com/second.mp4" },
    ])
    expect(mocks.sendTelegramMessage.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.sendTelegramPhoto.mock.invocationCallOrder[0] as number,
    )
    expect(mocks.sendTelegramPhoto.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.sendTelegramVideo.mock.invocationCallOrder[0] as number,
    )
    expect(result).toEqual({ messageIds: ["101", "102", "103"] })
  })

  test("drops every enrichment when malformed root metadata accompanies a valid button", async () => {
    await sendManualMessage({
      text: "Atomic manual",
      contentAttributes: { telegram: { protectContent: "yes" } },
      quickReplies: [canonicalButtons[0]],
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Atomic manual",
      reply_markup: {
        inline_keyboard: [
          [{ text: "Continue", callback_data: "flow-1::continue" }],
        ],
      },
    })
  })

  test("drops every enrichment when valid root metadata accompanies a malformed button", async () => {
    await sendManualMessage({
      text: "Atomic manual",
      contentAttributes: { telegram: { protectContent: true } },
      quickReplies: [
        {
          id: "bad",
          label: "Bad",
          buttonType: "postback",
          postback: "bad",
          telegram: { style: "sparkly" },
        },
      ],
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Atomic manual",
      reply_markup: {
        inline_keyboard: [[{ text: "Bad", callback_data: "bad" }]],
      },
    })
  })

  test("never invokes hostile canonical button Telegram metadata and keeps legacy appearance", async () => {
    let getterCalls = 0
    const getterButton = {
      id: "getter",
      label: "Getter",
      buttonType: "postback",
      postback: "getter",
    }
    Object.defineProperty(getterButton, "telegram", {
      enumerable: true,
      get() {
        getterCalls += 1
        return { style: "success" }
      },
    })
    const dangerous = Object.create(null) as Record<string, unknown>
    Object.defineProperty(dangerous, "__proto__", {
      enumerable: true,
      value: "danger",
    })
    const trapButton = new Proxy(
      {
        id: "trap",
        label: "Trap",
        buttonType: "postback",
        postback: "trap",
        telegram: { style: "success" },
      },
      {
        getOwnPropertyDescriptor: () => {
          throw new Error("descriptor trap")
        },
        has: () => {
          throw new Error("has trap")
        },
      },
    )

    await sendManualMessage({
      quickReplies: [
        getterButton,
        trapButton,
        {
          id: "unknown",
          label: "Unknown",
          buttonType: "postback",
          postback: "unknown",
          telegram: { style: "success", unknown: true },
        },
        {
          id: "dangerous",
          label: "Dangerous",
          buttonType: "postback",
          postback: "dangerous",
          telegram: dangerous,
        },
      ],
    })

    expect(getterCalls).toBe(0)
    expect(mocks.sendTelegramMessage.mock.calls[0]?.[1]).toMatchObject({
      reply_markup: {
        inline_keyboard: [
          [
            { callback_data: "getter", text: "Getter" },
            { callback_data: "trap", text: "Trap" },
            { callback_data: "unknown", text: "Unknown" },
          ],
          [{ callback_data: "dangerous", text: "Dangerous" }],
        ],
      },
    })
  })

  test("the direct lower-level seam never inspects nested Telegram metadata", async () => {
    let getterCalls = 0
    const button = {
      id: "legacy",
      label: "Legacy",
      buttonType: "postback",
      postback: "legacy",
    }
    Object.defineProperty(button, "telegram", {
      enumerable: true,
      get() {
        getterCalls += 1
        return { style: "success" }
      },
    })

    await sendManualMessage({ quickReplies: [button] }, false)

    expect(getterCalls).toBe(0)
    expect(mocks.sendTelegramMessage.mock.calls[0]?.[1]).toMatchObject({
      reply_markup: {
        inline_keyboard: [[{ callback_data: "legacy", text: "Legacy" }]],
      },
    })
  })

  test.each([
    "draft",
    "final",
  ])("propagates %s Bot API rejection without rebuilding or retrying", async (phase) => {
    const rejection = new TelegramAPIException(`${phase} rejected`, 400, 400)
    if (phase === "draft") {
      mocks.sendTelegramRichMessageDraft.mockRejectedValueOnce(rejection)
    } else {
      mocks.sendTelegramRichMessage.mockRejectedValueOnce(rejection)
    }

    const error = await sendManualMessage({
      contentAttributes: {
        telegram: {
          richMessage: { html: "final" },
          draftSequence: { draftId: 1, updates: [{ html: "draft" }] },
        },
      },
    }).catch((cause: unknown) => cause)

    expect(error).toMatchObject({
      category: ChannelErrorCategory.PAYLOAD_INVALID,
      httpStatusCode: 400,
    })
    expect(mocks.sendTelegramMessage).not.toHaveBeenCalled()
    expect(mocks.sendTelegramRichMessageDraft).toHaveBeenCalledTimes(1)
    expect(mocks.sendTelegramRichMessage).toHaveBeenCalledTimes(
      phase === "draft" ? 0 : 1,
    )
  })

  test("preserves legacy text, keyboard, attachment payloads, and order when options are absent", async () => {
    const result = await sendManualMessage({
      text: "Legacy payload",
      contentAttributes: {},
      quickReplies: canonicalButtons,
      attachments: [
        {
          fileType: "image",
          mimeType: "image/jpeg",
          url: "https://example.com/photo.jpg",
        },
        {
          fileType: "video",
          mimeType: "video/mp4",
          url: "https://example.com/video.mp4",
        },
        {
          fileType: "audio",
          mimeType: "audio/mpeg",
          url: "https://example.com/audio.mp3",
        },
        {
          fileType: "file",
          mimeType: "application/pdf",
          url: "https://example.com/file.pdf",
        },
      ],
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Legacy payload",
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "Continue",
              callback_data: "flow-1::continue",
              icon_custom_emoji_id: CUSTOM_EMOJI_ID,
              style: "success",
            },
            {
              text: "Details",
              url: "https://example.com/details",
              style: "primary",
            },
          ],
        ],
      },
    })
    expect(mocks.sendTelegramPhoto).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      photo: "https://example.com/photo.jpg",
    })
    expect(mocks.sendTelegramVideo).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      video: "https://example.com/video.mp4",
    })
    expect(mocks.sendTelegramAudio).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      audio: "https://example.com/audio.mp3",
    })
    expect(mocks.sendTelegramDocument).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      document: "https://example.com/file.pdf",
    })
    expect(result).toEqual({ messageIds: ["101", "102", "103", "104", "105"] })
  })

  test.each([
    ["Rich Message", { richMessage: { html: 42 } }],
    ["HTML", { html: { value: "<b>Wrong type</b>" } }],
    ["entities", { entities: [{ type: "bold", offset: "0", length: 6 }] }],
    [
      "delivery controls",
      {
        disableNotification: "yes",
        protectContent: 1,
        messageEffectId: false,
      },
    ],
  ])("falls back to the exact legacy plain payload for malformed %s metadata", async (_field, telegram) => {
    const result = await sendManualMessage({
      text: "Legacy fallback",
      contentAttributes: { telegram },
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledTimes(1)
    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Legacy fallback",
      reply_markup: undefined,
    })
    expect(mocks.sendTelegramRichMessageDraft).not.toHaveBeenCalled()
    expect(mocks.sendTelegramRichMessage).not.toHaveBeenCalled()
    expect(result).toEqual({ messageIds: ["101"] })
  })

  test("drops malformed canonical button appearance without changing its legacy action payload", async () => {
    await sendManualMessage({
      quickReplies: [
        {
          id: "quick-postback",
          label: "Continue",
          buttonType: "postback",
          postback: "flow-1::continue",
          telegram: {
            iconCustomEmojiId: 42,
            style: "sparkly",
          },
        },
      ],
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Hello",
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "Continue",
              callback_data: "flow-1::continue",
            },
          ],
        ],
      },
    })
  })

  test.each([
    undefined,
    "inbox" as const,
  ])("serializes persisted HTML and delivery controls for channel sends (sendFrom=%s)", async (sendFrom) => {
    await sendManualMessage({
      sendFrom,
      text: "Safe fallback",
      quickReplies: canonicalButtons,
      contentAttributes: {
        telegram: {
          html: "<b>Resolved &amp; explicit</b>",
          linkPreviewOptions: {
            isDisabled: false,
            url: "https://example.com/preview",
            preferLargeMedia: true,
            showAboveText: true,
          },
          disableNotification: true,
          protectContent: true,
          messageEffectId: "effect-private-chat",
        },
      },
    })

    expect(mocks.sendTelegramMessage).toHaveBeenLastCalledWith(auth, {
      chat_id: "42",
      text: "<b>Resolved &amp; explicit</b>",
      parse_mode: "HTML",
      link_preview_options: {
        is_disabled: false,
        url: "https://example.com/preview",
        prefer_large_media: true,
        show_above_text: true,
      },
      disable_notification: true,
      protect_content: true,
      message_effect_id: "effect-private-chat",
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "Continue",
              callback_data: "flow-1::continue",
              icon_custom_emoji_id: CUSTOM_EMOJI_ID,
              style: "success",
            },
            {
              text: "Details",
              url: "https://example.com/details",
              style: "primary",
            },
          ],
        ],
      },
    })
  })

  test("maps every typed entity field to Bot API snake_case without changing UTF-16 offsets", async () => {
    await sendManualMessage({
      text: "Ada 👍 link time",
      contentAttributes: {
        telegram: {
          entities: [
            {
              type: "text_mention",
              offset: 0,
              length: 3,
              user: {
                id: 7,
                isBot: false,
                firstName: "Ada",
                lastName: "Lovelace",
                username: "ada",
                languageCode: "en",
                isPremium: true,
                addedToAttachmentMenu: false,
                canJoinGroups: true,
                canReadAllGroupMessages: false,
                supportsGuestQueries: true,
                supportsInlineQueries: true,
                canConnectToBusiness: false,
                hasMainWebApp: true,
                hasTopicsEnabled: false,
                allowsUsersToCreateTopics: true,
                canManageBots: false,
                supportsJoinRequestQueries: true,
              },
            },
            {
              type: "custom_emoji",
              offset: 4,
              length: 2,
              customEmojiId: CUSTOM_EMOJI_ID,
            },
            {
              type: "text_link",
              offset: 7,
              length: 4,
              url: "https://example.com/link",
            },
            {
              type: "date_time",
              offset: 12,
              length: 4,
              unixTime: 1_700_000_000,
              dateTimeFormat: "wDT",
            },
          ],
        },
      },
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Ada 👍 link time",
      entities: [
        {
          type: "text_mention",
          offset: 0,
          length: 3,
          user: {
            id: 7,
            is_bot: false,
            first_name: "Ada",
            last_name: "Lovelace",
            username: "ada",
            language_code: "en",
            is_premium: true,
            added_to_attachment_menu: false,
            can_join_groups: true,
            can_read_all_group_messages: false,
            supports_guest_queries: true,
            supports_inline_queries: true,
            can_connect_to_business: false,
            has_main_web_app: true,
            has_topics_enabled: false,
            allows_users_to_create_topics: true,
            can_manage_bots: false,
            supports_join_request_queries: true,
          },
        },
        {
          type: "custom_emoji",
          offset: 4,
          length: 2,
          custom_emoji_id: CUSTOM_EMOJI_ID,
        },
        {
          type: "text_link",
          offset: 7,
          length: 4,
          url: "https://example.com/link",
        },
        {
          type: "date_time",
          offset: 12,
          length: 4,
          unix_time: 1_700_000_000,
          date_time_format: "wDT",
        },
      ],
      reply_markup: undefined,
    })
    expect(mocks.sendTelegramMessage.mock.calls[0]?.[1]).not.toHaveProperty(
      "parse_mode",
    )
  })

  test.each([
    [
      "conflicting HTML and entities",
      {
        html: "<b>Hello</b>",
        entities: [{ type: "bold", offset: 0, length: 5 }],
      },
    ],
    [
      "stale entities",
      { entities: [{ type: "bold", offset: 100, length: 3 }] },
    ],
    [
      "an invalid rich representation",
      { richMessage: { html: "<b>Hello</b>", markdown: "**Hello**" } },
    ],
    [
      "invalid draft bounds",
      {
        richMessage: { html: "<b>Hello</b>" },
        draftSequence: {
          draftId: 0,
          intervalMs: 2001,
          updates: [{ html: "<i>Preparing</i>" }],
        },
      },
    ],
  ])("falls back to the exact legacy payload for %s", async (_label, telegram) => {
    const result = await sendManualMessage({
      text: "Hello",
      contentAttributes: { telegram },
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledTimes(1)
    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Hello",
      reply_markup: undefined,
    })
    expect(mocks.sendTelegramRichMessageDraft).not.toHaveBeenCalled()
    expect(mocks.sendTelegramRichMessage).not.toHaveBeenCalled()
    expect(result).toEqual({ messageIds: ["101"] })
  })

  test.each([
    ["text", { text: "Hello" }],
    [
      "rich text",
      {
        contentAttributes: {
          telegram: { richMessage: { html: "<b>Hello</b>" } },
        },
      },
    ],
    [
      "attachments including GIF animation",
      {
        text: null,
        attachments: [
          { fileType: "image", url: "https://example.com/photo.jpg" },
          { fileType: "gif", url: "https://example.com/animation.gif" },
        ],
      },
    ],
    ["fallback content", { contentType: "unsupported", text: "Fallback" }],
  ])("does not call Telegram for manual %s without an authoritative source id", async (_label, shape) => {
    for (const sourceId of [undefined, "", "   "]) {
      vi.clearAllMocks()
      const result = await sendManualMessage({
        ...shape,
        contact: { id: "contact-without-chat", sourceId },
      })

      expect(result).toEqual({ messageIds: [] })
      expectNoBotApiCalls()
    }
  })

  test("sends bounded rich drafts with one positive id before the final rich message and keeps final markup", async () => {
    const result = await sendManualMessage({
      text: "Rich fallback",
      quickReplies: canonicalButtons,
      contentAttributes: {
        telegram: {
          richMessage: {
            markdown: "**Final rich message**",
            isRtl: true,
            skipEntityDetection: true,
          },
          draftSequence: {
            draftId: 73,
            intervalMs: 0,
            updates: [
              { html: "<i>Preparing</i>" },
              { blocks: [{ type: "thinking", text: "Still working" }] },
            ],
          },
          disableNotification: true,
          protectContent: true,
          messageEffectId: "effect-rich",
        },
      },
    })

    expect(mocks.sendTelegramRichMessageDraft.mock.calls).toEqual([
      [
        auth,
        {
          chat_id: 42,
          draft_id: 73,
          rich_message: { html: "<i>Preparing</i>" },
        },
      ],
      [
        auth,
        {
          chat_id: 42,
          draft_id: 73,
          rich_message: {
            blocks: [{ type: "thinking", text: "Still working" }],
          },
        },
      ],
    ])
    expect(mocks.sendTelegramRichMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      rich_message: {
        markdown: "**Final rich message**",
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
              text: "Continue",
              callback_data: "flow-1::continue",
              icon_custom_emoji_id: CUSTOM_EMOJI_ID,
              style: "success",
            },
            {
              text: "Details",
              url: "https://example.com/details",
              style: "primary",
            },
          ],
        ],
      },
    })
    const lastDraftCallOrder =
      mocks.sendTelegramRichMessageDraft.mock.invocationCallOrder.at(-1) ??
      Number.POSITIVE_INFINITY
    const finalCallOrder =
      mocks.sendTelegramRichMessage.mock.invocationCallOrder[0] ??
      Number.NEGATIVE_INFINITY
    expect(lastDraftCallOrder).toBeLessThan(finalCallOrder)
    expect(mocks.sendTelegramMessage).not.toHaveBeenCalled()
    expect(result).toEqual({ messageIds: ["107"] })
  })

  test("uses sendAnimation for GIF attachments and applies a caption only to the first attachment", async () => {
    await sendManualMessage({
      text: null,
      attachments: [
        {
          fileType: "image",
          mimeType: "image/gif",
          url: "https://example.com/animation.gif",
        },
        {
          fileType: "file",
          mimeType: "application/pdf",
          url: "https://example.com/file.pdf",
        },
        {
          fileType: "image",
          mimeType: "image/jpeg",
          url: "https://example.com/photo.jpg",
        },
      ],
      contentAttributes: {
        telegram: {
          caption: {
            html: "<b>First attachment only</b>",
            hasSpoiler: true,
            showCaptionAboveMedia: true,
          },
          disableNotification: true,
          protectContent: true,
          messageEffectId: "effect-media",
        },
      },
    })

    expect(mocks.sendTelegramAnimation).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      animation: "https://example.com/animation.gif",
      caption: "<b>First attachment only</b>",
      parse_mode: "HTML",
      has_spoiler: true,
      show_caption_above_media: true,
      disable_notification: true,
      protect_content: true,
      message_effect_id: "effect-media",
    })
    expect(mocks.sendTelegramDocument).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      document: "https://example.com/file.pdf",
      disable_notification: true,
      protect_content: true,
      message_effect_id: "effect-media",
    })
    expect(mocks.sendTelegramPhoto).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      photo: "https://example.com/photo.jpg",
      disable_notification: true,
      protect_content: true,
      message_effect_id: "effect-media",
    })
  })

  test("keeps captions and entities on audio while omitting unsupported spoiler and caption-above flags", async () => {
    await sendManualMessage({
      text: null,
      attachments: [
        {
          fileType: "audio",
          mimeType: "audio/mpeg",
          url: "https://example.com/audio.mp3",
        },
      ],
      contentAttributes: {
        telegram: {
          caption: {
            text: "Audio 👍",
            entities: [
              { type: "bold", offset: 0, length: 5 },
              {
                type: "custom_emoji",
                offset: 6,
                length: 2,
                customEmojiId: CUSTOM_EMOJI_ID,
              },
            ],
            hasSpoiler: true,
            showCaptionAboveMedia: true,
          },
        },
      },
    })

    expect(mocks.sendTelegramAudio).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      audio: "https://example.com/audio.mp3",
      caption: "Audio 👍",
      caption_entities: [
        { type: "bold", offset: 0, length: 5 },
        {
          type: "custom_emoji",
          offset: 6,
          length: 2,
          custom_emoji_id: CUSTOM_EMOJI_ID,
        },
      ],
    })
    expect(mocks.sendTelegramAudio.mock.calls[0]?.[1]).not.toHaveProperty(
      "has_spoiler",
    )
    expect(mocks.sendTelegramAudio.mock.calls[0]?.[1]).not.toHaveProperty(
      "show_caption_above_media",
    )
  })

  test("maps Bot API feature failures through ChannelError without leaking a token", async () => {
    mocks.sendTelegramMessage.mockRejectedValueOnce(
      new TelegramAPIException(
        `Bad Request from ${SYNTHETIC_BOT_TOKEN}: effect unavailable`,
        400,
        400,
      ),
    )

    const error = await sendManualMessage({
      contentAttributes: {
        telegram: { messageEffectId: "unsupported-effect" },
      },
    }).catch((cause: unknown) => cause)

    expect(error).toMatchObject({
      category: ChannelErrorCategory.PAYLOAD_INVALID,
      httpStatusCode: 400,
    })
    expect(JSON.stringify(error)).not.toContain(SYNTHETIC_BOT_TOKEN)
  })
})
