import { describe, expect, it } from "vitest"
import {
  TELEGRAM_RICH_MESSAGE_MAX_BLOCKS,
  TELEGRAM_RICH_MESSAGE_MAX_MEDIA,
  TELEGRAM_RICH_MESSAGE_MAX_MEDIA_ID_LENGTH,
  TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH,
  TELEGRAM_RICH_MESSAGE_MAX_TABLE_COLUMNS,
  TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS,
  telegramDraftInputRichBlockSchema,
  telegramFinalInputRichBlockSchema,
  telegramIncomingRichBlockSchema,
  telegramInputRichBlockSchema,
  telegramInputRichMessageMediaSchema,
  telegramMessageBlockSchema,
  telegramMessageEntitySchema,
  telegramMessageEntityTypes,
  telegramMessageOptionsSchema,
  telegramRichBlockTypes,
  telegramRichDraftMessageSchema,
  telegramRichMessageSchema,
  telegramRichTextSchema,
  telegramUserSchema,
  validateTelegramEntityNesting,
  validateTelegramEntityRanges,
} from "../src/telegram"

const RAW_JSON_MAX_DEPTH = 64
const RAW_JSON_MAX_NODES = 50_000
const RAW_JSON_MAX_PROPERTIES = 100_000
const RAW_JSON_MAX_STRING_CODE_POINTS = 1_000_000
const MESSAGE_TEXT_MAX_UTF16_CODE_UNITS = 4096
const MESSAGE_MAX_ENTITIES = 4096
const URL_MAX_LENGTH = 2048
const arrayIndexPropertyPattern = /^(?:0|[1-9][0-9]*)$/
const realisticCustomEmojiId = "5368324170671202286"
const rawTelegramUser = { id: 42, is_bot: false, first_name: "Alice" }
const richTextCases = [
  [
    "bold",
    { type: "bold", text: "important" },
    { type: "bold", text: "important", extra: true },
  ],
  ["italic", { type: "italic", text: ["one", " two"] }, { type: "italic" }],
  [
    "underline",
    { type: "underline", text: { type: "bold", text: "nested" } },
    { type: "underline", text: 1 },
  ],
  [
    "strikethrough",
    { type: "strikethrough", text: "removed" },
    { type: "strike", text: "removed" },
  ],
  [
    "spoiler",
    { type: "spoiler", text: "secret" },
    { type: "spoiler", text: null },
  ],
  [
    "date_time",
    {
      type: "date_time",
      text: "now",
      unix_time: 1_787_054_400,
      date_time_format: "wDT",
    },
    {
      type: "date_time",
      text: "now",
      unix_time: 1_787_054_400,
      date_time_format: "dd MMM yyyy HH:mm",
    },
  ],
  [
    "text_mention",
    { type: "text_mention", text: "Alice", user: rawTelegramUser },
    { type: "text_mention", text: "Alice", user: 42 },
  ],
  [
    "subscript",
    { type: "subscript", text: "2" },
    { type: "subscript", value: "2" },
  ],
  [
    "superscript",
    { type: "superscript", text: "2" },
    { type: "superscript", text: { type: "unknown", text: "2" } },
  ],
  [
    "marked",
    { type: "marked", text: "highlighted" },
    { type: "marked", text: "highlighted", color: "yellow" },
  ],
  ["code", { type: "code", text: "const x = 1" }, { type: "code", text: 42 }],
  [
    "custom_emoji",
    {
      type: "custom_emoji",
      custom_emoji_id: realisticCustomEmojiId,
      alternative_text: "🙂",
    },
    {
      type: "custom_emoji",
      customEmojiId: realisticCustomEmojiId,
      alternativeText: "🙂",
    },
  ],
  [
    "mathematical_expression",
    { type: "mathematical_expression", expression: "x^2+y^2=z^2" },
    { type: "mathematical_expression", text: "x^2" },
  ],
  [
    "url",
    { type: "url", text: "Example", url: "https://example.com" },
    { type: "url", text: "Example", url: 123 },
  ],
  [
    "email_address",
    {
      type: "email_address",
      text: "a@example.com",
      email_address: "a@example.com",
    },
    {
      type: "email_address",
      text: "a@example.com",
      emailAddress: "a@example.com",
    },
  ],
  [
    "phone_number",
    {
      type: "phone_number",
      text: "+1 202 555 0123",
      phone_number: "+120****0123",
    },
    { type: "phone_number", text: "+1", phone_number: 12_025_550_123 },
  ],
  [
    "bank_card_number",
    {
      type: "bank_card_number",
      text: "4242",
      bank_card_number: "4242424242424242",
    },
    { type: "bank_card_number", text: "4242", bank_card_number: 4242 },
  ],
  [
    "mention",
    { type: "mention", text: "@alice", username: "alice" },
    { type: "mention", text: "@alice" },
  ],
  [
    "hashtag",
    { type: "hashtag", text: "#bots", hashtag: "bots" },
    { type: "hashtag", text: "#bots" },
  ],
  [
    "cashtag",
    { type: "cashtag", text: "$USD", cashtag: "USD" },
    { type: "cashtag", text: "$USD", cashtag: 1 },
  ],
  [
    "bot_command",
    { type: "bot_command", text: "/start", bot_command: "/start" },
    { type: "bot_command", text: "/start", botCommand: "/start" },
  ],
  [
    "anchor",
    { type: "anchor", name: "details" },
    { type: "anchor", name: "details", text: "Details" },
  ],
  [
    "anchor_link",
    { type: "anchor_link", text: "Back to top", anchor_name: "" },
    { type: "anchor_link", text: "Details", anchorName: "details" },
  ],
  [
    "reference",
    { type: "reference", text: "1", name: "footnote-1" },
    { type: "reference", text: "1" },
  ],
  [
    "reference_link",
    {
      type: "reference_link",
      text: "See note 1",
      reference_name: "footnote-1",
    },
    { type: "reference_link", text: "See note 1", referenceName: "footnote-1" },
  ],
] as const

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
  ["custom_emoji", { customEmojiId: realisticCustomEmojiId }],
  ["date_time", { unixTime: 1_700_000_000 }],
] as const

const boldEntity = { type: "bold" as const, offset: 0, length: 2 }

const paragraphBlock = (text: unknown = "Hello") => ({
  type: "paragraph" as const,
  text,
})

const detailsBlock = (blocks: unknown[]) => ({
  type: "details" as const,
  summary: "S",
  blocks,
})

const nestBlockInDetails = (block: unknown, depth: number): unknown => {
  let nestedBlock = block

  for (let level = 1; level < depth; level += 1) {
    nestedBlock = detailsBlock([nestedBlock])
  }

  return nestedBlock
}

const nestedDetailsBlock = (depth: number): unknown =>
  nestBlockInDetails(paragraphBlock(), depth)

const paragraphWithRichTextDepth = (depth: number) => {
  let text: unknown = "Hello"

  for (let level = 1; level < depth; level += 1) {
    text = { type: "bold", text }
  }

  return paragraphBlock(text)
}

const paragraphWithTextMentionDepth = (depth: number) => {
  let text: unknown = {
    type: "text_mention",
    text: "Hello",
    user: { id: 42, is_bot: false, first_name: "Ada" },
  }

  for (let level = 2; level < depth; level += 1) {
    text = { type: "bold", text }
  }

  return paragraphBlock(text)
}

const nestedProviderMetadata = (depth: number): unknown => {
  let metadata: unknown = {
    endpoint: "https://cdn.example.com",
    name: "example-cdn",
  }

  for (let level = 0; level < depth; level += 1) {
    metadata = { provider: metadata }
  }

  return metadata
}

const jsonValueAtDepth = (depth: number): unknown => {
  let value: unknown = "leaf"

  for (let level = 0; level < depth; level += 1) {
    value = { child: value }
  }

  return value
}

const mediaItem = (
  id: string,
  type = "photo",
  media = "https://example.com/photo.jpg",
) => ({ id, media: { type, media } })

const makeBlockEntities = (count: number) =>
  Array.from({ length: count }, () => ({ ...boldEntity, length: 1 }))

const withCustomArrayPrototype = <Item>(items: Item[]): Item[] => {
  Object.setPrototypeOf(items, Object.create(Array.prototype))
  return items
}

const nestedRichTextWrapper = (depth: number): unknown => {
  let value: unknown = "leaf"

  for (let level = 0; level < depth; level += 1) {
    value = { type: "bold", text: value }
  }

  return value
}

const nestedRichTextArray = (depth: number): unknown => {
  let value: unknown = "leaf"

  for (let level = 0; level < depth; level += 1) {
    value = [value]
  }

  return value
}

const throwAfterFirstIndexedRead = <Item>(items: Item[]): Item[] => {
  const indexedReads = new Map<PropertyKey, number>()

  return new Proxy(items, {
    get: (target, property, receiver) => {
      if (
        typeof property === "string" &&
        arrayIndexPropertyPattern.test(property)
      ) {
        const reads = (indexedReads.get(property) ?? 0) + 1
        indexedReads.set(property, reads)
        if (reads > 1) {
          throw new Error(`index ${property} was read after initial inspection`)
        }
      }
      return Reflect.get(target, property, receiver)
    },
  })
}

