import { describe, expect, it, vi } from "vitest"
import {
  TELEGRAM_CAPTION_MAX_ENTITIES,
  TELEGRAM_CAPTION_MAX_FORMATTED_SOURCE_UTF16_CODE_UNITS,
  TELEGRAM_CAPTION_MAX_TEXT_UTF16_CODE_UNITS,
  TELEGRAM_MESSAGE_MAX_ENTITIES,
  TELEGRAM_MESSAGE_MAX_FORMATTED_SOURCE_UTF16_CODE_UNITS,
  TELEGRAM_MESSAGE_MAX_TEXT_UTF16_CODE_UNITS,
  TELEGRAM_URL_MAX_LENGTH,
  telegramButtonAppearanceSchema,
  telegramCaptionOptionsSchema,
  telegramCustomEmojiIdSchema,
  telegramDraftSequenceSchema,
  telegramLinkPreviewOptionsSchema,
  telegramMessageBlockSchema,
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
const MESSAGE_TEXT_MAX_UTF16_CODE_UNITS = 4096
const CAPTION_TEXT_MAX_UTF16_CODE_UNITS = 1024
const URL_MAX_LENGTH = 2048
const MESSAGE_FORMATTED_SOURCE_MAX_UTF16_CODE_UNITS = 16_384
const CAPTION_FORMATTED_SOURCE_MAX_UTF16_CODE_UNITS = 4096
const MESSAGE_MAX_ENTITIES = 4096
const CAPTION_MAX_ENTITIES = 1024
const realisticCustomEmojiId = "5368324170671202286"

const telegramConventionalExports = {
  TELEGRAM_CAPTION_MAX_ENTITIES,
  TELEGRAM_CAPTION_MAX_FORMATTED_SOURCE_UTF16_CODE_UNITS,
  TELEGRAM_CAPTION_MAX_TEXT_UTF16_CODE_UNITS,
  TELEGRAM_MESSAGE_MAX_ENTITIES,
  TELEGRAM_MESSAGE_MAX_FORMATTED_SOURCE_UTF16_CODE_UNITS,
  TELEGRAM_MESSAGE_MAX_TEXT_UTF16_CODE_UNITS,
  TELEGRAM_URL_MAX_LENGTH,
  telegramCustomEmojiIdSchema,
}

const makeEntities = (count: number) =>
  Array.from({ length: count }, () => ({
    type: "bold" as const,
    offset: 0,
    length: 1,
  }))

const withCustomArrayPrototype = <Item>(items: Item[]): Item[] => {
  Object.setPrototypeOf(items, Object.create(Array.prototype))
  return items
}

const createDescriptorSnapshotEntities = () => {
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
  const source = new Proxy(target, {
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

  return {
    capturedEntity,
    descriptorReads,
    getOrdinaryReads: () => ordinaryReads,
    getOwnKeyReads: () => ownKeyReads,
    getPrototypeReads: () => prototypeReads,
    source,
    target,
  }
}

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

const boundedTextConsumers = [
  [
    "message text",
    MESSAGE_TEXT_MAX_UTF16_CODE_UNITS,
    (value: string) =>
      telegramMessageBlockSchema.safeParse({ text: value, entities: [] }),
  ],
  [
    "caption text",
    CAPTION_TEXT_MAX_UTF16_CODE_UNITS,
    (value: string) => telegramCaptionOptionsSchema.safeParse({ text: value }),
  ],
  [
    "message formatted source",
    MESSAGE_FORMATTED_SOURCE_MAX_UTF16_CODE_UNITS,
    (value: string) => telegramMessageOptionsSchema.safeParse({ html: value }),
  ],
  [
    "caption formatted source",
    CAPTION_FORMATTED_SOURCE_MAX_UTF16_CODE_UNITS,
    (value: string) => telegramCaptionOptionsSchema.safeParse({ html: value }),
  ],
] as const

describe("Telegram conventional option limits", () => {
  it("exports explicit finite conventional limits and the custom emoji schema", () => {
    expect({
      messageText:
        telegramConventionalExports.TELEGRAM_MESSAGE_MAX_TEXT_UTF16_CODE_UNITS,
      captionText:
        telegramConventionalExports.TELEGRAM_CAPTION_MAX_TEXT_UTF16_CODE_UNITS,
      url: telegramConventionalExports.TELEGRAM_URL_MAX_LENGTH,
      messageFormattedSource:
        telegramConventionalExports.TELEGRAM_MESSAGE_MAX_FORMATTED_SOURCE_UTF16_CODE_UNITS,
      captionFormattedSource:
        telegramConventionalExports.TELEGRAM_CAPTION_MAX_FORMATTED_SOURCE_UTF16_CODE_UNITS,
      messageEntities:
        telegramConventionalExports.TELEGRAM_MESSAGE_MAX_ENTITIES,
      captionEntities:
        telegramConventionalExports.TELEGRAM_CAPTION_MAX_ENTITIES,
    }).toEqual({
      messageText: MESSAGE_TEXT_MAX_UTF16_CODE_UNITS,
      captionText: CAPTION_TEXT_MAX_UTF16_CODE_UNITS,
      url: URL_MAX_LENGTH,
      messageFormattedSource: MESSAGE_FORMATTED_SOURCE_MAX_UTF16_CODE_UNITS,
      captionFormattedSource: CAPTION_FORMATTED_SOURCE_MAX_UTF16_CODE_UNITS,
      messageEntities: MESSAGE_MAX_ENTITIES,
      captionEntities: CAPTION_MAX_ENTITIES,
    })
    expect(
      telegramConventionalExports.telegramCustomEmojiIdSchema,
    ).toBeDefined()
  })
})

describe("bounded Telegram string prechecks", () => {
  it.each(
    boundedTextConsumers,
  )("accepts the %s UTF-16 limit and rejects one more code unit", (label, maximum, parse) => {
    expect(parse("x".repeat(maximum)).success, label).toBe(true)
    expect(parse("x".repeat(maximum + 1)).success, label).toBe(false)
  })

  it.each(
    boundedTextConsumers,
  )("rejects oversized %s without invoking the non-blank trim check", (label, maximum, parse) => {
    const oversized = "x".repeat(maximum + 1)
    const originalTrim = String.prototype.trim
    let oversizedTrimCalls = 0
    const trimSpy = vi
      .spyOn(String.prototype, "trim")
      .mockImplementation(function (this: string) {
        if (String(this) === oversized) {
          oversizedTrimCalls += 1
        }
        return originalTrim.call(this)
      })

    try {
      expect(parse(oversized).success, label).toBe(false)
      expect(oversizedTrimCalls, label).toBe(0)
    } finally {
      trimSpy.mockRestore()
    }
  })

  it("rejects an oversized custom emoji ID before its decimal regex", () => {
    const oversized = "1".repeat(20)
    const originalRegexTest = RegExp.prototype.test
    let oversizedRegexCalls = 0
    const regexSpy = vi
      .spyOn(RegExp.prototype, "test")
      .mockImplementation(function (this: RegExp, value: string) {
        if (this.source === "^[1-9][0-9]*$" && value === oversized) {
          oversizedRegexCalls += 1
        }
        return originalRegexTest.call(this, value)
      })

    try {
      expect(
        telegramCustomEmojiIdSchema.safeParse("1".repeat(19)).success,
      ).toBe(true)
      expect(telegramCustomEmojiIdSchema.safeParse(oversized).success).toBe(
        false,
      )
      expect(oversizedRegexCalls).toBe(0)
    } finally {
      regexSpy.mockRestore()
    }
  })

  it("bounds opaque IDs before trim and code-point scanning", () => {
    const oversized = "x".repeat(513)
    const originalTrim = String.prototype.trim
    const originalCharCodeAt = String.prototype.charCodeAt
    let oversizedTrimCalls = 0
    let oversizedCharCodeReads = 0
    const trimSpy = vi
      .spyOn(String.prototype, "trim")
      .mockImplementation(function (this: string) {
        if (String(this) === oversized) {
          oversizedTrimCalls += 1
        }
        return originalTrim.call(this)
      })
    const charCodeAtSpy = vi
      .spyOn(String.prototype, "charCodeAt")
      .mockImplementation(function (this: string, index: number) {
        if (String(this) === oversized) {
          oversizedCharCodeReads += 1
        }
        return originalCharCodeAt.call(this, index)
      })

    try {
      expect(
        telegramMessageOptionsSchema.safeParse({ messageEffectId: oversized })
          .success,
      ).toBe(false)
      expect({ oversizedCharCodeReads, oversizedTrimCalls }).toEqual({
        oversizedCharCodeReads: 0,
        oversizedTrimCalls: 0,
      })
    } finally {
      charCodeAtSpy.mockRestore()
      trimSpy.mockRestore()
    }
  })

  it("preserves opaque ID code-point limits at the UTF-16 precheck edge", () => {
    expect(
      telegramMessageOptionsSchema.safeParse({
        messageEffectId: "x".repeat(256),
      }).success,
    ).toBe(true)
    expect(
      telegramMessageOptionsSchema.safeParse({
        messageEffectId: "x".repeat(257),
      }).success,
    ).toBe(false)
    expect(
      telegramMessageOptionsSchema.safeParse({
        messageEffectId: astralEmoji.repeat(256),
      }).success,
    ).toBe(true)
    expect(
      telegramMessageOptionsSchema.safeParse({
        messageEffectId: `${astralEmoji.repeat(256)}x`,
      }).success,
    ).toBe(false)
  })
})

describe("bounded Telegram option entity arrays", () => {
  const consumers = [
    [
      "message options",
      (entities: unknown) =>
        telegramMessageOptionsSchema.safeParse({ entities }),
    ],
    [
      "caption options",
      (entities: unknown) =>
        telegramCaptionOptionsSchema.safeParse({ text: "x", entities }),
    ],
  ] as const

  it("parses one descriptor snapshot without ordinary array reads", () => {
    for (const [label, parse] of consumers) {
      const fixture = createDescriptorSnapshotEntities()

      const result = parse(fixture.source)

      expect(fixture.getOrdinaryReads(), label).toBe(0)
      expect(fixture.getPrototypeReads(), label).toBe(1)
      expect(fixture.getOwnKeyReads(), label).toBe(1)
      expect(fixture.descriptorReads, label).toEqual(
        new Map<PropertyKey, number>([
          ["length", 1],
          ["0", 1],
        ]),
      )
      expect(result.success, label).toBe(true)
      if (!result.success) {
        throw new Error(`Expected ${label} descriptor snapshot to parse`)
      }

      const parsedEntities = (result.data as { entities?: unknown[] }).entities
      if (!parsedEntities) {
        throw new Error(`Expected ${label} to contain parsed entities`)
      }
      expect(Object.is(parsedEntities, fixture.source), label).toBe(false)
      expect(Object.getPrototypeOf(parsedEntities), label).toBe(Array.prototype)
      expect(Reflect.ownKeys(parsedEntities), label).toEqual(["0", "length"])

      fixture.target[0] = { type: "italic", offset: 99, length: 99 }
      fixture.capturedEntity.type = "italic"
      fixture.capturedEntity.offset = 99
      fixture.capturedEntity.length = 99

      expect(parsedEntities, label).toEqual([
        { type: "bold", offset: 0, length: 1 },
      ])
      expect(fixture.getOrdinaryReads(), label).toBe(0)
    }
  })

  it("fails closed when array inspection traps throw or the proxy is revoked", () => {
    for (const [label, parse] of consumers) {
      const ownKeysTrap = new Proxy(makeEntities(1), {
        ownKeys: () => {
          throw new Error("ownKeys trap failed")
        },
      })
      const descriptorTrap = new Proxy(makeEntities(1), {
        getOwnPropertyDescriptor: () => {
          throw new Error("descriptor trap failed")
        },
      })
      const prototypeTrap = new Proxy(makeEntities(1), {
        getPrototypeOf: () => {
          throw new Error("prototype trap failed")
        },
      })
      const revoked = Proxy.revocable(makeEntities(1), {})
      revoked.revoke()

      for (const entities of [
        ownKeysTrap,
        descriptorTrap,
        prototypeTrap,
        revoked.proxy,
      ]) {
        const result = parse(entities)

        expect(result.success, label).toBe(false)
      }
    }
  })

  it("rejects sparse, accessor, extra-key, symbol-keyed, and custom arrays", () => {
    for (const [label, parse] of consumers) {
      let accessorReads = 0
      const accessorEntities: unknown[] = []
      Object.defineProperty(accessorEntities, "0", {
        configurable: true,
        enumerable: true,
        get: () => {
          accessorReads += 1
          return validEntities[0]
        },
      })

      const extraKeyEntities = makeEntities(1) as ReturnType<
        typeof makeEntities
      > & { extra?: boolean }
      extraKeyEntities.extra = true

      const symbolKeyEntities = makeEntities(1)
      Object.defineProperty(symbolKeyEntities, Symbol("extra"), { value: true })

      for (const entities of [
        new Array(1),
        accessorEntities,
        extraKeyEntities,
        symbolKeyEntities,
        withCustomArrayPrototype(makeEntities(1)),
      ]) {
        expect(parse(entities).success, label).toBe(false)
      }
      expect(accessorReads, label).toBe(0)
    }
  })
})

describe("telegramMessageOptionsSchema", () => {
  it("round-trips the full persisted camelCase options shape", () => {
    const input = {
      richMessage: validRichMessage,
      caption: {
        text: "Hello",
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

  it("bounds raw HTML source without treating markup length as rendered length", () => {
    const renderedLimitWithMarkup = `<b>${"x".repeat(
      MESSAGE_TEXT_MAX_UTF16_CODE_UNITS,
    )}</b>`
    const atSourceLimit = "x".repeat(
      MESSAGE_FORMATTED_SOURCE_MAX_UTF16_CODE_UNITS,
    )

    expect(
      telegramMessageOptionsSchema.safeParse({ html: renderedLimitWithMarkup })
        .success,
    ).toBe(true)
    expect(
      telegramMessageOptionsSchema.safeParse({ html: atSourceLimit }).success,
    ).toBe(true)
    expect(
      telegramMessageOptionsSchema.safeParse({ html: `${atSourceLimit}x` })
        .success,
    ).toBe(false)
  })

  it("accepts the entity-array limit and rejects one more entity", () => {
    expect(
      telegramMessageOptionsSchema.safeParse({
        entities: makeEntities(MESSAGE_MAX_ENTITIES),
      }).success,
    ).toBe(true)
    expect(
      telegramMessageOptionsSchema.safeParse({
        entities: makeEntities(MESSAGE_MAX_ENTITIES + 1),
      }).success,
    ).toBe(false)
  })

  it("rejects sparse and custom-prototype message entity arrays", () => {
    const sparseEntities = new Array(MESSAGE_MAX_ENTITIES)
    const prototypeEntities = withCustomArrayPrototype(makeEntities(1))

    for (const entities of [sparseEntities, prototypeEntities]) {
      expect(telegramMessageOptionsSchema.safeParse({ entities }).success).toBe(
        false,
      )
    }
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

  it("accepts canonical explicit-text captions with entities", () => {
    const input = {
      text: "Hello",
      entities: validEntities,
      hasSpoiler: false,
      showCaptionAboveMedia: false,
    }

    expect(telegramCaptionOptionsSchema.parse(input)).toEqual(input)
  })

  it("accepts explicit caption text without entities", () => {
    const input = { text: "Plain caption" }

    expect(telegramCaptionOptionsSchema.parse(input)).toEqual(input)
  })

  it("allows caption media settings without a text representation", () => {
    const input = {
      hasSpoiler: true,
      showCaptionAboveMedia: false,
    }

    expect(telegramCaptionOptionsSchema.parse(input)).toEqual(input)
  })

  it("counts explicit caption text in UTF-16 code units", () => {
    const atLimit = astralEmoji.repeat(
      CAPTION_TEXT_MAX_UTF16_CODE_UNITS / astralEmoji.length,
    )

    expect(
      telegramCaptionOptionsSchema.safeParse({ text: atLimit }).success,
    ).toBe(true)
    expect(
      telegramCaptionOptionsSchema.safeParse({ text: `${atLimit}x` }).success,
    ).toBe(false)
  })

  it("bounds raw caption HTML without equating source and rendered lengths", () => {
    const renderedLimitWithMarkup = `<b>${"x".repeat(
      CAPTION_TEXT_MAX_UTF16_CODE_UNITS,
    )}</b>`
    const atSourceLimit = "x".repeat(
      CAPTION_FORMATTED_SOURCE_MAX_UTF16_CODE_UNITS,
    )

    expect(
      telegramCaptionOptionsSchema.safeParse({ html: renderedLimitWithMarkup })
        .success,
    ).toBe(true)
    expect(
      telegramCaptionOptionsSchema.safeParse({ html: atSourceLimit }).success,
    ).toBe(true)
    expect(
      telegramCaptionOptionsSchema.safeParse({ html: `${atSourceLimit}x` })
        .success,
    ).toBe(false)
  })

  it("requires exact text whenever caption entities are present", () => {
    expect(
      telegramCaptionOptionsSchema.safeParse({ entities: validEntities })
        .success,
    ).toBe(false)
  })

  it("validates caption entity ranges against the exact UTF-16 text", () => {
    expect(
      telegramCaptionOptionsSchema.safeParse({
        text: "A😀B",
        entities: [{ type: "bold", offset: 1, length: 2 }],
      }).success,
    ).toBe(true)

    for (const entities of [
      [{ type: "bold" as const, offset: 1, length: 1 }],
      [{ type: "bold" as const, offset: 2, length: 1 }],
      [{ type: "bold" as const, offset: 3, length: 2 }],
    ]) {
      expect(
        telegramCaptionOptionsSchema.safeParse({ text: "A😀B", entities })
          .success,
      ).toBe(false)
    }
  })

  it("accepts nested caption entities and rejects crossing ranges", () => {
    expect(
      telegramCaptionOptionsSchema.safeParse({
        text: "abcd",
        entities: [
          { type: "bold", offset: 0, length: 4 },
          { type: "italic", offset: 1, length: 2 },
        ],
      }).success,
    ).toBe(true)
    expect(
      telegramCaptionOptionsSchema.safeParse({
        text: "abcd",
        entities: [
          { type: "bold", offset: 0, length: 3 },
          { type: "italic", offset: 2, length: 2 },
        ],
      }).success,
    ).toBe(false)
  })

  it("uses message entity type-nesting rules for explicit captions", () => {
    expect(
      telegramCaptionOptionsSchema.safeParse({
        text: "abcdef",
        entities: [
          { type: "blockquote", offset: 0, length: 6 },
          { type: "bold", offset: 1, length: 4 },
        ],
      }).success,
    ).toBe(true)
    expect(
      telegramCaptionOptionsSchema.safeParse({
        text: "abcdef",
        entities: [
          { type: "mention", offset: 0, length: 6 },
          { type: "url", offset: 1, length: 4 },
        ],
      }).success,
    ).toBe(false)
  })

  it("accepts the caption entity limit and rejects one more entity", () => {
    expect(
      telegramCaptionOptionsSchema.safeParse({
        text: "x",
        entities: makeEntities(CAPTION_MAX_ENTITIES),
      }).success,
    ).toBe(true)
    expect(
      telegramCaptionOptionsSchema.safeParse({
        text: "x",
        entities: makeEntities(CAPTION_MAX_ENTITIES + 1),
      }).success,
    ).toBe(false)
  })

  it("rejects sparse and custom-prototype caption entity arrays", () => {
    const sparseEntities = new Array(CAPTION_MAX_ENTITIES)
    const prototypeEntities = withCustomArrayPrototype(makeEntities(1))

    for (const entities of [sparseEntities, prototypeEntities]) {
      expect(
        telegramCaptionOptionsSchema.safeParse({ text: "x", entities }).success,
      ).toBe(false)
    }
  })

  it.each([
    {
      html: "<b>Caption</b>",
      text: "Caption",
    },
    {
      html: "<b>Caption</b>",
      text: "Caption",
      entities: validEntities,
    },
  ])("rejects combining caption HTML with explicit text %#", (input) => {
    expect(telegramCaptionOptionsSchema.safeParse(input).success).toBe(false)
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

  it("accepts a 2048-character preview URL and rejects one character more", () => {
    const prefix = "https://example.com/"
    const atLimit = `${prefix}${"x".repeat(URL_MAX_LENGTH - prefix.length)}`

    expect(atLimit).toHaveLength(URL_MAX_LENGTH)
    expect(
      telegramLinkPreviewOptionsSchema.safeParse({ url: atLimit }).success,
    ).toBe(true)
    expect(
      telegramLinkPreviewOptionsSchema.safeParse({ url: `${atLimit}x` })
        .success,
    ).toBe(false)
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
    "1",
    realisticCustomEmojiId,
    "9223372036854775807",
  ])("preserves a valid decimal 64-bit custom emoji ID (%s)", (iconCustomEmojiId) => {
    const input = { iconCustomEmojiId }

    expect(telegramButtonAppearanceSchema.parse(input)).toEqual(input)
  })

  it.each([
    "",
    "0",
    "emoji-123",
    "+1",
    "-1",
    " 5368324170671202286",
    "5368324170671202286 ",
    "9223372036854775808",
  ])("rejects the custom emoji ID %#", (iconCustomEmojiId) => {
    expect(
      telegramButtonAppearanceSchema.safeParse({ iconCustomEmojiId }).success,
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
