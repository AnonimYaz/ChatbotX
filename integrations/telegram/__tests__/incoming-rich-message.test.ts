import {
  TELEGRAM_CAPTION_MAX_TEXT_UTF16_CODE_UNITS,
  TELEGRAM_MESSAGE_MAX_TEXT_UTF16_CODE_UNITS,
  TELEGRAM_RICH_MESSAGE_MAX_BLOCKS,
  TELEGRAM_RICH_MESSAGE_MAX_MEDIA,
} from "@chatbotx.io/flow-config"
import { describe, expect, test } from "vitest"
import { receiveMessage } from "../src/handlers/message/incoming-message"

const ctx = {
  auth: {
    secretText: "telegram-token",
  },
} as never

const receivePayload = (payload: unknown) =>
  receiveMessage({
    ctx,
    data: {
      integrationType: "telegram",
      integrationIdentifier: "bot-1",
      payload,
    },
  })

const createMessagePayload = (message: Record<string, unknown>) => ({
  update_id: 1,
  message: {
    message_id: 10,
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
    ...message,
  },
})

const receiveRichPayload = (message: Record<string, unknown>) =>
  receivePayload(createMessagePayload(message))

const captureRejection = async (message: Record<string, unknown>) => {
  try {
    await receiveRichPayload(message)
  } catch (error) {
    return error
  }

  throw new Error("Expected incoming Telegram payload to be rejected")
}

const capturePayloadRejection = async (payload: unknown) => {
  try {
    await receivePayload(payload)
  } catch (error) {
    return error
  }

  throw new Error("Expected incoming Telegram payload to be rejected")
}

