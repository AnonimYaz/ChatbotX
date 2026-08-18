import { describe, expect, it } from "vitest"
import {
  type TelegramMessageEntity,
  telegramMessageBlockSchema,
  telegramMessageEntitySchema,
  telegramMessageOptionsSchema,
  telegramRichMessageSchema,
  validateTelegramEntityRanges,
} from "../src/telegram"

const entityCases = [
  ["mention", {}],
  ["hashtag", {}],
  ["cashtag", {}],
  ["bot_command", {}],
  ["url", {}],
  ["email", {}],
  ["phone_number", {}],
  ["bold", {}],
  ["italic", {}],
  ["underline", {}],
  ["strikethrough", {}],
  ["spoiler", {}],
  ["blockquote", {}],
  ["expandable_blockquote", {}],
  ["code", {}],
  ["pre", { language: "typescript" }],
  ["text_link", { url: "https://example.com" }],
  ["text_mention", { user: { id: 42, isBot: false, firstName: "User" } }],
  ["custom_emoji", { customEmojiId: "emoji-1" }],
  ["date_time", { unixTime: 1_700_000_000 }],
] as const

const boldEntity = { type: "bold" as const, offset: 0, length: 2 }

describe("Telegram rich-formatting contracts", () => {
  it("accepts every supported entity type", () => {
    for (const [type, fields] of entityCases) {
      const result = telegramMessageEntitySchema.safeParse({
        type,
        offset: 0,
        length: 1,
        ...fields,
      })
      expect(result.success, type).toBe(true)
    }
  })

  it("accepts optional pre and date_time fields", () => {
    expect(
      telegramMessageEntitySchema.safeParse({
        type: "pre",
        offset: 0,
        length: 1,
      }).success,
    ).toBe(true)
    expect(
      telegramMessageEntitySchema.safeParse({
        type: "date_time",
        offset: 0,
        length: 1,
        unixTime: 1_700_000_000,
        dateTimeFormat: "yyyy-MM-dd",
      }).success,
    ).toBe(true)
  })

  it("rejects specialized entities missing their required field", () => {
    const cases = [
      ["text_link", "url"],
      ["text_mention", "user"],
      ["custom_emoji", "customEmojiId"],
      ["date_time", "unixTime"],
    ] as const

    for (const [type, field] of cases) {
      const result = telegramMessageEntitySchema.safeParse({
        type,
        offset: 0,
        length: 1,
      })

      expect(result.success, `${type}.${field}`).toBe(false)
      if (!result.success) {
        expect(
          result.error.issues.some((issue) => issue.path[0] === field),
          `${type}.${field}`,
        ).toBe(true)
      }
    }
  })

  it("infers specialized fields as required and variants as exact", () => {
    // @ts-expect-error text_link entities require url
    const textLink: TelegramMessageEntity = {
      type: "text_link",
      offset: 0,
      length: 1,
    }
    // @ts-expect-error text_mention entities require user
    const textMention: TelegramMessageEntity = {
      type: "text_mention",
      offset: 0,
      length: 1,
    }
    // @ts-expect-error custom_emoji entities require customEmojiId
    const customEmoji: TelegramMessageEntity = {
      type: "custom_emoji",
      offset: 0,
      length: 1,
    }
    // @ts-expect-error date_time entities require unixTime
    const dateTime: TelegramMessageEntity = {
      type: "date_time",
      offset: 0,
      length: 1,
    }
    const boldWithUrl: TelegramMessageEntity = {
      ...boldEntity,
      // @ts-expect-error bold entities do not permit url
      url: "https://example.com",
    }

    expect([
      textLink,
      textMention,
      customEmoji,
      dateTime,
      boldWithUrl,
    ]).toHaveLength(5)
  })

  it("rejects a URL on bold entities", () => {
    expect(
      telegramMessageEntitySchema.safeParse({
        ...boldEntity,
        url: "https://example.com",
      }).success,
    ).toBe(false)
  })

  it("rejects specialized fields on bold entities", () => {
    for (const fields of [
      { user: { id: 42, isBot: false, firstName: "User" } },
      { customEmojiId: "emoji-1" },
      { unixTime: 1_700_000_000 },
    ]) {
      expect(
        telegramMessageEntitySchema.safeParse({
          ...boldEntity,
          ...fields,
        }).success,
      ).toBe(false)
    }
  })

  it("rejects language on non-pre entities", () => {
    expect(
      telegramMessageEntitySchema.safeParse({
        ...boldEntity,
        language: "typescript",
      }).success,
    ).toBe(false)
  })

  it("rejects dateTimeFormat on non-date_time entities", () => {
    expect(
      telegramMessageEntitySchema.safeParse({
        ...boldEntity,
        dateTimeFormat: "yyyy-MM-dd",
      }).success,
    ).toBe(false)
  })

  it("rejects negative and fractional entity offsets", () => {
    for (const offset of [-1, 0.5]) {
      expect(
        telegramMessageEntitySchema.safeParse({
          ...boldEntity,
          offset,
        }).success,
        String(offset),
      ).toBe(false)
    }
  })

  it("rejects negative, zero, and fractional entity lengths", () => {
    for (const length of [-1, 0, 0.5]) {
      expect(
        telegramMessageEntitySchema.safeParse({
          ...boldEntity,
          length,
        }).success,
        String(length),
      ).toBe(false)
    }
  })

  it("validates entity ranges in UTF-16 code units", () => {
    expect(
      validateTelegramEntityRanges("A😀B", [
        { ...boldEntity, offset: 1, length: 2 },
        { ...boldEntity, offset: 3, length: 1 },
      ]),
    ).toBe(true)
    expect(
      validateTelegramEntityRanges("A😀B", [
        { ...boldEntity, offset: 3, length: 2 },
      ]),
    ).toBe(false)
  })

  it("rejects entity ranges that overflow the text", () => {
    expect(
      validateTelegramEntityRanges("abc", [{ offset: 2, length: 2 }]),
    ).toBe(false)
  })

  it("preserves leading and trailing spaces in parsed blocks", () => {
    const block = telegramMessageBlockSchema.parse({
      text: " Hello ",
      entities: [],
    })

    expect(block.text).toBe(" Hello ")
  })

  it("validates entity offsets against untrimmed block text", () => {
    const result = telegramMessageBlockSchema.safeParse({
      text: "Hi ",
      entities: [{ ...boldEntity, offset: 2, length: 1 }],
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.text).toBe("Hi ")
    }
  })

  it("preserves leading and trailing spaces in HTML and Markdown", () => {
    expect(
      telegramRichMessageSchema.parse({ html: " <b>Hello</b> " }).html,
    ).toBe(" <b>Hello</b> ")
    expect(
      telegramRichMessageSchema.parse({ markdown: " **Hello** " }).markdown,
    ).toBe(" **Hello** ")
    expect(
      telegramMessageOptionsSchema.parse({ html: " <b>Hello</b> " }).html,
    ).toBe(" <b>Hello</b> ")
  })

  it("rejects whitespace-only message content", () => {
    expect(
      telegramMessageBlockSchema.safeParse({ text: "   ", entities: [] })
        .success,
    ).toBe(false)
    expect(telegramRichMessageSchema.safeParse({ html: "   " }).success).toBe(
      false,
    )
    expect(
      telegramRichMessageSchema.safeParse({ markdown: "   " }).success,
    ).toBe(false)
    expect(
      telegramMessageOptionsSchema.safeParse({ html: "   " }).success,
    ).toBe(false)
  })

  it("requires exactly one rich-message representation", () => {
    const blocks = [{ text: "Hello", entities: [boldEntity] }]
    for (const value of [
      { html: "<b>Hello</b>" },
      { markdown: "**Hello**" },
      { blocks },
    ]) {
      expect(telegramRichMessageSchema.safeParse(value).success).toBe(true)
    }
    expect(telegramRichMessageSchema.safeParse({}).success).toBe(false)
    expect(
      telegramRichMessageSchema.safeParse({
        html: "<b>Hello</b>",
        markdown: "**Hello**",
      }).success,
    ).toBe(false)
  })

  it("rejects HTML message options combined with entities", () => {
    expect(
      telegramMessageOptionsSchema.safeParse({
        html: "<b>Hello</b>",
        entities: [boldEntity],
      }).success,
    ).toBe(false)
  })
})
