import { describe, expect, it } from "vitest"
import {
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

  it("validates entity ranges in UTF-16 code units", () => {
    expect(
      validateTelegramEntityRanges("A😀B", [
        { ...boldEntity, offset: 1, length: 2 },
      ]),
    ).toBe(true)
    expect(
      validateTelegramEntityRanges("A😀B", [
        { ...boldEntity, offset: 3, length: 2 },
      ]),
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
