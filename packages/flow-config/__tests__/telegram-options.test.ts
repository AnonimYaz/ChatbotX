import { describe, expect, it } from "vitest"
import {
  telegramButtonAppearanceSchema,
  telegramCaptionOptionsSchema,
  telegramDraftSequenceSchema,
  telegramLinkPreviewOptionsSchema,
  telegramMessageOptionsSchema,
} from "../src/telegram"

const validEntities = [
  {
    type: "bold" as const,
    offset: 0,
    length: 5,
  },
]

const validRichMessage = {
  blocks: [
    {
      type: "paragraph" as const,
      text: "Final answer",
    },
  ],
}

const validDraftUpdate = {
  blocks: [
    {
      type: "thinking" as const,
      text: "Preparing the answer",
    },
  ],
}

const validDraftSequence = {
  draftId: 42,
  intervalMs: 250,
  updates: [validDraftUpdate],
}

const astralEmoji = "😀"

const makeDraftUpdates = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    html: `<b>Draft ${index + 1}</b>`,
  }))

const makeDraftSequence = (overrides: Record<string, unknown> = {}) => ({
  draftId: 1,
  intervalMs: 0,
  updates: [validDraftUpdate],
  ...overrides,
})

describe("telegramMessageOptionsSchema", () => {
  it("round-trips the full persisted camelCase options shape", () => {
    const input = {
      richMessage: validRichMessage,
      caption: {
        entities: validEntities,
        hasSpoiler: true,
        showCaptionAboveMedia: true,
      },
      linkPreviewOptions: {
        isDisabled: false,
        url: "https://example.com/article",
        preferSmallMedia: true,
        showAboveText: true,
      },
      messageEffectId: "  effect-42  ",
      disableNotification: true,
      protectContent: true,
      keyboardMode: "inline",
      draftSequence: validDraftSequence,
    }

    expect(telegramMessageOptionsSchema.parse(input)).toEqual(input)
  })

  it.each([
    ["html and entities", { html: "<b>Hello</b>", entities: validEntities }],
    [
      "html and richMessage",
      { html: "<b>Hello</b>", richMessage: validRichMessage },
    ],
    [
      "entities and richMessage",
      { entities: validEntities, richMessage: validRichMessage },
    ],
  ])("rejects conflicting main representations: %s", (_label, input) => {
    expect(telegramMessageOptionsSchema.safeParse(input).success).toBe(false)
  })

  it("allows media-only settings without a main representation", () => {
    const input = {
      caption: {
        hasSpoiler: true,
        showCaptionAboveMedia: true,
      },
      linkPreviewOptions: {
        isDisabled: true,
      },
      messageEffectId: "media-effect",
      disableNotification: true,
      protectContent: true,
      keyboardMode: "reply",
    }

    expect(telegramMessageOptionsSchema.parse(input)).toEqual(input)
  })

  it.each([
    {},
    { html: "<b>Legacy HTML</b>" },
    { entities: validEntities },
  ])("continues to parse the legacy shape %#", (input) => {
    expect(telegramMessageOptionsSchema.parse(input)).toEqual(input)
  })

  it("accepts a final rich message without draft updates", () => {
    const input = { richMessage: validRichMessage }

    expect(telegramMessageOptionsSchema.parse(input)).toEqual(input)
  })

  it("accepts valid rich draft updates with a final rich message", () => {
    const input = {
      richMessage: validRichMessage,
      draftSequence: validDraftSequence,
    }

    expect(telegramMessageOptionsSchema.parse(input)).toEqual(input)
  })

  it.each([
    ["no final representation", { draftSequence: validDraftSequence }],
    [
      "an HTML final representation",
      { html: "<b>Final</b>", draftSequence: validDraftSequence },
    ],
    [
      "an entity final representation",
      { entities: validEntities, draftSequence: validDraftSequence },
    ],
  ])("rejects draft updates with %s", (_label, input) => {
    expect(telegramMessageOptionsSchema.safeParse(input).success).toBe(false)
  })

  it.each([
    "inline",
    "reply",
  ])("accepts the %s keyboard mode", (keyboardMode) => {
    const input = { keyboardMode }

    expect(telegramMessageOptionsSchema.parse(input)).toEqual(input)
  })

  it("rejects an unsupported keyboard mode", () => {
    expect(
      telegramMessageOptionsSchema.safeParse({ keyboardMode: "remove" })
        .success,
    ).toBe(false)
  })

  it.each([
    ["an unknown key", { unknownKey: true }],
    ["snake_case message_effect_id", { message_effect_id: "effect-42" }],
  ])("rejects %s", (_label, input) => {
    expect(telegramMessageOptionsSchema.safeParse(input).success).toBe(false)
  })

  it.each([
    "x",
    "x".repeat(256),
    "  effect-id  ",
  ])("preserves a valid message effect ID (%s)", (messageEffectId) => {
    const input = { messageEffectId }

    expect(telegramMessageOptionsSchema.parse(input)).toEqual(input)
  })

  it.each([
    "",
    " ",
    "\t\n",
  ])("rejects a blank message effect ID %#", (messageEffectId) => {
    expect(
      telegramMessageOptionsSchema.safeParse({ messageEffectId }).success,
    ).toBe(false)
  })

  it("rejects a 257-character message effect ID", () => {
    expect(
      telegramMessageOptionsSchema.safeParse({
        messageEffectId: "x".repeat(257),
      }).success,
    ).toBe(false)
  })

  it("accepts 256 astral emoji code points in a message effect ID", () => {
    const input = { messageEffectId: astralEmoji.repeat(256) }

    expect(telegramMessageOptionsSchema.parse(input)).toEqual(input)
  })

  it("rejects 257 astral emoji code points in a message effect ID", () => {
    expect(
      telegramMessageOptionsSchema.safeParse({
        messageEffectId: astralEmoji.repeat(257),
      }).success,
    ).toBe(false)
  })
})

