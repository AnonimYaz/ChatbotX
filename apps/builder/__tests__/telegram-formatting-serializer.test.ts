import { describe, expect, test, vi } from "vitest"
import {
  serializeFormattedText,
  TELEGRAM_FORMATTED_TEXT_LIMITS,
} from "@/features/telegram/lib/serialize-formatted-text"

const BLOCKQUOTE_NESTING_ERROR_PATTERN = /blockquote|nest/i
const CIRCULAR_ERROR_PATTERN = /circular/i
const COMPATIBILITY_ERROR_PATTERN = /compatible|mark|anchor|code|nest/i
const DATA_PROPERTY_ERROR_PATTERN = /data|property|document/i
const DENSE_ARRAY_ERROR_PATTERN = /dense|array|content/i

const EMOJI_ID_ERROR_PATTERN = /emoji.*ID/i
const LANGUAGE_ERROR_PATTERN = /language/i
const LINK_ERROR_PATTERN = /link|URL|target/i
const LOCALIZED_TIME_ERROR_PATTERN = /localized time|format|Unix/i
const MARK_ERROR_PATTERN = /mark/i
const NODE_ERROR_PATTERN = /node/i
const NODE_WORK_ERROR_PATTERN = /node|work/i
const OUTPUT_LENGTH_ERROR_PATTERN = /output|html|plain|length/i
const SYMBOL_PROPERTY_ERROR_PATTERN = /symbol|property|document/i
const TEXT_WORK_ERROR_PATTERN = /text|work|length/i
const UTF_16_ERROR_PATTERN = /UTF-16|surrogate/i
const REPEATED_IDENTITY_ERROR_PATTERN = /repeated object identity/i

const documentWith = (content: unknown[]) => ({ type: "doc", content })
const paragraphWith = (content: unknown[]) => ({ type: "paragraph", content })
const textWith = (text: string, marks?: unknown[]) => ({
  type: "text",
  text,
  ...(marks ? { marks } : {}),
})