describe("incoming Telegram rich content", () => {
  test("preserves text entities with custom emoji, date-time, effect, and chat metadata", async () => {
    const result = await receiveRichPayload({
      text: "Hi 😀 @Ada 2026",
      effect_id: "effect-42",
      entities: [
        { type: "bold", offset: 0, length: 2 },
        {
          type: "custom_emoji",
          offset: 3,
          length: 2,
          custom_emoji_id: "5368324170671202286",
        },
        {
          type: "text_mention",
          offset: 6,
          length: 4,
          user: {
            id: 101,
            is_bot: false,
            first_name: "Ada",
            language_code: "en",
          },
        },
        {
          type: "date_time",
          offset: 11,
          length: 4,
          unix_time: 1_765_440_000,
          date_time_format: "yyyy-MM-dd",
        },
      ],
    })

    expect(result.message).toEqual({
      sourceId: "10",
      messageType: "incoming",
      text: "Hi 😀 @Ada 2026",
      contentType: "text",
      attachments: [],
      contentAttributes: {
        telegram: {
          chatType: "private",
          messageEffectId: "effect-42",
          entities: [
            { type: "bold", offset: 0, length: 2 },
            {
              type: "custom_emoji",
              offset: 3,
              length: 2,
              customEmojiId: "5368324170671202286",
            },
            {
              type: "text_mention",
              offset: 6,
              length: 4,
              user: {
                id: 101,
                isBot: false,
                firstName: "Ada",
                languageCode: "en",
              },
            },
            {
              type: "date_time",
              offset: 11,
              length: 4,
              unixTime: 1_765_440_000,
              dateTimeFormat: "yyyy-MM-dd",
            },
          ],
        },
      },
    })
  })

  test("preserves caption, spoiler, caption position, and effect metadata", async () => {
    const result = await receiveRichPayload({
      chat: {
        id: -100_123,
        type: "supergroup",
      },
      caption: "A😀B",
      caption_entities: [{ type: "italic", offset: 1, length: 2 }],
      effect_id: "effect-99",
      has_media_spoiler: true,
      show_caption_above_media: true,
    })

    expect(result.message.contentAttributes).toEqual({
      telegram: {
        chatType: "supergroup",
        messageEffectId: "effect-99",
        hasMediaSpoiler: true,
        showCaptionAboveMedia: true,
        caption: {
          text: "A😀B",
          entities: [{ type: "italic", offset: 1, length: 2 }],
        },
      },
    })
    expect(result.message.text).toBe("A😀B")
  })

  test("accepts the exact inbound text UTF-16 limit and rejects one more code unit", async () => {
    const maximumText = "😀".repeat(
      TELEGRAM_MESSAGE_MAX_TEXT_UTF16_CODE_UNITS / 2,
    )

    const result = await receiveRichPayload({ text: maximumText })

    expect(result.message?.text).toBe(maximumText)
    await expect(
      receiveRichPayload({ text: `${maximumText}a` }),
    ).rejects.toThrow()
  })

  test("accepts the exact inbound caption UTF-16 limit and rejects one more code unit", async () => {
    const maximumCaption = "😀".repeat(
      TELEGRAM_CAPTION_MAX_TEXT_UTF16_CODE_UNITS / 2,
    )

    const result = await receiveRichPayload({ caption: maximumCaption })

    expect(result.message?.text).toBe(maximumCaption)
    await expect(
      receiveRichPayload({ caption: `${maximumCaption}a` }),
    ).rejects.toThrow()
  })

  test("accepts official maximum rich block and media array sizes", async () => {
    const blocks = Array.from(
      { length: TELEGRAM_RICH_MESSAGE_MAX_BLOCKS },
      () => ({ type: "divider" }),
    )
    const media = Array.from(
      { length: TELEGRAM_RICH_MESSAGE_MAX_MEDIA },
      (_, index) => ({
        id: `media-${index}`,
        media: { type: "photo", media: `attach://media-${index}` },
      }),
    )

    const result = await receiveRichPayload({
      rich_message: { blocks, media },
    })

    expect(result.message?.contentAttributes?.telegram?.richMessage).toEqual({
      blocks,
      media,
    })
  })

  test("extracts deterministic plain text from nested rich blocks and preserves safe metadata", async () => {
    const richMessage = {
      is_rtl: true,
      blocks: [
        {
          type: "heading",
          size: 2,
          text: ["Release ", { type: "bold", text: "notes" }],
        },
        {
          type: "details",
          summary: "More",
          blocks: [
            {
              type: "blockquote",
              blocks: [
                {
                  type: "paragraph",
                  text: [
                    {
                      type: "custom_emoji",
                      custom_emoji_id: "5368324170671202286",
                      alternative_text: "✨",
                    },
                    " shipped",
                  ],
                },
                {
                  type: "mathematical_expression",
                  expression: "x^2",
                },
              ],
            },
          ],
        },
        {
          type: "table",
          caption: "Stats",
          cells: [
            [
              { text: "One", align: "left", valign: "top" },
              {
                text: {
                  type: "date_time",
                  text: "Today",
                  unix_time: 1_765_440_000,
                  date_time_format: "yyyy-MM-dd",
                },
                align: "right",
                valign: "bottom",
              },
            ],
          ],
        },
        {
          type: "photo",
          photo: [
            {
              file_id: "photo-file",
              file_unique_id: "photo-unique",
              width: 640,
              height: 480,
              file_size: 1234,
            },
          ],
          caption: { text: "Photo", credit: "Ada" },
        },
      ],
    }

    const result = await receiveRichPayload({ rich_message: richMessage })

    expect(result.message.text).toBe(
      [
        "Release notes",
        "More",
        "✨ shipped",
        "x^2",
        "Stats",
        "One",
        "Today",
        "Photo",
        "Ada",
      ].join("\n"),
    )
    expect(result.message.contentAttributes).toEqual({
      telegram: {
        chatType: "private",
        richMessage: {
          isRtl: true,
          blocks: [
            richMessage.blocks[0],
            {
              ...richMessage.blocks[1],
              blocks: [
                {
                  type: "blockquote",
                  blocks: [
                    {
                      type: "paragraph",
                      text: [
                        {
                          type: "custom_emoji",
                          customEmojiId: "5368324170671202286",
                          alternativeText: "✨",
                        },
                        " shipped",
                      ],
                    },
                    richMessage.blocks[1]?.blocks?.[0]?.blocks?.[1],
                  ],
                },
              ],
            },
            {
              ...richMessage.blocks[2],
              cells: [
                [
                  richMessage.blocks[2]?.cells?.[0]?.[0],
                  {
                    text: {
                      type: "date_time",
                      text: "Today",
                      unixTime: 1_765_440_000,
                      dateTimeFormat: "yyyy-MM-dd",
                    },
                    align: "right",
                    valign: "bottom",
                  },
                ],
              ],
            },
            richMessage.blocks[3],
          ],
        },
      },
    })
  })

  test("preserves rich metadata when the deterministic fallback is empty", async () => {
    const result = await receiveRichPayload({
      rich_message: { blocks: [{ type: "divider" }] },
    })

    expect(result.message.text).toBe("")
    expect(result.message.contentAttributes).toEqual({
      telegram: {
        chatType: "private",
        richMessage: { blocks: [{ type: "divider" }] },
      },
    })
  })

  test.each([
    ["an unsafe protocol", "javascript:alert(1)"],
    ["a malformed URL", "https://"],
  ])("rejects rich-message links with %s", async (_label, url) => {
    const blocks = [
      {
        type: "paragraph",
        text: [{ type: "link", text: "Open", url }],
      },
    ]

    const safeResult = await receiveRichPayload({
      rich_message: {
        blocks: [
          {
            type: "paragraph",
            text: [
              { type: "link", text: "Open", url: "https://example.com/path" },
            ],
          },
        ],
      },
    })
    expect(safeResult.message?.text).toBe("Open")

    await expect(
      receiveRichPayload({ rich_message: { blocks } }),
    ).rejects.toThrow()
  })

  test.each([
    [
      "an entity beyond its text",
      { text: "abc", entities: [{ type: "bold", offset: 2, length: 2 }] },
    ],
    [
      "an entity that starts inside an astral code point",
      { text: "A😀B", entities: [{ type: "bold", offset: 2, length: 1 }] },
    ],
    [
      "an entity that ends inside an astral code point",
      { text: "A😀B", entities: [{ type: "bold", offset: 1, length: 1 }] },
    ],
    [
      "crossing entity ranges",
      {
        text: "abcd",
        entities: [
          { type: "bold", offset: 0, length: 3 },
          { type: "italic", offset: 2, length: 2 },
        ],
      },
    ],
    [
      "invalid non-formatting nesting",
      {
        text: "abcdef",
        entities: [
          { type: "mention", offset: 0, length: 6 },
          { type: "url", offset: 1, length: 4 },
        ],
      },
    ],
    [
      "an unsafe integer offset",
      {
        text: "abc",
        entities: [
          { type: "bold", offset: Number.MAX_SAFE_INTEGER + 1, length: 1 },
        ],
      },
    ],
    [
      "a custom emoji without its identifier",
      {
        text: "😀",
        entities: [{ type: "custom_emoji", offset: 0, length: 2 }],
      },
    ],
    [
      "a date-time entity without Unix time",
      { text: "2026", entities: [{ type: "date_time", offset: 0, length: 4 }] },
    ],
    [
      "caption entities without a caption",
      { caption_entities: [{ type: "bold", offset: 0, length: 1 }] },
    ],
    [
      "caption entities outside their caption",
      {
        caption: "abc",
        caption_entities: [{ type: "bold", offset: 3, length: 1 }],
      },
    ],
  ])("rejects %s", async (_label, message) => {
    await expect(receiveRichPayload(message)).rejects.toThrow()
  })

  test("rejects over-deep rich blocks without overflowing the stack", async () => {
    let block: Record<string, unknown> = { type: "paragraph", text: "leaf" }
    for (let depth = 0; depth < 10_000; depth += 1) {
      block = { type: "details", summary: "summary", blocks: [block] }
    }

    const error = await captureRejection({ rich_message: { blocks: [block] } })

    expect(error).not.toBeInstanceOf(RangeError)
  })

  test("rejects accessor-bearing rich metadata without invoking accessors", async () => {
    let accessorReads = 0
    const block = { type: "paragraph" } as Record<string, unknown>
    Object.defineProperty(block, "text", {
      enumerable: true,
      get: () => {
        accessorReads += 1
        return "unsafe"
      },
    })

    await expect(
      receiveRichPayload({ rich_message: { blocks: [block] } }),
    ).rejects.toThrow()
    expect(accessorReads).toBe(0)
  })

  test("rejects entity accessors before invoking them", async () => {
    let accessorReads = 0
    const entity = {
      type: "bold",
      offset: 0,
    } as Record<string, unknown>
    Object.defineProperty(entity, "length", {
      enumerable: true,
      get: () => {
        accessorReads += 1
        return 1
      },
    })

    await expect(
      receiveRichPayload({ text: "a", entities: [entity] }),
    ).rejects.toThrow()
    expect(accessorReads).toBe(0)
  })

  test("rejects a root proxy without invoking any proxy trap", async () => {
    let trapCalls = 0
    const target = createMessagePayload({ text: "safe" })
    const payload = new Proxy(target, {
      get: (proxyTarget, key, receiver) => {
        trapCalls += 1
        return Reflect.get(proxyTarget, key, receiver)
      },
      getOwnPropertyDescriptor: (proxyTarget, key) => {
        trapCalls += 1
        return Reflect.getOwnPropertyDescriptor(proxyTarget, key)
      },
      getPrototypeOf: (proxyTarget) => {
        trapCalls += 1
        return Reflect.getPrototypeOf(proxyTarget)
      },
      ownKeys: (proxyTarget) => {
        trapCalls += 1
        return Reflect.ownKeys(proxyTarget)
      },
    })

    await expect(receivePayload(payload)).rejects.toThrow()
    expect(trapCalls).toBe(0)
  })

  test("rejects a revoked proxy as a validation error", async () => {
    const revocable = Proxy.revocable(
      createMessagePayload({ text: "safe" }),
      {},
    )
    revocable.revoke()

    const error = await capturePayloadRejection(revocable.proxy)

    expect(error).not.toBeInstanceOf(TypeError)
  })

  test.each([
    [
      "symbol-bearing objects",
      () => {
        const value = { safe: true } as Record<PropertyKey, unknown>
        value[Symbol("unsafe")] = true
        return value
      },
    ],
    ["null-prototype objects", () => Object.create(null)],
    [
      "objects with inherited keys",
      () => Object.assign(Object.create({ inherited: true }), { own: true }),
    ],
    ["sparse arrays", () => new Array(2)],
    [
      "arrays with a custom prototype",
      () => Object.setPrototypeOf(["value"], { inherited: true }),
    ],
    [
      "array subclasses",
      () => {
        class UnsafeArray extends Array<unknown> {}
        return new UnsafeArray("value")
      },
    ],
    [
      "cyclic objects",
      () => {
        const value: Record<string, unknown> = {}
        value.self = value
        return value
      },
    ],
    [
      "repeated object identities",
      () => {
        const shared = { value: true }
        return [shared, shared]
      },
    ],
  ])("rejects %s anywhere in the inbound payload", async (_label, createUnsafe) => {
    await expect(
      receiveRichPayload({
        text: "safe",
        ignored_future_field: createUnsafe(),
      }),
    ).rejects.toThrow()
  })

  test.each([
    ["blocks", TELEGRAM_RICH_MESSAGE_MAX_BLOCKS],
    ["media", TELEGRAM_RICH_MESSAGE_MAX_MEDIA],
  ] as const)("rejects an oversized rich %s array before inspecting its elements", async (field, maximum) => {
    let trapCalls = 0
    const unsafeElement = new Proxy(
      { type: "divider" },
      {
        get: (target, key, receiver) => {
          trapCalls += 1
          return Reflect.get(target, key, receiver)
        },
        getOwnPropertyDescriptor: (target, key) => {
          trapCalls += 1
          return Reflect.getOwnPropertyDescriptor(target, key)
        },
        getPrototypeOf: (target) => {
          trapCalls += 1
          return Reflect.getPrototypeOf(target)
        },
        ownKeys: (target) => {
          trapCalls += 1
          return Reflect.ownKeys(target)
        },
      },
    )
    const values: unknown[] = Array.from({ length: maximum }, () =>
      field === "blocks"
        ? { type: "divider" }
        : {
            id: "safe-id",
            media: { type: "photo", media: "safe-file-id" },
          },
    )
    values.push(unsafeElement)

    await expect(
      receiveRichPayload({
        rich_message:
          field === "blocks"
            ? { blocks: values }
            : { html: "safe", media: values },
      }),
    ).rejects.toThrow()
    expect(trapCalls).toBe(0)
  })

  test("rejects an oversized generic array before schema traversal", async () => {
    const oversizedArray = new Array<null>(100_001).fill(null)

    await expect(
      receiveRichPayload({
        text: "safe",
        ignored_future_field: oversizedArray,
      }),
    ).rejects.toThrow()
  })

  test("rejects payloads that exceed the object-node budget", async () => {
    const tooManyObjects = Array.from({ length: 60_000 }, () => ({}))

    await expect(
      receiveRichPayload({
        text: "safe",
        ignored_future_field: tooManyObjects,
      }),
    ).rejects.toThrow()
  })

  test("rejects payloads that exceed the own-property budget", async () => {
    const tooManyProperties: Record<string, number> = {}
    for (let index = 0; index < 110_000; index += 1) {
      tooManyProperties[`property_${index}`] = index
    }

    await expect(
      receiveRichPayload({
        text: "safe",
        ignored_future_field: tooManyProperties,
      }),
    ).rejects.toThrow()
  })

  test("rejects payloads that exceed the aggregate string-work budget", async () => {
    const tooMuchStringWork = "😀".repeat(1_100_000)

    await expect(
      receiveRichPayload({
        text: "safe",
        ignored_future_field: tooMuchStringWork,
      }),
    ).rejects.toThrow()
  })

  test("rejects over-deep unknown payload data without overflowing the stack", async () => {
    let nested: Record<string, unknown> = { leaf: true }
    for (let depth = 0; depth < 100; depth += 1) {
      nested = { nested }
    }

    const error = await captureRejection({
      text: "safe",
      ignored_future_field: nested,
    })

    expect(error).not.toBeInstanceOf(RangeError)
  })
})