describe("telegramCaptionOptionsSchema", () => {
  it("round-trips HTML caption media settings", () => {
    const input = {
      html: "<b>Caption</b>",
      hasSpoiler: true,
      showCaptionAboveMedia: true,
    }

    expect(telegramCaptionOptionsSchema.parse(input)).toEqual(input)
  })

  it("accepts entity captions", () => {
    const input = {
      entities: validEntities,
      hasSpoiler: false,
      showCaptionAboveMedia: false,
    }

    expect(telegramCaptionOptionsSchema.parse(input)).toEqual(input)
  })

  it("allows caption media settings without a text representation", () => {
    const input = {
      hasSpoiler: true,
      showCaptionAboveMedia: false,
    }

    expect(telegramCaptionOptionsSchema.parse(input)).toEqual(input)
  })

  it("rejects combining caption HTML with entities", () => {
    expect(
      telegramCaptionOptionsSchema.safeParse({
        html: "<b>Caption</b>",
        entities: validEntities,
      }).success,
    ).toBe(false)
  })

  it.each([
    ["an unknown key", { unknownKey: true }],
    ["snake_case has_spoiler", { has_spoiler: true }],
  ])("rejects %s", (_label, input) => {
    expect(telegramCaptionOptionsSchema.safeParse(input).success).toBe(false)
  })
})

describe("telegramLinkPreviewOptionsSchema", () => {
  it("round-trips all persisted link-preview settings", () => {
    const input = {
      isDisabled: false,
      url: "https://example.com/preview",
      preferLargeMedia: true,
      showAboveText: true,
    }

    expect(telegramLinkPreviewOptionsSchema.parse(input)).toEqual(input)
  })

  it.each([
    "http://example.com/preview",
    "https://example.com/preview",
  ])("accepts the preview URL %s", (url) => {
    expect(telegramLinkPreviewOptionsSchema.parse({ url })).toEqual({ url })
  })

  it.each([
    "not a url",
    "example.com",
    "//example.com",
    "tg://resolve?domain=chatbotx",
    "javascript:alert(1)",
    "data:text/plain,preview",
    "file:///tmp/preview",
  ])("rejects the preview URL %s", (url) => {
    expect(telegramLinkPreviewOptionsSchema.safeParse({ url }).success).toBe(
      false,
    )
  })

  it("rejects simultaneous small- and large-media preferences", () => {
    expect(
      telegramLinkPreviewOptionsSchema.safeParse({
        preferSmallMedia: true,
        preferLargeMedia: true,
      }).success,
    ).toBe(false)
  })

  it.each([
    ["an unknown key", { unknownKey: true }],
    ["snake_case show_above_text", { show_above_text: true }],
  ])("rejects %s", (_label, input) => {
    expect(telegramLinkPreviewOptionsSchema.safeParse(input).success).toBe(
      false,
    )
  })
})