describe("serializeFormattedText", () => {
  test("serializes nested Telegram formatting in mark order with a plain fallback", () => {
    const document = documentWith([
      paragraphWith([
        textWith("<Hello & ", [
          { type: "bold" },
          { type: "italic" },
          { type: "underline" },
          { type: "strike" },
          { type: "spoiler" },
        ]),
        { type: "hardBreak" },
        textWith("docs", [
          {
            type: "link",
            attrs: { href: "https://example.com/docs?x=1&y=2" },
          },
        ]),
        textWith(" Ada & Bob", [
          { type: "textMention", attrs: { userId: "42" } },
        ]),
        textWith(" x < y && z", [{ type: "code" }]),
      ]),
      {
        type: "codeBlock",
        attrs: { language: "typescript" },
        content: [textWith("if (left < right && ready) {\n  run()\n}")],
      },
      {
        type: "blockquote",
        content: [
          paragraphWith([textWith("quoted")]),
          paragraphWith([textWith("next")]),
        ],
      },
      {
        type: "blockquote",
        attrs: { expandable: true },
        content: [paragraphWith([textWith("hidden")])],
      },
    ])

    const result = serializeFormattedText(document)

    expect(result).toEqual({
      html: [
        "<b><i><u><s><tg-spoiler>&lt;Hello &amp; </tg-spoiler></s></u></i></b>",
        '<a href="https://example.com/docs?x=1&amp;y=2">docs</a><a href="tg://user?id=42"> Ada &amp; Bob</a><code> x &lt; y &amp;&amp; z</code>',
        '<pre><code class="language-typescript">if (left &lt; right &amp;&amp; ready) {\n  run()\n}</code></pre>',
        "<blockquote>quoted\nnext</blockquote>",
        "<blockquote expandable>hidden</blockquote>",
      ].join("\n"),
      plainText: [
        "<Hello & \ndocs Ada & Bob x < y && z",
        "if (left < right && ready) {\n  run()\n}",
        "quoted\nnext",
        "hidden",
      ].join("\n"),
    })
    expect(Object.isFrozen(result)).toBe(true)
  })

  test("keeps the declared outer-to-inner order for nested marks", () => {
    const document = documentWith([
      paragraphWith([
        textWith("ordered", [{ type: "italic" }, { type: "bold" }]),
      ]),
    ])

    expect(serializeFormattedText(document).html).toBe("<i><b>ordered</b></i>")
  })

  test("keeps supported style and anchor nesting byte-identical", () => {
    const document = documentWith([
      paragraphWith([
        textWith("stable & linked", [
          { type: "bold" },
          { type: "link", attrs: { href: "https://example.com/stable" } },
          { type: "italic" },
        ]),
      ]),
    ])

    expect(serializeFormattedText(document).html).toBe(
      '<b><a href="https://example.com/stable"><i>stable &amp; linked</i></a></b>',
    )
  })

  test.each<[string, unknown[]]>([
    [
      "a link and text mention",
      [
        { type: "link", attrs: { href: "https://example.com/one" } },
        { type: "textMention", attrs: { userId: "42" } },
      ],
    ],
    [
      "two links",
      [
        { type: "link", attrs: { href: "https://example.com/one" } },
        { type: "link", attrs: { href: "https://example.com/two" } },
      ],
    ],
    [
      "two text mentions",
      [
        { type: "textMention", attrs: { userId: "42" } },
        { type: "textMention", attrs: { userId: "43" } },
      ],
    ],
  ])("rejects overlapping anchor-producing marks: %s", (_label, marks) => {
    const document = documentWith([paragraphWith([textWith("nested", marks)])])

    expect(() => serializeFormattedText(document)).toThrow(
      COMPATIBILITY_ERROR_PATTERN,
    )
  })

  test.each<[string, unknown]>([
    ["bold", { type: "bold" }],
    ["italic", { type: "italic" }],
    ["underline", { type: "underline" }],
    ["strike", { type: "strike" }],
    ["spoiler", { type: "spoiler" }],
    ["link", { type: "link", attrs: { href: "https://example.com" } }],
    ["text mention", { type: "textMention", attrs: { userId: "42" } }],
    ["custom emoji", { type: "customEmoji", attrs: { emojiId: "1" } }],
    [
      "localized time",
      { type: "localizedTime", attrs: { format: "r", unix: 1 } },
    ],
  ])("rejects code combined with the %s mark", (_label, otherMark) => {
    const document = documentWith([
      paragraphWith([textWith("incompatible", [{ type: "code" }, otherMark])]),
    ])

    expect(() => serializeFormattedText(document)).toThrow(
      COMPATIBILITY_ERROR_PATTERN,
    )
  })

  test("rejects formatting outside code regardless of mark order", () => {
    const document = documentWith([
      paragraphWith([
        textWith("incompatible", [{ type: "bold" }, { type: "code" }]),
      ]),
    ])

    expect(() => serializeFormattedText(document)).toThrow(
      COMPATIBILITY_ERROR_PATTERN,
    )
  })

  test("serializes strict custom emoji and localized-time marks exactly", () => {
    const document = documentWith([
      paragraphWith([
        textWith("👍", [
          { type: "customEmoji", attrs: { emojiId: "5368324170671202286" } },
        ]),
        textWith(" at "),
        textWith("22:45 tomorrow", [
          {
            type: "localizedTime",
            attrs: { format: "wDT", unix: 1_647_531_900 },
          },
        ]),
      ]),
    ])

    expect(serializeFormattedText(document)).toEqual({
      html: '<tg-emoji emoji-id="5368324170671202286">👍</tg-emoji> at <tg-time unix="1647531900" format="wDT">22:45 tomorrow</tg-time>',
      plainText: "👍 at 22:45 tomorrow",
    })
  })

  test("serializes the default localized-time format when it is omitted", () => {
    const document = documentWith([
      paragraphWith([
        textWith("22:45 tomorrow", [
          { type: "localizedTime", attrs: { unix: 1_647_531_900 } },
        ]),
      ]),
    ])

    expect(serializeFormattedText(document)).toEqual({
      html: '<tg-time unix="1647531900">22:45 tomorrow</tg-time>',
      plainText: "22:45 tomorrow",
    })
  })

  test("supports safe leaf nodes without interpolating their fallback text", () => {
    const document = documentWith([
      paragraphWith([
        {
          type: "customEmoji",
          attrs: {
            emojiId: "9223372036854775807",
            fallback: '<&"emoji">',
          },
        },
        textWith(" "),
        {
          type: "localizedTime",
          attrs: {
            fallback: "<soon & safe>",
            format: "r",
            unix: 1_700_000_000,
          },
        },
      ]),
    ])

    expect(serializeFormattedText(document)).toEqual({
      html: '<tg-emoji emoji-id="9223372036854775807">&lt;&amp;"emoji"&gt;</tg-emoji> <tg-time unix="1700000000" format="r">&lt;soon &amp; safe&gt;</tg-time>',
      plainText: '<&"emoji"> <soon & safe>',
    })
  })

  test("keeps plain legacy whitespace and Unicode byte-identical", () => {
    const source = "  👩🏽‍💻\tمرحبا\nनमस्ते  "
    const document = documentWith([paragraphWith([textWith(source)])])

    expect(serializeFormattedText(document)).toEqual({
      html: source,
      plainText: source,
    })
  })

  test.each([
    ["https://example.com/a", '<a href="https://example.com/a">safe</a>'],
    ["http://example.com/a", '<a href="http://example.com/a">safe</a>'],
    ["tg://user?id=123", '<a href="tg://user?id=123">safe</a>'],
  ])("accepts the explicitly supported link target %s", (href, html) => {
    const document = documentWith([
      paragraphWith([textWith("safe", [{ type: "link", attrs: { href } }])]),
    ])

    expect(serializeFormattedText(document).html).toBe(html)
  })

  test("emits the canonical href produced by the URL parser", () => {
    const document = documentWith([
      paragraphWith([
        textWith("canonical", [
          {
            type: "link",
            attrs: { href: "HTTPS://EXAMPLE.COM:443/a/../b?q=hello%20world" },
          },
        ]),
      ]),
    ])

    expect(serializeFormattedText(document).html).toBe(
      '<a href="https://example.com/b?q=hello%20world">canonical</a>',
    )
  })

  test("rejects mailto link targets", () => {
    const document = documentWith([
      paragraphWith([
        textWith("unsafe", [
          { type: "link", attrs: { href: "mailto:user@example.com" } },
        ]),
      ]),
    ])

    expect(() => serializeFormattedText(document)).toThrow(LINK_ERROR_PATTERN)
  })

  test.each([
    [
      "unsupported schemes",
      ["javascript:alert(1)", "data:text/html,payload", "file:///etc/passwd"],
    ],
    [
      "credentials and controls",
      [
        "https://user:secret@example.com/private",
        "https://exa\u0000mple.com",
        "https://example.com/%00hidden",
        "https://example.com/line\nbreak",
      ],
    ],
    [
      "relative and malformed targets",
      ["not a URL", "//example.com/path", "mailto:not-an-address"],
    ],
    [
      "Telegram targets and URL parser differentials",
      [
        "tg://user?id=0",
        "tg://resolve?domain=unsafe&start=payload",
        " https://example.com/path",
        "https://example.com/path ",
        "https:example.com/path",
        "https:\\example.com\\path",
      ],
    ],
  ])("rejects %s", (_label, hrefs) => {
    for (const href of hrefs) {
      const document = documentWith([
        paragraphWith([
          textWith("unsafe", [{ type: "link", attrs: { href } }]),
        ]),
      ])

      expect(() => serializeFormattedText(document)).toThrow(LINK_ERROR_PATTERN)
    }
  })

  test("rejects unpaired UTF-16 surrogates in every emitted string role", () => {
    const invalid = "\ud800"
    const documents = [
      documentWith([paragraphWith([textWith(invalid)])]),
      documentWith([
        paragraphWith([
          { type: "customEmoji", attrs: { emojiId: "1", fallback: invalid } },
        ]),
      ]),
      documentWith([
        paragraphWith([
          textWith("link", [
            { type: "link", attrs: { href: `https://example.com/${invalid}` } },
          ]),
        ]),
      ]),
      documentWith([
        {
          type: "codeBlock",
          attrs: { language: `ts${invalid}` },
          content: [textWith("source")],
        },
      ]),
    ]

    for (const document of documents) {
      expect(() => serializeFormattedText(document)).toThrow(
        UTF_16_ERROR_PATTERN,
      )
    }
    expect(() =>
      serializeFormattedText(
        documentWith([paragraphWith([textWith("\udc00")])]),
      ),
    ).toThrow(UTF_16_ERROR_PATTERN)
  })

  test.each([
    "0",
    "-1",
    "01",
    "+1",
    "9223372036854775808",
    "1.5",
    "not-an-id",
    123,
  ])("rejects invalid custom emoji ID %j", (emojiId) => {
    const document = documentWith([
      paragraphWith([
        textWith("🙂", [{ type: "customEmoji", attrs: { emojiId } }]),
      ]),
    ])

    expect(() => serializeFormattedText(document)).toThrow(
      EMOJI_ID_ERROR_PATTERN,
    )
  })

  test("bounds ID digit length before BigInt parsing", () => {
    const bigintSpy = vi.spyOn(globalThis, "BigInt").mockImplementation(() => {
      throw new Error("oversized IDs must not reach BigInt")
    })
    const document = documentWith([
      paragraphWith([
        textWith("🙂", [
          { type: "customEmoji", attrs: { emojiId: "1".repeat(20) } },
        ]),
      ]),
    ])

    try {
      expect(() => serializeFormattedText(document)).toThrow(
        EMOJI_ID_ERROR_PATTERN,
      )
      expect(bigintSpy).not.toHaveBeenCalled()
    } finally {
      bigintSpy.mockRestore()
    }
  })

  test.each([
    { format: "rr", unix: 1_700_000_000 },
    { format: "Dw", unix: 1_700_000_000 },
    { format: "wDTD", unix: 1_700_000_000 },
    { format: 'wDT" onclick="x', unix: 1_700_000_000 },
    { format: "r", unix: -1 },
    { format: "r", unix: 1.5 },
    { format: "r", unix: Number.MAX_SAFE_INTEGER + 1 },
    { format: "r", unix: "1700000000" },
  ])("rejects invalid localized-time attrs %j", (attrs) => {
    const document = documentWith([
      paragraphWith([textWith("soon", [{ type: "localizedTime", attrs }])]),
    ])

    expect(() => serializeFormattedText(document)).toThrow(
      LOCALIZED_TIME_ERROR_PATTERN,
    )
  })

  test("rejects invalid preformatted languages instead of interpolating them", () => {
    const document = documentWith([
      {
        type: "codeBlock",
        attrs: { language: 'ts" onclick="alert(1)' },
        content: [textWith("safe source")],
      },
    ])

    expect(() => serializeFormattedText(document)).toThrow(
      LANGUAGE_ERROR_PATTERN,
    )
  })

  test.each<[string, unknown, string]>([
    [
      "root object",
      new Proxy(documentWith([paragraphWith([textWith("proxied root")])]), {}),
      "proxied root",
    ],
    [
      "nested node",
      documentWith([new Proxy(paragraphWith([textWith("proxied node")]), {})]),
      "proxied node",
    ],
    [
      "nested array",
      documentWith(new Proxy([paragraphWith([textWith("proxied array")])], {})),
      "proxied array",
    ],
  ])("canonicalizes a transparent proxy at the %s boundary", (_label, value, html) => {
    expect(serializeFormattedText(value).html).toBe(html)
  })

  test("snapshots a stateful descriptor proxy exactly once", () => {
    let textDescriptorReads = 0
    const target = textWith("first")
    const statefulText = new Proxy(target, {
      getOwnPropertyDescriptor: (object, key) => {
        const descriptor = Reflect.getOwnPropertyDescriptor(object, key)
        if (key !== "text" || !(descriptor && "value" in descriptor)) {
          return descriptor
        }
        textDescriptorReads += 1
        return {
          ...descriptor,
          value: textDescriptorReads % 2 === 1 ? "first" : "second",
        }
      },
    })
    const document = documentWith([paragraphWith([statefulText])])

    expect(serializeFormattedText(document).plainText).toBe("first")
    expect(textDescriptorReads).toBe(1)
  })

  test("canonicalizes a throwing ordinary-read proxy without invoking its get trap", () => {
    let ordinaryReads = 0
    const document = new Proxy(
      documentWith([paragraphWith([textWith("never read")])]),
      {
        get: () => {
          ordinaryReads += 1
          throw new Error("ordinary reads are forbidden")
        },
      },
    )

    expect(serializeFormattedText(document).plainText).toBe("never read")
    expect(ordinaryReads).toBe(0)
  })

  test("normalizes array inspection failure after ownKeys revokes the proxy", () => {
    const target = [paragraphWith([textWith("revoked")])]
    let revoke: () => void = () => undefined
    const revocable = Proxy.revocable(target, {
      ownKeys: (array) => {
        const keys = Reflect.ownKeys(array)
        revoke()
        return keys
      },
    })
    revoke = revocable.revoke

    expect(() =>
      serializeFormattedText({ type: "doc", content: revocable.proxy }),
    ).toThrow(
      new TypeError(
        "Document node content could not be inspected as safe data",
      ),
    )
  })

  test("rejects an oversized dense-array length before enumerating keys", () => {
    let ownKeysCalls = 0
    const content = new Proxy([], {
      getOwnPropertyDescriptor: (target, key) =>
        key === "length"
          ? {
              configurable: false,
              enumerable: false,
              value: 5000,
              writable: true,
            }
          : Reflect.getOwnPropertyDescriptor(target, key),
      ownKeys: () => {
        ownKeysCalls += 1
        throw new Error("oversized arrays must not enumerate keys")
      },
    })

    expect(() => serializeFormattedText({ type: "doc", content })).toThrow(
      NODE_WORK_ERROR_PATTERN,
    )
    expect(ownKeysCalls).toBe(0)
  })

  test("rejects an invalid expected descriptor before enumerating object keys", () => {
    let ownKeysCalls = 0
    const document = new Proxy(
      Object.defineProperty({}, "type", {
        configurable: true,
        enumerable: true,
        get: () => "doc",
      }),
      {
        ownKeys: () => {
          ownKeysCalls += 1
          throw new Error("invalid schemas must not enumerate keys")
        },
      },
    )

    expect(() => serializeFormattedText(document)).toThrow(
      DATA_PROPERTY_ERROR_PATTERN,
    )
    expect(ownKeysCalls).toBe(0)
  })

  test("rejects revoked proxies", () => {
    const revocable = Proxy.revocable(
      documentWith([paragraphWith([textWith("revoked")])]),
      {},
    )
    revocable.revoke()

    expect(() => serializeFormattedText(revocable.proxy)).toThrow(TypeError)
  })

  test("rejects root and nested accessors without invoking them", () => {
    let accessorCalls = 0
    const getter = () => {
      accessorCalls += 1
      throw new Error("accessors must not execute")
    }
    const accessorDocument = Object.defineProperty({}, "type", {
      enumerable: true,
      get: getter,
    })
    const accessorText = Object.defineProperty(textWith("safe"), "text", {
      configurable: true,
      enumerable: true,
      get: getter,
    })
    const accessorContent = [paragraphWith([textWith("safe")])]
    Object.defineProperty(accessorContent, "0", {
      configurable: true,
      enumerable: true,
      get: getter,
    })

    expect(() => serializeFormattedText(accessorDocument)).toThrow(
      DATA_PROPERTY_ERROR_PATTERN,
    )
    expect(() =>
      serializeFormattedText(
        documentWith([paragraphWith([accessorText as unknown])]),
      ),
    ).toThrow(DATA_PROPERTY_ERROR_PATTERN)
    expect(() =>
      serializeFormattedText({ type: "doc", content: accessorContent }),
    ).toThrow(DENSE_ARRAY_ERROR_PATTERN)
    expect(accessorCalls).toBe(0)
  })

  test.each<[string, unknown]>([
    ["inherited root", Object.create({ type: "doc" })],
    [
      "null-prototype nested node",
      documentWith([
        Object.assign(Object.create(null), paragraphWith([textWith("x")])),
      ]),
    ],
    [
      "custom-prototype array",
      documentWith(
        Object.setPrototypeOf([paragraphWith([textWith("x")])], null),
      ),
    ],
  ])("rejects custom prototypes: %s", (_label, value) => {
    expect(() => serializeFormattedText(value)).toThrow(TypeError)
  })

  test("rejects symbols and sparse arrays", () => {
    const sparseContent = new Array(1)
    const symbolDocument = { type: "doc", content: [] } as Record<
      PropertyKey,
      unknown
    >
    symbolDocument[Symbol("hidden")] = "value"

    expect(() =>
      serializeFormattedText({ type: "doc", content: sparseContent }),
    ).toThrow(DENSE_ARRAY_ERROR_PATTERN)
    expect(() => serializeFormattedText(symbolDocument)).toThrow(
      SYMBOL_PROPERTY_ERROR_PATTERN,
    )
  })

  test("rejects hidden and dangerous unsupported object properties", () => {
    const hidden = Object.defineProperty(documentWith([]), "hidden", {
      enumerable: false,
      value: true,
    })
    const dangerous = Object.defineProperty(documentWith([]), "__proto__", {
      enumerable: true,
      value: null,
    })

    expect(() => serializeFormattedText(hidden)).toThrow(
      DATA_PROPERTY_ERROR_PATTERN,
    )
    expect(() => serializeFormattedText(dangerous)).toThrow(
      DATA_PROPERTY_ERROR_PATTERN,
    )
  })

  test("rejects every non-index own array key without invoking accessors", () => {
    let accessorCalls = 0
    const content = [paragraphWith([textWith("safe")])]
    Object.defineProperty(content, "4294967295", {
      enumerable: true,
      get: () => {
        accessorCalls += 1
        throw new Error("non-index accessors must not execute")
      },
    })

    expect(() => serializeFormattedText({ type: "doc", content })).toThrow(
      DENSE_ARRAY_ERROR_PATTERN,
    )
    expect(accessorCalls).toBe(0)
  })

  test("bounds own-key enumeration after capturing expected descriptors", () => {
    let descriptorReads = 0
    const keys = ["type", "extra0", "extra1", "extra2", "extra3", "extra4"]
    const overBudget = new Proxy(
      {},
      {
        getOwnPropertyDescriptor: (_target, key) => {
          descriptorReads += 1
          return key === "type"
            ? { configurable: true, enumerable: true, value: "doc" }
            : undefined
        },
        ownKeys: () => keys,
      },
    )

    expect(() => serializeFormattedText(overBudget)).toThrow(RangeError)
    expect(descriptorReads).toBe(5)
  })

  test("rejects circular values", () => {
    const circular = { type: "doc", content: [] as unknown[] }
    circular.content.push(circular)

    expect(() => serializeFormattedText(circular)).toThrow(
      CIRCULAR_ERROR_PATTERN,
    )
  })

  test("rejects shared aliases under the JSON-tree identity contract", () => {
    const sharedText = textWith("shared")
    const document = documentWith([
      paragraphWith([sharedText]),
      paragraphWith([sharedText]),
    ])

    expect(() => serializeFormattedText(document)).toThrow(
      REPEATED_IDENTITY_ERROR_PATTERN,
    )
  })

  test("rejects unknown nodes and marks", () => {
    expect(() =>
      serializeFormattedText(documentWith([{ type: "script", text: "x" }])),
    ).toThrow(NODE_ERROR_PATTERN)
    expect(() =>
      serializeFormattedText(
        documentWith([paragraphWith([textWith("x", [{ type: "rainbow" }])])]),
      ),
    ).toThrow(MARK_ERROR_PATTERN)
  })

  test("rejects blockquotes nested inside blockquotes", () => {
    const document = documentWith([
      {
        type: "blockquote",
        content: [
          {
            type: "blockquote",
            content: [paragraphWith([textWith("nested quote")])],
          },
        ],
      },
    ])

    expect(() => serializeFormattedText(document)).toThrow(
      BLOCKQUOTE_NESTING_ERROR_PATTERN,
    )
  })

  test("accepts exactly the cumulative 4096-node boundary", () => {
    const leafCount = TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes - 2
    const document = documentWith([
      paragraphWith(
        Array.from({ length: leafCount }, () => ({ type: "hardBreak" })),
      ),
    ])

    expect(serializeFormattedText(document)).toEqual({
      html: "\n".repeat(leafCount),
      plainText: "\n".repeat(leafCount),
    })
  })

  test("rejects 4097 cumulative nodes split across locally valid arrays", () => {
    const firstLeafCount = 2047
    const secondLeafCount =
      TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes - firstLeafCount - 2
    const hardBreaks = (length: number) =>
      Array.from({ length }, () => ({ type: "hardBreak" }))
    const document = documentWith([
      paragraphWith(hardBreaks(firstLeafCount)),
      paragraphWith(hardBreaks(secondLeafCount)),
    ])

    expect(() => serializeFormattedText(document)).toThrow(
      new RangeError("Formatted text node work exceeds the allowed limit"),
    )
  })

  test("counts code-block text children toward bounded node work", () => {
    const hardBreaks = Array.from(
      { length: TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes - 3 },
      () => ({ type: "hardBreak" }),
    )
    const codeBlock = {
      type: "codeBlock",
      content: [textWith("work boundary")],
    }

    expect(() =>
      serializeFormattedText(
        documentWith([paragraphWith(hardBreaks), codeBlock]),
      ),
    ).toThrow(NODE_WORK_ERROR_PATTERN)
  })

  test("bounds node and cumulative text work", () => {
    const tooManyNodes = paragraphWith(
      Array.from(
        { length: TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes + 1 },
        () => ({ type: "hardBreak" }),
      ),
    )
    const tooMuchText = textWith(
      "x".repeat(TELEGRAM_FORMATTED_TEXT_LIMITS.maxTextCodeUnits + 1),
    )

    expect(() => serializeFormattedText(documentWith([tooManyNodes]))).toThrow(
      NODE_WORK_ERROR_PATTERN,
    )
    expect(() =>
      serializeFormattedText(documentWith([paragraphWith([tooMuchText])])),
    ).toThrow(TEXT_WORK_ERROR_PATTERN)
  })

  test("accepts the plain-text output limit and rejects limit plus one", () => {
    const atLimit = "x".repeat(
      TELEGRAM_FORMATTED_TEXT_LIMITS.maxPlainTextCodeUnits,
    )
    const overLimit = `${atLimit}x`

    expect(
      serializeFormattedText(documentWith([paragraphWith([textWith(atLimit)])]))
        .plainText,
    ).toBe(atLimit)
    expect(() =>
      serializeFormattedText(
        documentWith([paragraphWith([textWith(overLimit)])]),
      ),
    ).toThrow(OUTPUT_LENGTH_ERROR_PATTERN)
  })

  test("bounds generated HTML including empty links, marks, tags, and attributes", () => {
    const emptyLinkedMarked = () =>
      textWith("", [
        { type: "bold" },
        { type: "link", attrs: { href: "https://x.co" } },
      ])
    const unitHtml = '<b><a href="https://x.co/"></a></b>'
    const unitCount = Math.floor(
      TELEGRAM_FORMATTED_TEXT_LIMITS.maxHtmlCodeUnits / unitHtml.length,
    )
    const remainder =
      TELEGRAM_FORMATTED_TEXT_LIMITS.maxHtmlCodeUnits -
      unitCount * unitHtml.length
    const atLimitDocument = documentWith([
      paragraphWith([
        ...Array.from({ length: unitCount }, emptyLinkedMarked),
        textWith("x".repeat(remainder)),
      ]),
    ])
    const overLimitDocument = documentWith([
      paragraphWith([
        ...Array.from({ length: unitCount }, emptyLinkedMarked),
        textWith("x".repeat(remainder + 1)),
      ]),
    ])

    expect(serializeFormattedText(atLimitDocument).html.length).toBe(
      TELEGRAM_FORMATTED_TEXT_LIMITS.maxHtmlCodeUnits,
    )
    expect(() => serializeFormattedText(overLimitDocument)).toThrow(
      OUTPUT_LENGTH_ERROR_PATTERN,
    )
  })

  test("returns output detached from later source mutations", () => {
    const linkMark = {
      type: "link",
      attrs: { href: "https://example.com/original" },
    }
    const textNode = textWith("original", [linkMark])
    const document = documentWith([paragraphWith([textNode])])

    const result = serializeFormattedText(document)
    textNode.text = "mutated"
    linkMark.attrs.href = "https://example.com/mutated"

    expect(result).toEqual({
      html: '<a href="https://example.com/original">original</a>',
      plainText: "original",
    })
  })

  test("returns deterministic output without mutating the source", () => {
    const document = documentWith([
      paragraphWith([textWith("same & stable", [{ type: "bold" }])]),
    ])
    const before = structuredClone(document)

    const first = serializeFormattedText(document)
    const second = serializeFormattedText(document)

    expect(first).toEqual(second)
    expect(document).toEqual(before)
  })
})
