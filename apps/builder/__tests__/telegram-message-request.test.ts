// @vitest-environment node

import { describe, expect, test } from "vitest"
import { createMessageRequest } from "../src/features/messages/schema/mutation"

const fallbackText = "Hello 😀 from Telegram"
const validRichMessage = {
  blocks: [
    {
      type: "paragraph" as const,
      text: ["Hello ", { type: "bold", text: "from Telegram" }],
    },
  ],
}

const validTelegramOptions = {
  richMessage: validRichMessage,
  caption: {
    text: "Photo caption",
    entities: [{ type: "bold" as const, offset: 0, length: 5 }],
    hasSpoiler: true,
    showCaptionAboveMedia: true,
  },
  linkPreviewOptions: {
    url: "https://example.com/article",
    preferLargeMedia: true,
    showAboveText: true,
  },
  messageEffectId: "effect-42",
  disableNotification: true,
  protectContent: true,
  keyboardMode: "inline" as const,
  draftSequence: {
    draftId: 42,
    intervalMs: 250,
    updates: [
      {
        blocks: [
          {
            type: "thinking" as const,
            text: "Preparing",
          },
        ],
      },
    ],
  },
}

describe("createMessageRequest Telegram options", () => {
  test("returns canonical Telegram options paired with required plain fallback text", () => {
    const parsed = createMessageRequest.parse({
      text: fallbackText,
      telegram: validTelegramOptions,
      channel: "telegram",
      contentAttributes: {
        attackerControlled: true,
      },
    })

    expect(parsed).toEqual({
      text: fallbackText,
      telegram: validTelegramOptions,
    })
    expect(parsed).not.toHaveProperty("channel")
    expect(parsed).not.toHaveProperty("contentAttributes")
  })

  test("preserves conventional HTML source alongside its plain fallback", () => {
    expect(
      createMessageRequest.parse({
        text: "Bold fallback",
        telegram: {
          html: "<b>Bold fallback</b>",
        },
      }),
    ).toEqual({
      text: "Bold fallback",
      telegram: {
        html: "<b>Bold fallback</b>",
      },
    })
  })

  test("rejects formatted Telegram source without plain fallback text", () => {
    const file = new File(["image"], "photo.png", { type: "image/png" })

    expect(
      createMessageRequest.safeParse({
        files: [file],
        telegram: {
          richMessage: validRichMessage,
        },
      }).success,
    ).toBe(false)
  })

  test.each([
    ["unknown option keys", { unknownKey: true }],
    ["blank message effect IDs", { messageEffectId: "   " }],
    [
      "unsafe link preview URLs",
      { linkPreviewOptions: { url: "javascript:alert(1)" } },
    ],
    [
      "malformed custom emoji entity IDs",
      {
        entities: [
          {
            type: "custom_emoji",
            offset: 0,
            length: 1,
            customEmojiId: "0",
          },
        ],
      },
    ],
    [
      "unknown Rich Message blocks",
      { richMessage: { blocks: [{ type: "not_a_real_block", text: "x" }] } },
    ],
    [
      "drafts without a final Rich Message",
      {
        draftSequence: {
          updates: [{ html: "<b>Preparing</b>" }],
        },
      },
    ],
  ])("rejects %s", (_label, telegram) => {
    expect(
      createMessageRequest.safeParse({
        text: fallbackText,
        telegram,
      }).success,
    ).toBe(false)
  })

  test("rejects sparse and proxy-like entity JSON through the shared strict schema", () => {
    const sparseEntities = new Array(1)
    const proxyEntities = new Proxy([{ type: "bold", offset: 0, length: 5 }], {
      getPrototypeOf() {
        throw new Error("hostile prototype trap")
      },
    })

    for (const entities of [sparseEntities, proxyEntities]) {
      const result = createMessageRequest.safeParse({
        text: fallbackText,
        telegram: { entities },
      })

      expect(result.success).toBe(false)
    }
  })
})
