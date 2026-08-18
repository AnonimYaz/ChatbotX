import { describe, expect, test } from "vitest"
import { receiveMessage } from "../src/handlers/message/incoming-message"

const ctx = {
  auth: {
    secretText: "telegram-token",
  },
} as never

const receiveRichPayload = (message: Record<string, unknown>) =>
  receiveMessage({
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
          },
          chat: {
            id: 100,
            type: "private",
          },
          date: 1_765_440_000,
          ...message,
        },
      },
    },
  })

const captureRejection = async (message: Record<string, unknown>) => {
  try {
    await receiveRichPayload(message)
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

  test("preserves caption entities and media spoiler metadata", async () => {
    const result = await receiveRichPayload({
      chat: {
        id: -100_123,
        type: "supergroup",
      },
      caption: "A😀B",
      caption_entities: [{ type: "italic", offset: 1, length: 2 }],
      has_media_spoiler: true,
    })

    expect(result.message.contentAttributes).toEqual({
      telegram: {
        chatType: "supergroup",
        hasMediaSpoiler: true,
        caption: {
          text: "A😀B",
          entities: [{ type: "italic", offset: 1, length: 2 }],
        },
      },
    })
    expect(result.message.text).toBe("A😀B")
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
})