describe("Telegram RichText formatting primitives", () => {
  it("covers each official RichText discriminator exactly once", () => {
    expect(richTextCases.map(([type]) => type)).toEqual([
      "bold",
      "italic",
      "underline",
      "strikethrough",
      "spoiler",
      "date_time",
      "text_mention",
      "subscript",
      "superscript",
      "marked",
      "code",
      "custom_emoji",
      "mathematical_expression",
      "url",
      "email_address",
      "phone_number",
      "bank_card_number",
      "mention",
      "hashtag",
      "cashtag",
      "bot_command",
      "anchor",
      "anchor_link",
      "reference",
      "reference_link",
    ])
  })

  it("preserves strings, non-empty arrays, and all 25 official objects", () => {
    const values = [
      "",
      "  preserved whitespace  ",
      ["plain", { type: "bold", text: "formatted" }],
      ...richTextCases.map(([, valid]) => valid),
    ]

    for (const value of values) {
      expect(telegramRichTextSchema.parse(value)).toEqual(value)
    }
  })

  it("rejects the invalid fixture for every official RichText object", () => {
    expect(richTextCases).toHaveLength(25)
    for (const [type, , invalid] of richTextCases) {
      expect(telegramRichTextSchema.safeParse(invalid).success, type).toBe(
        false,
      )
    }
  })

  it("rejects unknown keys on every official RichText object", () => {
    for (const [type, valid] of richTextCases) {
      expect(
        telegramRichTextSchema.safeParse({ ...valid, unexpected: true })
          .success,
        type,
      ).toBe(false)
    }
  })

  it("strictly canonicalizes raw text_mention users", () => {
    const source = {
      type: "text_mention",
      text: "Alice",
      user: { ...rawTelegramUser, username: "alice" },
    }
    const parsed = telegramRichTextSchema.parse(source)

    expect(parsed).toEqual(source)
    expect(parsed).not.toBe(source)
    expect((parsed as { user: unknown }).user).not.toBe(source.user)
    expect(
      telegramRichTextSchema.safeParse({
        ...source,
        user: { ...source.user, unexpected: true },
      }).success,
    ).toBe(false)
  })

  it("reuses the approved Telegram User value constraints for raw text mentions", () => {
    const mention = (user: Record<string, unknown>) => ({
      type: "text_mention",
      text: "User",
      user,
    })

    for (const id of [1, 2 ** 52 - 1]) {
      expect(
        telegramRichTextSchema.safeParse(
          mention({ id, is_bot: false, first_name: " User " }),
        ).success,
        String(id),
      ).toBe(true)
    }

    for (const user of [
      { id: 0, is_bot: false, first_name: "User" },
      { id: -1, is_bot: false, first_name: "User" },
      { id: 2 ** 52, is_bot: false, first_name: "User" },
      { id: 1, is_bot: false, first_name: "   " },
      { id: 1, is_bot: false, first_name: "User", username: "   " },
    ]) {
      expect(telegramRichTextSchema.safeParse(mention(user)).success).toBe(
        false,
      )
    }
  })

  it("accepts true and rejects false for raw User True-only fields", () => {
    const mention = (field: string, value: boolean) => ({
      type: "text_mention",
      text: "User",
      user: {
        id: 42,
        is_bot: false,
        first_name: "User",
        [field]: value,
      },
    })

    for (const field of [
      "is_premium",
      "added_to_attachment_menu",
      "can_connect_to_business",
      "has_main_web_app",
    ]) {
      expect(
        telegramRichTextSchema.safeParse(mention(field, true)).success,
        `${field}=true`,
      ).toBe(true)
      expect(
        telegramRichTextSchema.safeParse(mention(field, false)).success,
        `${field}=false`,
      ).toBe(false)
    }
  })

  it("allows and enforces every official object in its documented contexts", () => {
    const contexts = {
      incoming: (text: unknown) => telegramRichTextSchema.safeParse(text),
      final: (text: unknown) =>
        telegramRichMessageSchema.safeParse({ blocks: [paragraphBlock(text)] }),
      draft: (text: unknown) =>
        telegramRichDraftMessageSchema.safeParse({
          blocks: [paragraphBlock(text)],
        }),
    } as const

    for (const [type, valid, invalid] of richTextCases) {
      for (const [context, parse] of Object.entries(contexts)) {
        expect(parse(valid).success, `${type} valid in ${context}`).toBe(true)
        expect(parse(invalid).success, `${type} invalid in ${context}`).toBe(
          false,
        )
      }
    }
  })

  it("keeps the standalone RichBlock boundary forward-compatible", () => {
    const block = {
      type: "paragraph",
      text: { type: "bold", text: "future-compatible", extra: true },
    }

    expect(telegramInputRichBlockSchema.parse(block)).toEqual(block)
  })

  it("does not invent scalar constraints absent from the RichText contract", () => {
    expect(
      telegramRichTextSchema.safeParse({
        type: "custom_emoji",
        custom_emoji_id: "",
        alternative_text: "",
      }).success,
    ).toBe(true)
    expect(
      telegramRichTextSchema.safeParse({ type: "url", text: "label", url: "" })
        .success,
    ).toBe(true)
    expect(
      telegramRichTextSchema.safeParse({
        type: "date_time",
        text: "later",
        unix_time: 2 ** 53,
        date_time_format: "",
      }).success,
    ).toBe(true)
  })

  it("enforces the official date_time_format grammar including empty", () => {
    const base = { type: "date_time", text: "now", unix_time: 0 }
    for (const date_time_format of ["", "r", "w", "D", "T", "wdt", "wDT"]) {
      expect(
        telegramRichTextSchema.safeParse({ ...base, date_time_format }).success,
        JSON.stringify(date_time_format),
      ).toBe(true)
    }
    for (const date_time_format of [
      "R",
      "rw",
      "dw",
      "tt",
      "date",
      "dd MMM yyyy HH:mm",
    ]) {
      expect(
        telegramRichTextSchema.safeParse({ ...base, date_time_format }).success,
        date_time_format,
      ).toBe(false)
    }
  })

  it("canonicalizes wrapper proxies from one coherent key and descriptor snapshot", () => {
    let ordinaryReads = 0
    let ownKeysCalls = 0
    const descriptorReads = new Map<PropertyKey, number>()
    let poisoned = false
    const source = new Proxy(
      { type: "source", text: "source" },
      {
        get: (target, property, receiver) => {
          ordinaryReads += 1
          if (poisoned) {
            throw new Error("ordinary wrapper reads are poisoned")
          }
          return Reflect.get(target, property, receiver)
        },
        getOwnPropertyDescriptor: (_target, property) => {
          const reads = (descriptorReads.get(property) ?? 0) + 1
          descriptorReads.set(property, reads)
          if (reads > 1) {
            return {
              configurable: true,
              enumerable: true,
              get: () => "poisoned",
            }
          }
          if (property === "type") {
            return {
              configurable: true,
              enumerable: true,
              value: "bold",
              writable: true,
            }
          }
          if (property === "text") {
            return {
              configurable: true,
              enumerable: true,
              value: "captured",
              writable: true,
            }
          }
        },
        ownKeys: () => {
          ownKeysCalls += 1
          return ownKeysCalls === 1 ? ["type", "text"] : ["poisoned"]
        },
      },
    )

    const result = telegramRichTextSchema.safeParse(source)
    expect(ordinaryReads).toBe(0)
    expect(result.success).toBe(true)
    if (!result.success) {
      throw new Error("Expected descriptor-backed wrapper proxy to parse")
    }

    poisoned = true
    const parsed = result.data as { text: unknown; type: string }

    expect(Object.is(parsed, source)).toBe(false)
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype)
    expect(Reflect.ownKeys(parsed)).toEqual(["type", "text"])
    expect(() => [parsed.type, parsed.text]).not.toThrow()
    expect(parsed).toEqual({ type: "bold", text: "captured" })
    expect(ordinaryReads).toBe(0)
    expect(ownKeysCalls).toBe(1)
    expect(Object.fromEntries(descriptorReads)).toEqual({ text: 1, type: 1 })
  })

  it("canonicalizes array proxies from one coherent key and descriptor snapshot", () => {
    let ordinaryReads = 0
    let ownKeysCalls = 0
    const descriptorReads = new Map<PropertyKey, number>()
    let poisoned = false
    const target = ["source"]
    const source = new Proxy(target, {
      get: (_target, property) => {
        ordinaryReads += 1
        if (poisoned) {
          throw new Error("ordinary array reads are poisoned")
        }
        return property === "length" ? 1 : "ordinary read lied"
      },
      getOwnPropertyDescriptor: (_target, property) => {
        const reads = (descriptorReads.get(property) ?? 0) + 1
        descriptorReads.set(property, reads)
        if (reads > 1) {
          return {
            configurable: true,
            enumerable: true,
            get: () => "poisoned",
          }
        }
        if (property === "length") {
          return Reflect.getOwnPropertyDescriptor(target, "length")
        }
        if (property === "0") {
          return {
            configurable: true,
            enumerable: true,
            value: "captured",
            writable: true,
          }
        }
      },
      ownKeys: () => {
        ownKeysCalls += 1
        return ownKeysCalls === 1 ? ["0", "length"] : ["length"]
      },
    })

    const result = telegramRichTextSchema.safeParse(source)
    expect(ordinaryReads).toBe(0)
    expect(result.success).toBe(true)
    if (!result.success) {
      throw new Error("Expected descriptor-backed array proxy to parse")
    }

    poisoned = true
    const parsed = result.data as unknown[]

    expect(Object.is(parsed, source)).toBe(false)
    expect(Object.getPrototypeOf(parsed)).toBe(Array.prototype)
    expect(Reflect.ownKeys(parsed)).toEqual(["0", "length"])
    expect(() => parsed[0]).not.toThrow()
    expect(parsed).toEqual(["captured"])
    expect(ordinaryReads).toBe(0)
    expect(ownKeysCalls).toBe(1)
    expect(Object.fromEntries(descriptorReads)).toEqual({ 0: 1, length: 1 })
  })

  it("canonicalizes raw text_mention users from one coherent snapshot", () => {
    let ownKeysCalls = 0
    const descriptorReads = new Map<PropertyKey, number>()
    const target = { id: 42, is_bot: false, first_name: "source" }
    const user = new Proxy(target, {
      getOwnPropertyDescriptor: (_target, property) => {
        const reads = (descriptorReads.get(property) ?? 0) + 1
        descriptorReads.set(property, reads)
        if (reads > 1) {
          return {
            configurable: true,
            enumerable: true,
            get: () => "poisoned",
          }
        }
        const descriptor = Reflect.getOwnPropertyDescriptor(target, property)
        return descriptor && "value" in descriptor
          ? {
              ...descriptor,
              value: property === "first_name" ? "Ada" : descriptor.value,
            }
          : descriptor
      },
      ownKeys: () => {
        ownKeysCalls += 1
        return ownKeysCalls === 1
          ? ["id", "is_bot", "first_name"]
          : ["id", "is_bot", "poisoned"]
      },
    })

    const result = telegramRichTextSchema.safeParse({
      type: "text_mention",
      text: "Alice",
      user,
    })
    const ownKeysCallsAfterParse = ownKeysCalls
    const descriptorReadsAfterParse = Object.fromEntries(descriptorReads)

    expect(result.success).toBe(true)
    if (!result.success) {
      throw new Error("Expected descriptor-backed raw user proxy to parse")
    }
    expect(result.data).toEqual({
      type: "text_mention",
      text: "Alice",
      user: { id: 42, is_bot: false, first_name: "Ada" },
    })
    expect((result.data as { user: unknown }).user).not.toBe(user)
    expect(ownKeysCallsAfterParse).toBe(1)
    expect(descriptorReadsAfterParse).toEqual({
      first_name: 1,
      id: 1,
      is_bot: 1,
    })
  })

  it("fails closed on the first raw-user key and descriptor snapshot", () => {
    let keyCalls = 0
    const invalidKeys = new Proxy(
      { id: 42, is_bot: false, first_name: "Ada", unexpected: true },
      {
        ownKeys: () => {
          keyCalls += 1
          return keyCalls === 1
            ? ["id", "is_bot", "first_name", "unexpected"]
            : ["id", "is_bot", "first_name"]
        },
      },
    )
    let firstNameDescriptorReads = 0
    const invalidDescriptor = new Proxy(
      { id: 42, is_bot: false, first_name: "Ada" },
      {
        getOwnPropertyDescriptor: (target, property) => {
          if (property !== "first_name") {
            return Reflect.getOwnPropertyDescriptor(target, property)
          }
          firstNameDescriptorReads += 1
          return firstNameDescriptorReads === 1
            ? { configurable: true, enumerable: true, get: () => "unsafe" }
            : Reflect.getOwnPropertyDescriptor(target, property)
        },
      },
    )
    let optionalDescriptorReads = 0
    const disappearingOptionalDescriptor = new Proxy(
      { id: 42, is_bot: false, first_name: "Ada" },
      {
        ownKeys: () => ["id", "is_bot", "first_name", "username"],
        getOwnPropertyDescriptor: (target, property) => {
          if (property !== "username") {
            return Reflect.getOwnPropertyDescriptor(target, property)
          }
          optionalDescriptorReads += 1
          return optionalDescriptorReads === 1
            ? undefined
            : {
                configurable: true,
                enumerable: true,
                value: "late",
                writable: true,
              }
        },
      },
    )
    const mention = (user: unknown) => ({
      type: "text_mention",
      text: "Alice",
      user,
    })

    expect(telegramRichTextSchema.safeParse(mention(invalidKeys)).success).toBe(
      false,
    )
    expect(keyCalls).toBe(1)
    expect(
      telegramRichTextSchema.safeParse(mention(invalidDescriptor)).success,
    ).toBe(false)
    expect(firstNameDescriptorReads).toBe(1)
    expect(
      telegramRichTextSchema.safeParse(mention(disappearingOptionalDescriptor))
        .success,
    ).toBe(false)
    expect(optionalDescriptorReads).toBe(1)
  })

  it("returns a deep snapshot detached from mutable source RichText", () => {
    const nestedWrapper = { type: "italic", text: "inside" }
    const nestedText: unknown[] = ["before", nestedWrapper]
    const source: { text: unknown; type: string } = {
      type: "bold",
      text: nestedText,
    }

    const parsed = telegramRichTextSchema.parse(source) as {
      text: unknown[]
      type: string
    }
    const parsedNestedWrapper = parsed.text[1] as {
      text: string
      type: string
    }

    expect(parsed).not.toBe(source)
    expect(parsed.text).not.toBe(nestedText)
    expect(parsedNestedWrapper).not.toBe(nestedWrapper)

    source.type = "spoiler"
    source.text = "replaced"
    nestedText[0] = "mutated"
    nestedText.push("added")
    nestedWrapper.text = "mutated"

    expect(parsed).toEqual({
      type: "bold",
      text: ["before", { type: "italic", text: "inside" }],
    })
  })

  it("normalizes accepted data descriptors into fresh plain containers", () => {
    const sourceArray = ["source"]
    Object.defineProperty(sourceArray, "0", {
      configurable: false,
      enumerable: false,
      value: "leaf",
      writable: false,
    })

    const source = {} as { text: unknown; type: string }
    Object.defineProperties(source, {
      text: {
        configurable: false,
        enumerable: true,
        value: sourceArray,
        writable: false,
      },
      type: {
        configurable: false,
        enumerable: true,
        value: "underline",
        writable: false,
      },
    })

    const parsed = telegramRichTextSchema.parse(source) as {
      text: unknown[]
      type: string
    }

    expect(parsed).not.toBe(source)
    expect(parsed.text).not.toBe(sourceArray)
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype)
    expect(Object.getPrototypeOf(parsed.text)).toBe(Array.prototype)
    expect(Object.getOwnPropertyDescriptor(parsed, "type")).toEqual({
      configurable: true,
      enumerable: true,
      value: "underline",
      writable: true,
    })
    expect(Object.getOwnPropertyDescriptor(parsed, "text")).toEqual({
      configurable: true,
      enumerable: true,
      value: parsed.text,
      writable: true,
    })
    expect(Object.getOwnPropertyDescriptor(parsed.text, "0")).toEqual({
      configurable: true,
      enumerable: true,
      value: "leaf",
      writable: true,
    })
  })

  it("rejects values outside the official RichText contract", () => {
    const values = [
      null,
      undefined,
      true,
      42,
      1n,
      Symbol("rich-text"),
      () => "rich-text",
      { type: "date_time", text: "missing format", unix_time: 0 },
      { type: "bold" },
      { type: "bold", text: "valid", unknown: true },
      { type: "bold", text: 42 },
    ]

    for (const value of values) {
      expect(telegramRichTextSchema.safeParse(value).success).toBe(false)
    }
  })

  it("rejects empty, sparse, accessor, extra-key, and custom arrays", () => {
    let accessorReads = 0
    const accessorArray: unknown[] = []
    Object.defineProperty(accessorArray, "0", {
      enumerable: true,
      get: () => {
        accessorReads += 1
        return "unsafe"
      },
    })

    const extraKeyArray = ["text"] as unknown[] & { extra?: string }
    extraKeyArray.extra = "not an array element"

    const symbolKeyArray = ["text"]
    Object.defineProperty(symbolKeyArray, Symbol("extra"), { value: true })

    for (const value of [
      [],
      new Array(1),
      accessorArray,
      extraKeyArray,
      symbolKeyArray,
      withCustomArrayPrototype(["text"]),
    ]) {
      expect(telegramRichTextSchema.safeParse(value).success).toBe(false)
    }
    expect(accessorReads).toBe(0)
  })

  it("rejects accessor, inherited, symbol-keyed, and custom wrapper objects", () => {
    let accessorReads = 0
    const accessorWrapper = { type: "bold" }
    Object.defineProperty(accessorWrapper, "text", {
      enumerable: true,
      get: () => {
        accessorReads += 1
        return "unsafe"
      },
    })

    const inheritedWrapper = Object.create({ inherited: true }) as Record<
      string,
      unknown
    >
    inheritedWrapper.type = "bold"
    inheritedWrapper.text = "unsafe"

    const symbolKeyWrapper = { type: "bold", text: "unsafe" }
    Object.defineProperty(symbolKeyWrapper, Symbol("extra"), { value: true })

    for (const value of [
      accessorWrapper,
      inheritedWrapper,
      Object.assign(Object.create(null), { type: "bold", text: "unsafe" }),
      symbolKeyWrapper,
    ]) {
      expect(telegramRichTextSchema.safeParse(value).success).toBe(false)
    }
    expect(accessorReads).toBe(0)
  })

  it("enforces the shared Rich Message text limit in Unicode code points", () => {
    const atLimit = "😀".repeat(TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS)

    expect(telegramRichTextSchema.safeParse(atLimit).success).toBe(true)
    expect(telegramRichTextSchema.safeParse(`${atLimit}😀`).success).toBe(false)
    expect(telegramRichTextSchema.safeParse([atLimit, ""]).success).toBe(true)
    expect(telegramRichTextSchema.safeParse([atLimit, "x"]).success).toBe(false)
    expect(
      telegramRichTextSchema.safeParse({
        type: "custom_emoji",
        custom_emoji_id: "",
        alternative_text: atLimit,
      }).success,
    ).toBe(true)
    expect(
      telegramRichTextSchema.safeParse({
        type: "mathematical_expression",
        expression: `${atLimit}x`,
      }).success,
    ).toBe(false)
    expect(
      telegramRichTextSchema.safeParse({
        type: "text_mention",
        text: "",
        user: { id: 42, is_bot: false, first_name: atLimit },
      }).success,
    ).toBe(true)
    expect(
      telegramRichTextSchema.safeParse({
        type: "text_mention",
        text: "",
        user: { id: 42, is_bot: false, first_name: `${atLimit}x` },
      }).success,
    ).toBe(false)
  })

  it("accepts nesting depth 16 and rejects deeper adversarial values safely", () => {
    for (const createValue of [nestedRichTextWrapper, nestedRichTextArray]) {
      expect(
        telegramRichTextSchema.safeParse(
          createValue(TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH),
        ).success,
      ).toBe(true)

      const overLimit = createValue(10_000)
      expect(() => telegramRichTextSchema.safeParse(overLimit)).not.toThrow()
      expect(telegramRichTextSchema.safeParse(overLimit).success).toBe(false)
    }
  })

  it("rejects arrays beyond the existing shared JSON work limit", () => {
    const overLimit = Array.from(
      { length: RAW_JSON_MAX_PROPERTIES + 1 },
      () => "",
    )

    expect(() => telegramRichTextSchema.safeParse(overLimit)).not.toThrow()
    expect(telegramRichTextSchema.safeParse(overLimit).success).toBe(false)
  })

  it("charges raw users to the shared 100000-property work budget", () => {
    const mentionCount = 14_285
    const mentions = Array.from({ length: mentionCount }, () => ({
      type: "text_mention",
      text: "",
      user: { id: 42, is_bot: false, first_name: "U" },
    }))
    Object.assign(mentions[0]?.user ?? {}, {
      last_name: "L",
      username: "u",
      language_code: "e",
      is_premium: true,
      added_to_attachment_menu: true,
    })

    expect(telegramRichTextSchema.safeParse(mentions).success).toBe(true)

    Object.assign(mentions[0]?.user ?? {}, { can_join_groups: false })
    expect(telegramRichTextSchema.safeParse(mentions).success).toBe(false)
  })
})