describe("telegramButtonAppearanceSchema", () => {
  it("keeps an empty appearance valid for backward compatibility", () => {
    expect(telegramButtonAppearanceSchema.parse({})).toEqual({})
  })

  it.each([
    "primary",
    "success",
    "danger",
  ])("accepts the %s button style", (style) => {
    expect(telegramButtonAppearanceSchema.parse({ style })).toEqual({ style })
  })

  it("rejects an unsupported button style", () => {
    expect(
      telegramButtonAppearanceSchema.safeParse({ style: "warning" }).success,
    ).toBe(false)
  })

  it.each([
    ["an unknown key", { unknownKey: true }],
    [
      "snake_case icon_custom_emoji_id",
      { icon_custom_emoji_id: "custom-emoji-id" },
    ],
  ])("rejects %s", (_label, input) => {
    expect(telegramButtonAppearanceSchema.safeParse(input).success).toBe(false)
  })

  it.each([
    "x",
    "x".repeat(256),
    "  custom-emoji-id  ",
  ])("preserves a valid custom emoji ID (%s)", (iconCustomEmojiId) => {
    const input = { iconCustomEmojiId }

    expect(telegramButtonAppearanceSchema.parse(input)).toEqual(input)
  })

  it.each([
    "",
    " ",
    "\t\n",
  ])("rejects a blank custom emoji ID %#", (iconCustomEmojiId) => {
    expect(
      telegramButtonAppearanceSchema.safeParse({ iconCustomEmojiId }).success,
    ).toBe(false)
  })

  it("rejects a 257-character custom emoji ID", () => {
    expect(
      telegramButtonAppearanceSchema.safeParse({
        iconCustomEmojiId: "x".repeat(257),
      }).success,
    ).toBe(false)
  })

  it("accepts 256 astral emoji code points in a custom emoji ID", () => {
    const input = { iconCustomEmojiId: astralEmoji.repeat(256) }

    expect(telegramButtonAppearanceSchema.parse(input)).toEqual(input)
  })

  it("rejects 257 astral emoji code points in a custom emoji ID", () => {
    expect(
      telegramButtonAppearanceSchema.safeParse({
        iconCustomEmojiId: astralEmoji.repeat(257),
      }).success,
    ).toBe(false)
  })
})

describe("telegramDraftSequenceSchema", () => {
  it("accepts a sequence with only the required updates", () => {
    const input = { updates: [validDraftUpdate] }

    expect(telegramDraftSequenceSchema.parse(input)).toEqual(input)
  })

  it.each([1, 2 ** 31 - 1])("accepts the draft ID boundary %s", (draftId) => {
    const input = makeDraftSequence({ draftId })

    expect(telegramDraftSequenceSchema.parse(input)).toEqual(input)
  })

  it.each([-1, 0, 2 ** 31, 1.5])("rejects the draft ID %s", (draftId) => {
    expect(
      telegramDraftSequenceSchema.safeParse(makeDraftSequence({ draftId }))
        .success,
    ).toBe(false)
  })

  it.each([
    ["an unknown key", makeDraftSequence({ unknownKey: true })],
    ["snake_case draft_id", makeDraftSequence({ draft_id: 2 })],
  ])("rejects %s", (_label, input) => {
    expect(telegramDraftSequenceSchema.safeParse(input).success).toBe(false)
  })

  it.each([
    0, 2000,
  ])("accepts the draft interval boundary %s ms", (intervalMs) => {
    const input = makeDraftSequence({ intervalMs })

    expect(telegramDraftSequenceSchema.parse(input)).toEqual(input)
  })

  it.each([-1, 2001, 0.5])("rejects the draft interval %s ms", (intervalMs) => {
    expect(
      telegramDraftSequenceSchema.safeParse(makeDraftSequence({ intervalMs }))
        .success,
    ).toBe(false)
  })

  it.each([1, 10])("accepts exactly %s draft update(s)", (count) => {
    const input = makeDraftSequence({ updates: makeDraftUpdates(count) })

    expect(telegramDraftSequenceSchema.parse(input)).toEqual(input)
  })

  it.each([0, 11])("rejects exactly %s draft update(s)", (count) => {
    expect(
      telegramDraftSequenceSchema.safeParse(
        makeDraftSequence({ updates: makeDraftUpdates(count) }),
      ).success,
    ).toBe(false)
  })

  it("rejects an update that is not a Telegram rich draft message", () => {
    expect(
      telegramDraftSequenceSchema.safeParse(
        makeDraftSequence({ updates: [{}] }),
      ).success,
    ).toBe(false)
  })
})