describe("Telegram rich-formatting contracts", () => {
  it("accepts every supported entity type", () => {
    expect(entityCases.map(([type]) => type)).toEqual(
      telegramMessageEntityTypes.options,
    )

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

  it("accepts only safe text-link URL protocols", () => {
    for (const url of [
      "http://example.com",
      "https://example.com",
      "tg://user?id=42",
    ]) {
      expect(
        telegramMessageEntitySchema.safeParse({
          type: "text_link",
          offset: 0,
          length: 1,
          url,
        }).success,
        url,
      ).toBe(true)
    }

    for (const url of [
      "javascript:alert(document.domain)",
      "data:text/html,<script>alert(1)</script>",
      "file:///etc/passwd",
    ]) {
      expect(
        telegramMessageEntitySchema.safeParse({
          type: "text_link",
          offset: 0,
          length: 1,
          url,
        }).success,
        url,
      ).toBe(false)
    }
  })

  it("bounds text-link URLs while preserving http, https, and tg", () => {
    for (const prefix of [
      "http://example.com/",
      "https://example.com/",
      "tg://resolve/",
    ]) {
      const atLimit = `${prefix}${"x".repeat(URL_MAX_LENGTH - prefix.length)}`
      const entity = { type: "text_link", offset: 0, length: 1 }

      expect(atLimit).toHaveLength(URL_MAX_LENGTH)
      expect(
        telegramMessageEntitySchema.safeParse({ ...entity, url: atLimit })
          .success,
        prefix,
      ).toBe(true)
      expect(
        telegramMessageEntitySchema.safeParse({ ...entity, url: `${atLimit}x` })
          .success,
        prefix,
      ).toBe(false)
    }
  })

  it("accepts official Telegram User fields without changing their values", () => {
    const user = {
      id: 42,
      isBot: false,
      firstName: " Ada ",
      lastName: " Lovelace ",
      username: " ada_lovelace ",
      languageCode: " en ",
      isPremium: true,
      addedToAttachmentMenu: true,
      canJoinGroups: false,
      canReadAllGroupMessages: false,
      supportsGuestQueries: false,
      supportsInlineQueries: false,
      canConnectToBusiness: false,
      hasMainWebApp: false,
      hasTopicsEnabled: false,
      allowsUsersToCreateTopics: false,
      canManageBots: false,
      supportsJoinRequestQueries: false,
    }

    expect(telegramUserSchema.parse(user)).toEqual(user)
  })

  it("accepts Telegram user IDs within the supported 52-bit range", () => {
    for (const id of [1, 2 ** 52 - 1]) {
      expect(
        telegramUserSchema.safeParse({ id, isBot: false, firstName: "User" })
          .success,
        String(id),
      ).toBe(true)
    }
  })

  it("rejects Telegram user IDs outside the supported 52-bit range", () => {
    for (const id of [0, -1, 2 ** 52]) {
      expect(
        telegramUserSchema.safeParse({ id, isBot: false, firstName: "User" })
          .success,
        String(id),
      ).toBe(false)
    }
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

  it("accepts and rejects exact decimal 64-bit custom emoji ID boundaries", () => {
    for (const customEmojiId of [
      "1",
      realisticCustomEmojiId,
      "9223372036854775807",
    ]) {
      expect(
        telegramMessageEntitySchema.safeParse({
          type: "custom_emoji",
          offset: 0,
          length: 1,
          customEmojiId,
        }).success,
        customEmojiId,
      ).toBe(true)
    }

    for (const customEmojiId of [
      "",
      "0",
      "emoji-123",
      "+1",
      "-1",
      ` ${realisticCustomEmojiId}`,
      `${realisticCustomEmojiId} `,
      "9223372036854775808",
    ]) {
      expect(
        telegramMessageEntitySchema.safeParse({
          type: "custom_emoji",
          offset: 0,
          length: 1,
          customEmojiId,
        }).success,
        JSON.stringify(customEmojiId),
      ).toBe(false)
    }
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
      { customEmojiId: realisticCustomEmojiId },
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

  it("rejects unsafe integers in entity numeric fields", () => {
    const unsafeInteger = Number.MAX_SAFE_INTEGER + 1

    expect(
      telegramMessageEntitySchema.safeParse({
        ...boldEntity,
        offset: unsafeInteger,
      }).success,
    ).toBe(false)
    expect(
      telegramMessageEntitySchema.safeParse({
        ...boldEntity,
        length: unsafeInteger,
      }).success,
    ).toBe(false)
    expect(
      telegramMessageEntitySchema.safeParse({
        type: "date_time",
        offset: 0,
        length: 1,
        unixTime: unsafeInteger,
      }).success,
    ).toBe(false)
  })

  it("accepts entity ranges on UTF-16 code-point boundaries", () => {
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

  it("rejects entity ranges that split a UTF-16 surrogate pair", () => {
    expect(
      validateTelegramEntityRanges("A😀B", [{ offset: 0, length: 2 }]),
    ).toBe(false)
    expect(
      validateTelegramEntityRanges("A😀B", [{ offset: 2, length: 1 }]),
    ).toBe(false)
  })

  it("rejects entity ranges that overflow the text", () => {
    expect(
      validateTelegramEntityRanges("abc", [{ offset: 2, length: 2 }]),
    ).toBe(false)
  })

  it("exports entity type-nesting validation independently of text", () => {
    expect(
      validateTelegramEntityNesting([
        { type: "bold", offset: 0, length: 6 },
        { type: "mention", offset: 1, length: 4 },
      ]),
    ).toBe(true)
    expect(
      validateTelegramEntityNesting([
        { type: "mention", offset: 0, length: 6 },
        { type: "url", offset: 1, length: 4 },
      ]),
    ).toBe(false)
  })

  it("fails entity type-nesting validation safely for malformed ranges", () => {
    const malformedCases = [
      [null],
      [{ type: "bold", offset: -1, length: 1 }],
      [{ type: "bold", offset: 0, length: 0 }],
      [{ type: "bold", offset: Number.MAX_SAFE_INTEGER, length: 1 }],
    ]

    for (const entities of malformedCases) {
      expect(
        validateTelegramEntityNesting(
          entities as unknown as Parameters<
            typeof validateTelegramEntityNesting
          >[0],
        ),
      ).toBe(false)
    }
  })

  it("rejects overflowing entity ranges through the block schema", () => {
    expect(
      telegramMessageBlockSchema.safeParse({
        text: "abc",
        entities: [{ ...boldEntity, offset: 2, length: 2 }],
      }).success,
    ).toBe(false)
  })

  it("accepts nested formatting entities", () => {
    expect(
      telegramMessageBlockSchema.safeParse({
        text: "abcdef",
        entities: [
          { type: "bold", offset: 0, length: 6 },
          { type: "italic", offset: 1, length: 4 },
        ],
      }).success,
    ).toBe(true)
  })

  it("accepts formatting entities on either side of another entity", () => {
    for (const entities of [
      [
        { type: "bold", offset: 0, length: 6 },
        { type: "mention", offset: 1, length: 4 },
      ],
      [
        { type: "mention", offset: 0, length: 6 },
        { type: "italic", offset: 1, length: 4 },
      ],
    ]) {
      expect(
        telegramMessageBlockSchema.safeParse({ text: "abcdef", entities })
          .success,
      ).toBe(true)
    }
  })

  it("accepts blockquotes nested with formatting entities", () => {
    for (const entities of [
      [
        { type: "blockquote", offset: 0, length: 6 },
        { type: "underline", offset: 1, length: 4 },
      ],
      [
        { type: "spoiler", offset: 0, length: 6 },
        { type: "expandable_blockquote", offset: 1, length: 4 },
      ],
    ]) {
      expect(
        telegramMessageBlockSchema.safeParse({ text: "abcdef", entities })
          .success,
      ).toBe(true)
    }
  })

  it("accepts disjoint non-formatting entities", () => {
    expect(
      telegramMessageBlockSchema.safeParse({
        text: "abcd",
        entities: [
          { type: "mention", offset: 0, length: 2 },
          { type: "url", offset: 2, length: 2 },
        ],
      }).success,
    ).toBe(true)
  })

  it("rejects nested non-formatting entities", () => {
    expect(
      telegramMessageBlockSchema.safeParse({
        text: "abcdef",
        entities: [
          { type: "mention", offset: 0, length: 6 },
          { type: "hashtag", offset: 1, length: 4 },
        ],
      }).success,
    ).toBe(false)
  })

  it("rejects pre and code nested with formatting entities in either direction", () => {
    for (const entities of [
      [
        { type: "pre", offset: 0, length: 6 },
        { type: "bold", offset: 1, length: 4 },
      ],
      [
        { type: "bold", offset: 0, length: 6 },
        { type: "pre", offset: 1, length: 4 },
      ],
      [
        { type: "code", offset: 0, length: 6 },
        { type: "italic", offset: 1, length: 4 },
      ],
      [
        { type: "italic", offset: 0, length: 6 },
        { type: "code", offset: 1, length: 4 },
      ],
    ]) {
      expect(
        telegramMessageBlockSchema.safeParse({ text: "abcdef", entities })
          .success,
      ).toBe(false)
    }
  })

  it.each([
    ["blockquote", "blockquote"],
    ["blockquote", "expandable_blockquote"],
    ["expandable_blockquote", "blockquote"],
    ["expandable_blockquote", "expandable_blockquote"],
  ])("rejects nested %s and %s entities", (outerType, innerType) => {
    expect(
      telegramMessageBlockSchema.safeParse({
        text: "abcdef",
        entities: [
          { type: outerType, offset: 0, length: 6 },
          { type: innerType, offset: 1, length: 4 },
        ],
      }).success,
    ).toBe(false)
  })

  it("rejects equal-range non-formatting entities", () => {
    expect(
      telegramMessageBlockSchema.safeParse({
        text: "abcdef",
        entities: [
          { type: "mention", offset: 0, length: 6 },
          { type: "url", offset: 0, length: 6 },
        ],
      }).success,
    ).toBe(false)
  })

  it("does not let formatting hide incompatible non-formatting ancestors", () => {
    expect(
      telegramMessageBlockSchema.safeParse({
        text: "abcdefgh",
        entities: [
          { type: "mention", offset: 0, length: 8 },
          { type: "bold", offset: 1, length: 6 },
          {
            type: "text_link",
            offset: 2,
            length: 4,
            url: "https://example.com",
          },
        ],
      }).success,
    ).toBe(false)
  })

  it("counts message block text in UTF-16 code units", () => {
    const atLimit = "😀".repeat(MESSAGE_TEXT_MAX_UTF16_CODE_UNITS / "😀".length)

    expect(
      telegramMessageBlockSchema.safeParse({ text: atLimit, entities: [] })
        .success,
    ).toBe(true)
    expect(
      telegramMessageBlockSchema.safeParse({
        text: `${atLimit}x`,
        entities: [],
      }).success,
    ).toBe(false)
  })

  it("bounds message block entity arrays", () => {
    expect(
      telegramMessageBlockSchema.safeParse({
        text: "x",
        entities: makeBlockEntities(MESSAGE_MAX_ENTITIES),
      }).success,
    ).toBe(true)
    expect(
      telegramMessageBlockSchema.safeParse({
        text: "x",
        entities: makeBlockEntities(MESSAGE_MAX_ENTITIES + 1),
      }).success,
    ).toBe(false)
  })

  it("canonicalizes message block entities from one descriptor snapshot", () => {
    const capturedEntity: {
      length: number
      offset: number
      type: "bold" | "italic"
    } = { type: "bold", offset: 0, length: 1 }
    const target = [{ type: "italic" as const, offset: 0, length: 1 }]
    const descriptorReads = new Map<PropertyKey, number>()
    let ordinaryReads = 0
    let ownKeyReads = 0
    let prototypeReads = 0
    const entities = new Proxy(target, {
      get: () => {
        ordinaryReads += 1
        throw new Error("ordinary array reads are poisoned")
      },
      getOwnPropertyDescriptor: (_array, property) => {
        const reads = (descriptorReads.get(property) ?? 0) + 1
        descriptorReads.set(property, reads)
        if (reads > 1) {
          throw new Error("array descriptors may be read only once")
        }
        if (property === "length") {
          return Reflect.getOwnPropertyDescriptor(target, "length")
        }
        if (property === "0") {
          return {
            configurable: true,
            enumerable: true,
            value: capturedEntity,
            writable: true,
          }
        }
      },
      getPrototypeOf: () => {
        prototypeReads += 1
        if (prototypeReads > 1) {
          throw new Error("array prototype may be read only once")
        }
        return Array.prototype
      },
      ownKeys: () => {
        ownKeyReads += 1
        if (ownKeyReads > 1) {
          throw new Error("array keys may be read only once")
        }
        return ["0", "length"]
      },
    })

    const result = telegramMessageBlockSchema.safeParse({
      text: "x",
      entities,
    })

    expect(ordinaryReads).toBe(0)
    expect(prototypeReads).toBe(1)
    expect(ownKeyReads).toBe(1)
    expect(descriptorReads).toEqual(
      new Map<PropertyKey, number>([
        ["length", 1],
        ["0", 1],
      ]),
    )
    expect(result.success).toBe(true)
    if (!result.success) {
      throw new Error("Expected descriptor-backed entities to parse")
    }

    const parsedEntities = result.data.entities
    expect(Object.is(parsedEntities, entities)).toBe(false)
    expect(Object.getPrototypeOf(parsedEntities)).toBe(Array.prototype)
    expect(Reflect.ownKeys(parsedEntities)).toEqual(["0", "length"])

    target[0] = { type: "italic", offset: 99, length: 99 }
    capturedEntity.type = "italic"
    capturedEntity.offset = 99
    capturedEntity.length = 99

    expect(parsedEntities).toEqual([{ type: "bold", offset: 0, length: 1 }])
    expect(ordinaryReads).toBe(0)
  })

  it("fails closed for trapping and revoked message block entity arrays", () => {
    const ownKeysTrap = new Proxy(makeBlockEntities(1), {
      ownKeys: () => {
        throw new Error("ownKeys trap failed")
      },
    })
    const descriptorTrap = new Proxy(makeBlockEntities(1), {
      getOwnPropertyDescriptor: () => {
        throw new Error("descriptor trap failed")
      },
    })
    const prototypeTrap = new Proxy(makeBlockEntities(1), {
      getPrototypeOf: () => {
        throw new Error("prototype trap failed")
      },
    })
    const revoked = Proxy.revocable(makeBlockEntities(1), {})
    revoked.revoke()

    for (const entities of [
      ownKeysTrap,
      descriptorTrap,
      prototypeTrap,
      revoked.proxy,
    ]) {
      const result = telegramMessageBlockSchema.safeParse({
        text: "x",
        entities,
      })

      expect(result.success).toBe(false)
    }
  })

  it("rejects structurally unsafe message block entity arrays", () => {
    let accessorReads = 0
    const accessorEntities: unknown[] = []
    Object.defineProperty(accessorEntities, "0", {
      configurable: true,
      enumerable: true,
      get: () => {
        accessorReads += 1
        return boldEntity
      },
    })

    const extraKeyEntities = makeBlockEntities(1) as ReturnType<
      typeof makeBlockEntities
    > & { extra?: boolean }
    extraKeyEntities.extra = true

    const symbolKeyEntities = makeBlockEntities(1)
    Object.defineProperty(symbolKeyEntities, Symbol("extra"), { value: true })

    for (const entities of [
      new Array(1),
      accessorEntities,
      extraKeyEntities,
      symbolKeyEntities,
      withCustomArrayPrototype(makeBlockEntities(1)),
    ]) {
      expect(
        telegramMessageBlockSchema.safeParse({ text: "x", entities }).success,
      ).toBe(false)
    }
    expect(accessorReads).toBe(0)
  })

  it("preserves leading and trailing spaces in entity strings", () => {
    expect(
      telegramMessageEntitySchema.parse({
        type: "pre",
        offset: 0,
        length: 1,
        language: " typescript ",
      }),
    ).toEqual({
      type: "pre",
      offset: 0,
      length: 1,
      language: " typescript ",
    })
    expect(
      telegramMessageEntitySchema.parse({
        type: "date_time",
        offset: 0,
        length: 1,
        unixTime: 1_700_000_000,
        dateTimeFormat: " yyyy-MM-dd ",
      }),
    ).toEqual({
      type: "date_time",
      offset: 0,
      length: 1,
      unixTime: 1_700_000_000,
      dateTimeFormat: " yyyy-MM-dd ",
    })
  })

  it("rejects unknown fields on Telegram contract objects", () => {
    expect(
      telegramUserSchema.safeParse({
        id: 42,
        isBot: false,
        firstName: "User",
        unknown: true,
      }).success,
    ).toBe(false)
    expect(
      telegramMessageBlockSchema.safeParse({
        text: "Hi",
        entities: [],
        unknown: true,
      }).success,
    ).toBe(false)
    expect(
      telegramRichMessageSchema.safeParse({ html: "<b>Hi</b>", unknown: true })
        .success,
    ).toBe(false)
    expect(
      telegramMessageOptionsSchema.safeParse({
        html: "<b>Hi</b>",
        unknown: true,
      }).success,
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
    const blocks = [paragraphBlock()]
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

describe("Telegram official RichBlock contexts", () => {
  const caption = { text: "Caption", credit: "Credit" }
  const location = { latitude: 51.5, longitude: -0.12 }
  const inputMedia = (type: string) => ({ type, media: "file-id" })
  const cell = { align: "left", valign: "top", text: "Cell" }
  const validInputBlocks = [
    { type: "paragraph", text: "P" },
    { type: "heading", text: "H", size: 1 },
    { type: "pre", text: "code", language: "ts" },
    { type: "footer", text: "F" },
    { type: "divider" },
    { type: "mathematical_expression", expression: "x^2" },
    { type: "anchor", name: "top" },
    { type: "list", items: [{ blocks: [], label: "1" }] },
    { type: "blockquote", blocks: [], credit: "Ada" },
    { type: "pullquote", text: "Quote", credit: "Ada" },
    { type: "collage", blocks: [], caption },
    { type: "slideshow", blocks: [], caption },
    { type: "table", cells: [[cell]], caption: "Table" },
    { type: "details", summary: "More", blocks: [], is_open: true },
    { type: "map", location, zoom: 13, width: 400, height: 300, caption },
    { type: "animation", animation: inputMedia("animation"), caption },
    { type: "audio", audio: inputMedia("audio"), caption },
    { type: "photo", photo: inputMedia("photo"), caption },
    { type: "video", video: inputMedia("video"), caption },
    { type: "voice_note", voice_note: inputMedia("voice_note"), caption },
  ] as const

  it("accepts all 20 final families and thinking only in drafts", () => {
    expect(validInputBlocks).toHaveLength(20)
    for (const block of validInputBlocks) {
      expect(
        telegramFinalInputRichBlockSchema.safeParse(block).success,
        block.type,
      ).toBe(true)
      expect(
        telegramDraftInputRichBlockSchema.safeParse(block).success,
        block.type,
      ).toBe(true)
    }
    const thinking = { type: "thinking", text: "Working" }
    expect(telegramDraftInputRichBlockSchema.safeParse(thinking).success).toBe(
      true,
    )
    expect(telegramFinalInputRichBlockSchema.safeParse(thinking).success).toBe(
      false,
    )
    expect(telegramIncomingRichBlockSchema.safeParse(thinking).success).toBe(
      false,
    )
  })

  it("reserves map location from wrong block arms", () => {
    const map = {
      height: 300,
      location,
      type: "map",
      width: 400,
      zoom: 13,
    }
    const dividerWithLocation = { type: "divider", location }

    expect(telegramFinalInputRichBlockSchema.safeParse(map).success).toBe(true)
    expect(
      telegramFinalInputRichBlockSchema.safeParse(dividerWithLocation).success,
    ).toBe(false)
  })

  it("enforces required fields, exact true flags, bounds, and reserved keys", () => {
    expect(
      telegramFinalInputRichBlockSchema.safeParse({ type: "paragraph" })
        .success,
    ).toBe(false)
    expect(
      telegramFinalInputRichBlockSchema.safeParse({
        type: "divider",
        text: "no",
      }).success,
    ).toBe(false)
    expect(
      telegramFinalInputRichBlockSchema.safeParse({
        type: "heading",
        text: "H",
        size: 0,
      }).success,
    ).toBe(false)
    expect(
      telegramFinalInputRichBlockSchema.safeParse({
        type: "table",
        cells: [[{ ...cell, is_header: false }]],
      }).success,
    ).toBe(false)
    expect(
      telegramFinalInputRichBlockSchema.safeParse({
        type: "map",
        location,
        zoom: 25,
        width: 1,
        height: 1,
      }).success,
    ).toBe(false)
    expect(
      telegramFinalInputRichBlockSchema.safeParse({
        type: "map",
        location,
        zoom: 1,
        width: 21,
        height: 1,
      }).success,
    ).toBe(false)
    expect(
      telegramFinalInputRichBlockSchema.safeParse({
        type: "paragraph",
        text: "ok",
        future_option: { n: 1 },
      }).success,
    ).toBe(true)
  })

  it("keeps input and incoming media and map arms directional", () => {
    const animation = {
      duration: 1,
      file_id: "f",
      file_unique_id: "u",
      height: 1,
      width: 1,
    }
    expect(
      telegramIncomingRichBlockSchema.safeParse({
        animation,
        has_spoiler: true,
        type: "animation",
      }).success,
    ).toBe(true)
    expect(
      telegramIncomingRichBlockSchema.safeParse({
        animation: inputMedia("animation"),
        type: "animation",
      }).success,
    ).toBe(false)
    expect(
      telegramIncomingRichBlockSchema.safeParse({
        height: 1,
        location,
        type: "map",
        width: 1,
        zoom: 13,
      }).success,
    ).toBe(true)
    expect(
      telegramIncomingRichBlockSchema.safeParse({
        height: 1,
        location,
        type: "map",
        width: 1,
        zoom: 12,
      }).success,
    ).toBe(false)
    for (const schema of [
      telegramFinalInputRichBlockSchema,
      telegramDraftInputRichBlockSchema,
      telegramIncomingRichBlockSchema,
    ]) {
      expect(
        schema.safeParse({
          items: [{ blocks: [], label: "1" }],
          type: "list",
        }).success,
      ).toBe(true)
      expect(
        schema.safeParse({
          items: [{ blocks: [] }],
          type: "list",
        }).success,
      ).toBe(false)
    }
  })

  it("uses the exact final and draft block contexts inside rich messages", () => {
    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [{ type: "paragraph" }],
      }).success,
    ).toBe(false)
    expect(
      telegramRichDraftMessageSchema.safeParse({
        blocks: [{ text: "Working", type: "thinking" }],
      }).success,
    ).toBe(true)
    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [{ text: "Working", type: "thinking" }],
      }).success,
    ).toBe(false)
  })

  it("allows media only beside html or markdown representations", () => {
    const media = [{ id: "photo", media: inputMedia("photo") }]
    expect(
      telegramRichMessageSchema.safeParse({ html: "<b>x</b>", media }).success,
    ).toBe(true)
    expect(
      telegramRichMessageSchema.safeParse({ markdown: "**x**", media }).success,
    ).toBe(true)
    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [{ text: "x", type: "paragraph" }],
        media: [],
      }).success,
    ).toBe(false)
  })

  it("rejects known fields on the wrong nested official object", () => {
    expect(
      telegramFinalInputRichBlockSchema.safeParse({
        hashtag: "#reserved",
        type: "divider",
      }).success,
    ).toBe(false)
    expect(
      telegramFinalInputRichBlockSchema.safeParse({
        text: { hashtag: "bots", text: "#bots", type: "hashtag" },
        type: "paragraph",
      }).success,
    ).toBe(true)
    expect(
      telegramFinalInputRichBlockSchema.safeParse({
        caption: { label: "reserved", text: "Caption" },
        photo: inputMedia("photo"),
        type: "photo",
      }).success,
    ).toBe(false)
    expect(
      telegramFinalInputRichBlockSchema.safeParse({
        items: [{ blocks: [], caption: "reserved", label: "1" }],
        type: "list",
      }).success,
    ).toBe(false)
    expect(
      telegramFinalInputRichBlockSchema.safeParse({
        photo: { ...inputMedia("photo"), width: 1 },
        type: "photo",
      }).success,
    ).toBe(false)
    expect(
      telegramFinalInputRichBlockSchema.safeParse({
        height: 1,
        location: { ...location, file_id: "reserved" },
        type: "map",
        width: 1,
        zoom: 1,
      }).success,
    ).toBe(false)
  })

  it("validates nested InputMedia caption entities with their official schema", () => {
    const validEntity = { length: 1, offset: 0, type: "bold" }
    expect(
      telegramFinalInputRichBlockSchema.safeParse({
        photo: {
          ...inputMedia("photo"),
          caption_entities: [validEntity],
        },
        type: "photo",
      }).success,
    ).toBe(true)
    expect(
      telegramFinalInputRichBlockSchema.safeParse({
        photo: {
          ...inputMedia("photo"),
          caption_entities: [{ type: "bold" }],
        },
        type: "photo",
      }).success,
    ).toBe(false)
  })

  it("enforces True-only fields on nested InputMedia entity users", () => {
    const block = (field: string, value: boolean) => ({
      photo: {
        ...inputMedia("photo"),
        caption_entities: [
          {
            length: 1,
            offset: 0,
            type: "text_mention",
            user: {
              id: 42,
              is_bot: false,
              first_name: "User",
              [field]: value,
            },
          },
        ],
      },
      type: "photo",
    })

    for (const field of [
      "is_premium",
      "added_to_attachment_menu",
      "can_connect_to_business",
      "has_main_web_app",
    ]) {
      expect(
        telegramFinalInputRichBlockSchema.safeParse(block(field, true)).success,
        `${field}=true`,
      ).toBe(true)
      expect(
        telegramFinalInputRichBlockSchema.safeParse(block(field, false))
          .success,
        `${field}=false`,
      ).toBe(false)
    }
  })
})

describe("Telegram Rich Message limits and draft contracts", () => {
  it("publishes the Rich Message limits", () => {
    expect({
      blocks: TELEGRAM_RICH_MESSAGE_MAX_BLOCKS,
      media: TELEGRAM_RICH_MESSAGE_MAX_MEDIA,
      mediaIdLength: TELEGRAM_RICH_MESSAGE_MAX_MEDIA_ID_LENGTH,
      nestingDepth: TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH,
      tableColumns: TELEGRAM_RICH_MESSAGE_MAX_TABLE_COLUMNS,
      textCodePoints: TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS,
    }).toEqual({
      blocks: 500,
      media: 50,
      mediaIdLength: 64,
      nestingDepth: 16,
      tableColumns: 20,
      textCodePoints: 32_768,
    })
  })

  it("publishes exactly the official Rich Message block discriminators", () => {
    expect(telegramRichBlockTypes.options).toEqual([
      "paragraph",
      "heading",
      "pre",
      "footer",
      "divider",
      "mathematical_expression",
      "anchor",
      "list",
      "blockquote",
      "pullquote",
      "collage",
      "slideshow",
      "table",
      "details",
      "map",
      "animation",
      "audio",
      "photo",
      "video",
      "voice_note",
      "thinking",
    ])
  })

  it("rejects an unknown block discriminator", () => {
    const value = { blocks: [{ type: "unknown", text: "Hello" }] }

    expect(telegramRichMessageSchema.safeParse(value).success).toBe(false)
    expect(telegramRichDraftMessageSchema.safeParse(value).success).toBe(false)
  })

  it("counts HTML length in Unicode code points", () => {
    const atLimit = "😀".repeat(TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS)

    expect(telegramRichMessageSchema.safeParse({ html: atLimit }).success).toBe(
      true,
    )
    expect(
      telegramRichMessageSchema.safeParse({ html: `${atLimit}😀` }).success,
    ).toBe(false)
  })

  it("counts textual block leaves in Unicode code points", () => {
    const atLimit = "😀".repeat(TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS)

    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [paragraphBlock(atLimit)],
      }).success,
    ).toBe(true)
    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [paragraphBlock(`${atLimit}😀`)],
      }).success,
    ).toBe(false)
  })

  it("counts custom emoji alternative text without counting its ID", () => {
    const customEmojiId = "emoji-id-".repeat(
      TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS,
    )
    const messageWithAlternativeText = (alternativeText: string) => ({
      blocks: [
        paragraphBlock({
          type: "custom_emoji",
          custom_emoji_id: customEmojiId,
          alternative_text: alternativeText,
        }),
      ],
    })
    const atLimit = "😀".repeat(TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS)

    expect(
      telegramRichMessageSchema.safeParse(messageWithAlternativeText(atLimit))
        .success,
    ).toBe(true)
    expect(
      telegramRichMessageSchema.safeParse(
        messageWithAlternativeText(`${atLimit}😀`),
      ).success,
    ).toBe(false)
  })

  it("counts mathematical expressions in inline and block contexts", () => {
    const atLimit = "😀".repeat(TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS)
    const cases = [
      (expression: string) => [
        paragraphBlock({ type: "mathematical_expression", expression }),
      ],
      (expression: string) => [{ type: "mathematical_expression", expression }],
    ]

    for (const blocksWithExpression of cases) {
      expect(
        telegramRichMessageSchema.safeParse({
          blocks: blocksWithExpression(atLimit),
        }).success,
      ).toBe(true)
      expect(
        telegramRichMessageSchema.safeParse({
          blocks: blocksWithExpression(`${atLimit}😀`),
        }).success,
      ).toBe(false)
    }
  })

  it("enforces the exact mixed-leaf text limit without counting IDs or URLs", () => {
    const customEmojiId = "emoji-id-".repeat(
      TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS,
    )
    const url = `https://example.com/${"u".repeat(
      TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS,
    )}`
    const baseText = "a".repeat(TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS - 4)
    const mixedBlocks = (blockExpression: string) => [
      paragraphBlock([
        baseText,
        {
          type: "custom_emoji",
          custom_emoji_id: customEmojiId,
          alternative_text: "😀",
        },
        { type: "mathematical_expression", expression: "x" },
        { type: "url", text: "y", url },
      ]),
      { type: "mathematical_expression", expression: blockExpression },
    ]

    expect(
      telegramRichMessageSchema.safeParse({ blocks: mixedBlocks("z") }).success,
    ).toBe(true)
    expect(
      telegramRichMessageSchema.safeParse({ blocks: mixedBlocks("z😀") })
        .success,
    ).toBe(false)
  })

  it("accepts 500 top-level blocks and rejects 501", () => {
    const atLimit = Array.from(
      { length: TELEGRAM_RICH_MESSAGE_MAX_BLOCKS },
      () => paragraphBlock(),
    )

    expect(
      telegramRichMessageSchema.safeParse({ blocks: atLimit }).success,
    ).toBe(true)
    const overLimit = telegramRichMessageSchema.safeParse({
      blocks: [...atLimit, paragraphBlock()],
    })

    expect(overLimit.success).toBe(false)
    if (!overLimit.success) {
      expect(
        overLimit.error.issues.some(
          (issue) => issue.code === "too_big" && issue.path[0] === "blocks",
        ),
      ).toBe(true)
    }
  })

  it("counts only actual RichBlocks while retaining wrapper work bounds", () => {
    const listBlock = (itemCount: number) => ({
      type: "list",
      items: Array.from({ length: itemCount }, (_, index) => ({
        blocks: [{ type: "divider" }],
        label: String(index + 1),
      })),
    })
    const tableBlock = (rowCount: number) => ({
      type: "table",
      cells: Array.from({ length: rowCount }, () => [
        { align: "left", valign: "top" },
      ]),
    })
    const atLimit = { blocks: [listBlock(498), tableBlock(1500)] }
    const overLimit = { blocks: [listBlock(499), tableBlock(1500)] }

    expect(1 + 498 + 1).toBe(TELEGRAM_RICH_MESSAGE_MAX_BLOCKS)
    expect(1 + 499 + 1).toBe(TELEGRAM_RICH_MESSAGE_MAX_BLOCKS + 1)
    expect(telegramRichMessageSchema.safeParse(atLimit).success).toBe(true)
    expect(telegramRichMessageSchema.safeParse(overLimit).success).toBe(false)

    const workHeavyList = {
      blocks: [
        {
          type: "list",
          items: Array.from({ length: 25_001 }, (_, index) => ({
            blocks: [],
            label: String(index + 1),
          })),
        },
      ],
    }
    expect(telegramRichMessageSchema.safeParse(workHeavyList).success).toBe(
      false,
    )
  })

  it("accepts block nesting depth 16 and rejects depth 17", () => {
    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [nestedDetailsBlock(TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH)],
      }).success,
    ).toBe(true)
    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [
          nestedDetailsBlock(TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH + 1),
        ],
      }).success,
    ).toBe(false)
  })

  it("does not count an InputMedia discriminator as a block wrapper", () => {
    const photoBlock = {
      type: "photo",
      photo: {
        type: "photo",
        media: "https://example.com/photo.jpg",
      },
    }

    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [
          nestBlockInDetails(
            photoBlock,
            TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH,
          ),
        ],
      }).success,
    ).toBe(true)
    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [
          nestBlockInDetails(
            photoBlock,
            TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH + 1,
          ),
        ],
      }).success,
    ).toBe(false)
  })

  it("does not count a colliding provider type as a RichText wrapper", () => {
    const block = {
      ...paragraphBlock(),
      provider: {
        name: "example-provider",
        type: "bold",
      },
    }

    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [
          nestBlockInDetails(block, TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH),
        ],
      }).success,
    ).toBe(true)
  })

  it("combines table-cell RichText wrappers with their block depth", () => {
    const tableBlock = (text: unknown) => ({
      type: "table",
      cells: [[{ align: "left", text, valign: "top" }]],
    })
    const blockDepth = TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH - 1

    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [
          nestBlockInDetails(
            tableBlock({ type: "bold", text: "Cell" }),
            blockDepth,
          ),
        ],
      }).success,
    ).toBe(true)
    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [
          nestBlockInDetails(
            tableBlock({
              type: "bold",
              text: { type: "italic", text: "Cell" },
            }),
            blockDepth,
          ),
        ],
      }).success,
    ).toBe(false)
  })

  it("combines paragraph and RichText wrapper nesting in the depth limit", () => {
    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [
          paragraphWithRichTextDepth(TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH),
        ],
      }).success,
    ).toBe(true)
    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [
          paragraphWithRichTextDepth(
            TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH + 1,
          ),
        ],
      }).success,
    ).toBe(false)
  })

  it("does not count a text mention user as a formatting wrapper", () => {
    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [
          paragraphWithTextMentionDepth(
            TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH,
          ),
        ],
      }).success,
    ).toBe(true)
    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [
          paragraphWithTextMentionDepth(
            TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH + 1,
          ),
        ],
      }).success,
    ).toBe(false)
  })

  it("does not count container, InputMedia, or provider objects as formatting depth", () => {
    const value = {
      blocks: [
        {
          ...paragraphBlock(),
          metadata: nestedProviderMetadata(32),
        },
        {
          type: "list",
          items: [
            {
              blocks: [{ type: "divider" }],
              label: "1",
              provider: nestedProviderMetadata(32),
            },
          ],
        },
        {
          type: "table",
          cells: [
            [
              {
                align: "left",
                provider: nestedProviderMetadata(32),
                text: "Cell",
                valign: "top",
              },
            ],
          ],
        },
        {
          type: "photo",
          photo: {
            type: "photo",
            media: "https://example.com/photo.jpg",
            provider: nestedProviderMetadata(32),
          },
        },
      ],
    }

    expect(telegramRichMessageSchema.safeParse(value).success).toBe(true)
  })

  it("counts block credit as a textual leaf", () => {
    const atLimitCredit = "😀".repeat(
      TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS - 1,
    )
    const blockquote = (credit: string) => ({
      type: "blockquote",
      blocks: [paragraphBlock("x")],
      credit,
    })

    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [blockquote(atLimitCredit)],
      }).success,
    ).toBe(true)
    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [blockquote(`${atLimitCredit}😀`)],
      }).success,
    ).toBe(false)
  })

  it("accepts 20 table columns and rejects 21", () => {
    const atLimit = Array.from(
      { length: TELEGRAM_RICH_MESSAGE_MAX_TABLE_COLUMNS },
      (_, index) => ({
        align: "left",
        text: `Cell ${index}`,
        valign: "top",
      }),
    )

    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [{ type: "table", cells: [atLimit] }],
      }).success,
    ).toBe(true)
    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [
          {
            type: "table",
            cells: [
              [...atLimit, { align: "left", text: "Overflow", valign: "top" }],
            ],
          },
        ],
      }).success,
    ).toBe(false)
  })

  it("accepts 50 media items and rejects 51", () => {
    const atLimit = Array.from(
      { length: TELEGRAM_RICH_MESSAGE_MAX_MEDIA },
      (_, index) => mediaItem(`media_${index}`),
    )

    expect(
      telegramRichMessageSchema.safeParse({
        html: "<b>Media</b>",
        media: atLimit,
      }).success,
    ).toBe(true)
    expect(
      telegramRichMessageSchema.safeParse({
        html: "<b>Media</b>",
        media: [...atLimit, mediaItem("overflow")],
      }).success,
    ).toBe(false)
  })

  it("enforces media ID length and alphabet", () => {
    for (const id of [
      "a",
      "A0_-".repeat(TELEGRAM_RICH_MESSAGE_MAX_MEDIA_ID_LENGTH / 4),
    ]) {
      expect(
        telegramRichMessageSchema.safeParse({
          html: "<b>Media</b>",
          media: [mediaItem(id)],
        }).success,
        id,
      ).toBe(true)
    }

    for (const id of [
      "",
      "a".repeat(TELEGRAM_RICH_MESSAGE_MAX_MEDIA_ID_LENGTH + 1),
      "invalid.id",
      "invalid id",
    ]) {
      expect(
        telegramRichMessageSchema.safeParse({
          html: "<b>Media</b>",
          media: [mediaItem(id)],
        }).success,
        JSON.stringify(id),
      ).toBe(false)
    }
  })

  it("accepts only official media discriminators", () => {
    for (const type of ["animation", "audio", "photo", "video", "voice_note"]) {
      expect(
        telegramRichMessageSchema.safeParse({
          html: "<b>Media</b>",
          media: [mediaItem("media", type)],
        }).success,
        type,
      ).toBe(true)
    }

    expect(
      telegramRichMessageSchema.safeParse({
        html: "<b>Media</b>",
        media: [mediaItem("media", "document")],
      }).success,
    ).toBe(false)
  })

  it("round-trips Rich Message flags and media", () => {
    const value = {
      html: "<b>Media</b>",
      isRtl: true,
      skipEntityDetection: true,
      media: [mediaItem("photo_1")],
    }

    expect(telegramRichMessageSchema.parse(value)).toEqual(value)
  })

  it.each([
    ["final", telegramRichMessageSchema],
    ["draft", telegramRichDraftMessageSchema],
  ] as const)("returns detached canonical RichText in every established %s block slot", (_context, schema) => {
    const richText = (label: string) => [
      label,
      { type: "bold" as const, text: `${label}-nested` },
    ]
    const sources = {
      blockText: richText("block-text"),
      summary: richText("summary"),
      credit: richText("credit"),
      tableCaption: richText("table-caption"),
      cellText: richText("cell-text"),
      captionText: richText("caption-text"),
      captionCredit: richText("caption-credit"),
    }
    const nestedBlocks = [
      {
        type: "blockquote",
        blocks: [{ type: "paragraph", text: sources.blockText }],
        credit: sources.credit,
      },
    ]
    const sourceBlocks: Record<string, unknown>[] = [
      {
        type: "details",
        summary: sources.summary,
        blocks: nestedBlocks,
      },
      {
        type: "table",
        caption: sources.tableCaption,
        cells: [
          [
            {
              align: "left",
              text: sources.cellText,
              valign: "top",
            },
          ],
        ],
      },
      {
        type: "photo",
        caption: {
          text: sources.captionText,
          credit: sources.captionCredit,
        },
        photo: { type: "photo", media: "file-id" },
      },
    ]
    const expected = structuredClone({ blocks: sourceBlocks })

    const parsed = schema.parse({ blocks: sourceBlocks }) as {
      blocks: Record<string, unknown>[]
    }
    const parsedDetails = parsed.blocks[0] as {
      blocks: Record<string, unknown>[]
      summary: unknown
    }
    const parsedQuote = parsedDetails.blocks[0] as {
      blocks: Array<{ text: unknown }>
      credit: unknown
    }
    const parsedTable = parsed.blocks[1] as {
      caption: unknown
      cells: Array<Array<{ text: unknown }>>
    }
    const parsedPhoto = parsed.blocks[2] as {
      caption: { credit: unknown; text: unknown }
    }

    expect(parsed.blocks).not.toBe(sourceBlocks)
    expect(parsedDetails.blocks).not.toBe(nestedBlocks)
    expect(parsedQuote.blocks[0]?.text).not.toBe(sources.blockText)
    expect(parsedDetails.summary).not.toBe(sources.summary)
    expect(parsedQuote.credit).not.toBe(sources.credit)
    expect(parsedTable.caption).not.toBe(sources.tableCaption)
    expect(parsedTable.cells[0]?.[0]?.text).not.toBe(sources.cellText)
    expect(parsedPhoto.caption.text).not.toBe(sources.captionText)
    expect(parsedPhoto.caption.credit).not.toBe(sources.captionCredit)

    sourceBlocks.push({ type: "divider" })
    nestedBlocks.length = 0
    for (const source of Object.values(sources)) {
      source[0] = "mutated"
      ;(source[1] as { text: string }).text = "mutated"
      source.push("added")
    }

    expect(parsed).toEqual(expected)
    for (const value of [
      parsedQuote.blocks[0]?.text,
      parsedDetails.summary,
      parsedQuote.credit,
      parsedTable.caption,
      parsedTable.cells[0]?.[0]?.text,
      parsedPhoto.caption.text,
      parsedPhoto.caption.credit,
    ]) {
      expect(Object.getPrototypeOf(value)).toBe(Array.prototype)
      expect(Object.getPrototypeOf((value as unknown[])[1])).toBe(
        Object.prototype,
      )
    }
  })

  it.each([
    ["final", telegramRichMessageSchema],
    ["draft", telegramRichDraftMessageSchema],
  ] as const)("uses one descriptor snapshot for %s RichText validation, accounting, and output", (_context, schema) => {
    let ordinaryReads = 0
    let textDescriptorReads = 0
    const sourceText = new Proxy(
      { type: "bold", text: "captured" },
      {
        get: () => {
          ordinaryReads += 1
          throw new Error("ordinary RichText reads are poisoned")
        },
        getOwnPropertyDescriptor: (target, property) => {
          const descriptor = Reflect.getOwnPropertyDescriptor(target, property)
          if (property !== "text" || !descriptor || !("value" in descriptor)) {
            return descriptor
          }

          textDescriptorReads += 1
          return {
            ...descriptor,
            value:
              textDescriptorReads === 1 ? "captured" : "changed after capture",
          }
        },
      },
    )

    const result = schema.safeParse({
      blocks: [{ type: "paragraph", text: sourceText }],
    })

    expect(result.success).toBe(true)
    if (!result.success) {
      throw new Error("Expected descriptor-backed RichText to parse")
    }
    expect(result.data).toEqual({
      blocks: [{ type: "paragraph", text: { type: "bold", text: "captured" } }],
    })
    expect(textDescriptorReads).toBe(1)
    expect(ordinaryReads).toBe(0)
  })

  it.each([
    ["final", telegramRichMessageSchema],
    ["draft", telegramRichDraftMessageSchema],
  ] as const)("captures nested %s block, list, table, and caption containers once", (_context, schema) => {
    const nestedBlocks = throwAfterFirstIndexedRead([
      { type: "paragraph", text: "nested" },
    ])
    const listItems = throwAfterFirstIndexedRead([
      {
        blocks: throwAfterFirstIndexedRead([
          { type: "paragraph", text: "listed" },
        ]),
        label: "1",
      },
    ])
    const tableRows = throwAfterFirstIndexedRead([
      throwAfterFirstIndexedRead([
        { align: "left", text: "cell", valign: "top" },
      ]),
    ])
    let captionTextReads = 0
    const caption = new Proxy(
      { text: "caption", credit: "credit" },
      {
        get: (target, property, receiver) => {
          if (property === "text") {
            captionTextReads += 1
            if (captionTextReads > 1) {
              throw new Error("caption text was read after initial inspection")
            }
          }
          return Reflect.get(target, property, receiver)
        },
      },
    )
    const source = {
      blocks: [
        { type: "details", summary: "summary", blocks: nestedBlocks },
        { type: "list", items: listItems },
        { type: "table", caption: "table", cells: tableRows },
        {
          type: "photo",
          caption,
          photo: { type: "photo", media: "file-id" },
        },
      ],
    }

    let result: ReturnType<typeof schema.safeParse> | undefined
    expect(() => {
      result = schema.safeParse(source)
    }).not.toThrow()
    expect(result?.success).toBe(true)
    if (!result?.success) {
      throw new Error("Expected nested descriptor snapshots to parse")
    }
    expect(result.data).toEqual({
      blocks: [
        {
          type: "details",
          summary: "summary",
          blocks: [{ type: "paragraph", text: "nested" }],
        },
        {
          type: "list",
          items: [
            {
              blocks: [{ type: "paragraph", text: "listed" }],
              label: "1",
            },
          ],
        },
        {
          type: "table",
          caption: "table",
          cells: [[{ align: "left", text: "cell", valign: "top" }]],
        },
        {
          type: "photo",
          caption: { text: "caption", credit: "credit" },
          photo: { type: "photo", media: "file-id" },
        },
      ],
    })
    expect(result.data.blocks).not.toBe(source.blocks)
  })

  it("fails closed with normalized issues when nested snapshot traps throw", () => {
    const trappedMetadata = new Proxy(
      { provider: "telegram" },
      {
        ownKeys: () => {
          throw new Error("nested ownKeys trap failed")
        },
      },
    )

    for (const schema of [
      telegramRichMessageSchema,
      telegramRichDraftMessageSchema,
    ]) {
      let result: ReturnType<typeof schema.safeParse> | undefined
      expect(() => {
        result = schema.safeParse({
          blocks: [
            { type: "paragraph", text: "safe", metadata: trappedMetadata },
          ],
        })
      }).not.toThrow()
      expect(result?.success).toBe(false)
      if (result && !result.success) {
        expect(result.error.issues).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              code: "custom",
              message:
                "Rich Message extension fields must contain only JSON-compatible values",
            }),
          ]),
        )
      }
    }
  })

  it("keeps accessors and revoked proxies out of nested RichText slots", () => {
    let accessorReads = 0
    const text = ["safe"]
    Object.defineProperty(text, "0", {
      enumerable: true,
      get: () => {
        accessorReads += 1
        return "unsafe"
      },
    })

    for (const schema of [
      telegramRichMessageSchema,
      telegramRichDraftMessageSchema,
    ]) {
      expect(
        schema.safeParse({ blocks: [{ type: "paragraph", text }] }).success,
      ).toBe(false)

      const revoked = Proxy.revocable(["unsafe"], {})
      revoked.revoke()
      expect(
        schema.safeParse({
          blocks: [{ type: "paragraph", text: revoked.proxy }],
        }).success,
      ).toBe(false)
    }
    expect(accessorReads).toBe(0)
  })

  it("rejects dangerous own property keys in Rich Message JSON", () => {
    for (const key of ["__proto__", "prototype", "constructor"]) {
      const metadata = JSON.parse(`{"${key}":{"polluted":true}}`) as unknown
      const result = telegramRichMessageSchema.safeParse({
        blocks: [{ ...paragraphBlock(), metadata }],
      })

      expect(result.success, key).toBe(false)
      if (!result.success) {
        expect(
          result.error.issues.some((issue) => issue.path.includes(key)),
          key,
        ).toBe(true)
      }
    }
  })

  it("rejects non-JSON values in Rich Message extension fields", () => {
    const cases = [
      ["undefined", undefined],
      ["function", () => "not JSON"],
      ["symbol", Symbol("not-json")],
      ["bigint", BigInt(1)],
      ["NaN", Number.NaN],
      ["Infinity", Number.POSITIVE_INFINITY],
      ["negative Infinity", Number.NEGATIVE_INFINITY],
    ] as const

    for (const [name, metadata] of cases) {
      expect(
        telegramRichMessageSchema.safeParse({
          blocks: [{ ...paragraphBlock(), metadata }],
        }).success,
        name,
      ).toBe(false)
    }
  })

  it("rejects circular Rich Message extension fields", () => {
    const metadata: Record<string, unknown> = {}
    metadata.self = metadata

    expect(
      telegramRichMessageSchema.safeParse({
        blocks: [{ ...paragraphBlock(), metadata }],
      }).success,
    ).toBe(false)
  })

  it("round-trips valid unknown JSON fields", () => {
    const value = {
      blocks: [
        {
          ...paragraphBlock(),
          metadata: {
            enabled: true,
            fallback: null,
            retries: 3,
            tags: ["telegram", 7, false, { nested: "value" }],
          },
          provider: {
            endpoint: "https://cdn.example.com",
            name: "example-cdn",
          },
        },
      ],
    }

    expect(telegramRichMessageSchema.parse(value)).toEqual(value)
  })

  it("rejects raw JSON deeper than 64 levels", () => {
    expect(
      telegramInputRichBlockSchema.safeParse({
        type: "paragraph",
        metadata: jsonValueAtDepth(RAW_JSON_MAX_DEPTH - 1),
      }).success,
    ).toBe(true)
    expect(
      telegramInputRichBlockSchema.safeParse({
        type: "paragraph",
        metadata: jsonValueAtDepth(RAW_JSON_MAX_DEPTH),
      }).success,
    ).toBe(false)
  })

  it("rejects raw JSON with more than 50,000 expanded objects", () => {
    const metadata = Array.from({ length: RAW_JSON_MAX_NODES + 1 }, () => ({}))

    expect(
      telegramInputRichBlockSchema.safeParse({
        type: "paragraph",
        metadata,
      }).success,
    ).toBe(false)
  })

  it("rejects raw JSON with more than 100,000 properties", () => {
    const metadata: Record<string, null> = {}
    for (let index = 0; index <= RAW_JSON_MAX_PROPERTIES; index += 1) {
      metadata[`property_${index}`] = null
    }

    expect(
      telegramInputRichBlockSchema.safeParse({
        type: "paragraph",
        metadata,
      }).success,
    ).toBe(false)
  })

  it("rejects more than 1,000,000 raw string code points", () => {
    expect(
      telegramInputRichBlockSchema.safeParse({
        type: "paragraph",
        metadata: "😀".repeat(RAW_JSON_MAX_STRING_CODE_POINTS + 1),
      }).success,
    ).toBe(false)
  })

  it("rejects repeated object identities as non-tree JSON", () => {
    const shared = { provider: "shared" }

    expect(
      telegramInputRichBlockSchema.safeParse({
        type: "paragraph",
        first: shared,
        second: shared,
      }).success,
    ).toBe(false)
  })

  it("rejects Array subclass instances", () => {
    class ProviderArray extends Array<unknown> {}

    expect(
      telegramInputRichBlockSchema.safeParse({
        type: "paragraph",
        metadata: new ProviderArray("provider"),
      }).success,
    ).toBe(false)
  })

  it("rejects arrays with replaced prototypes", () => {
    const nullPrototypeArray = ["provider"]
    Object.setPrototypeOf(nullPrototypeArray, null)
    const customPrototypeArray = ["provider"]
    Object.setPrototypeOf(customPrototypeArray, Object.create(Array.prototype))

    for (const metadata of [nullPrototypeArray, customPrototypeArray]) {
      expect(
        telegramInputRichBlockSchema.safeParse({
          type: "paragraph",
          metadata,
        }).success,
      ).toBe(false)
    }
  })

  it("rejects arrays with inherited dangerous keys", () => {
    const customPrototype = Object.create(Array.prototype)
    Object.defineProperty(customPrototype, "prototype", {
      enumerable: true,
      value: { polluted: true },
    })
    const metadata = ["provider"]
    Object.setPrototypeOf(metadata, customPrototype)

    expect(
      telegramInputRichBlockSchema.safeParse({
        type: "paragraph",
        metadata,
      }).success,
    ).toBe(false)
  })

  it("accepts normal JSON arrays", () => {
    const value = {
      type: "paragraph",
      metadata: [null, true, 3, "provider", { nested: ["value"] }],
    }

    expect(telegramInputRichBlockSchema.parse(value)).toEqual(value)
  })

  it("applies safe JSON validation to standalone media schemas", () => {
    const metadata: Record<string, unknown> = {}
    metadata.self = metadata

    expect(
      telegramInputRichMessageMediaSchema.safeParse({
        id: "photo_1",
        media: {
          type: "photo",
          media: "https://example.com/photo.jpg",
          metadata,
        },
      }).success,
    ).toBe(false)
  })

  it("rejects grossly oversized top-level block arrays", () => {
    const grossCount = TELEGRAM_RICH_MESSAGE_MAX_BLOCKS * 3
    const value = {
      blocks: Array.from({ length: grossCount }, () => ({
        type: "divider",
      })),
    }

    expect(telegramRichMessageSchema.safeParse(value).success).toBe(false)
  })

  it("allows thinking blocks only in drafts, including when nested", () => {
    const cases = [
      { blocks: [{ type: "thinking", text: "Thinking" }] },
      {
        blocks: [
          detailsBlock([
            detailsBlock([{ type: "thinking", text: "Thinking" }]),
          ]),
        ],
      },
    ]

    for (const value of cases) {
      expect(telegramRichDraftMessageSchema.safeParse(value).success).toBe(true)
      expect(telegramRichMessageSchema.safeParse(value).success).toBe(false)
    }
  })

  it("rejects attach references in official InputFile keys from drafts recursively", () => {
    for (const key of ["media", "thumbnail", "cover"]) {
      const value = {
        blocks: [
          {
            ...paragraphBlock(),
            metadata: {
              provider: {
                inputFile: { [key]: `attach://${key}` },
              },
            },
          },
        ],
      }

      expect(telegramRichMessageSchema.safeParse(value).success, key).toBe(true)
      expect(telegramRichDraftMessageSchema.safeParse(value).success, key).toBe(
        false,
      )
    }
  })

  it("allows attach references in final InputMedia objects", () => {
    const value = {
      html: "<b>Media</b>",
      media: [
        {
          id: "photo_1",
          media: {
            type: "video",
            media: "attach://photo",
            thumbnail: "attach://thumbnail",
            cover: "attach://cover",
          },
        },
      ],
    }

    expect(telegramRichMessageSchema.safeParse(value).success).toBe(true)
    expect(telegramRichDraftMessageSchema.safeParse(value).success).toBe(false)
  })

  it("allows literal attach text in drafts and final messages", () => {
    const value = {
      blocks: [paragraphBlock("Upload with attach://filename")],
    }

    expect(telegramRichMessageSchema.safeParse(value).success).toBe(true)
    expect(telegramRichDraftMessageSchema.safeParse(value).success).toBe(true)
  })

  it("keeps exactly one html, markdown, or blocks representation in drafts", () => {
    for (const value of [
      { html: "<b>Hello</b>" },
      { markdown: "**Hello**" },
      { blocks: [paragraphBlock()] },
    ]) {
      expect(telegramRichDraftMessageSchema.safeParse(value).success).toBe(true)
    }

    for (const value of [
      {},
      { html: "<b>Hello</b>", markdown: "**Hello**" },
      { html: "<b>Hello</b>", blocks: [paragraphBlock()] },
      { markdown: "**Hello**", blocks: [paragraphBlock()] },
    ]) {
      expect(telegramRichDraftMessageSchema.safeParse(value).success).toBe(
        false,
      )
    }
  })
})
