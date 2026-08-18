import { describe, expect, test } from "vitest"
import {
  serializeFormattedText,
  TELEGRAM_FORMATTED_TEXT_LIMITS,
} from "@/features/telegram/lib/serialize-formatted-text"

const CIRCULAR_ERROR_PATTERN = /circular/i
const DATA_PROPERTY_ERROR_PATTERN = /data|property|document/i
const DENSE_ARRAY_ERROR_PATTERN = /dense|array|content/i
const DEPTH_ERROR_PATTERN = /depth|nest/i
const EMOJI_ID_ERROR_PATTERN = /emoji.*ID/i
const LANGUAGE_ERROR_PATTERN = /language/i
const LINK_ERROR_PATTERN = /link|URL|target/i
const LOCALIZED_TIME_ERROR_PATTERN = /localized time|format|Unix/i
const MARK_ERROR_PATTERN = /mark/i
const NODE_ERROR_PATTERN = /node/i
const NODE_WORK_ERROR_PATTERN = /node|work/i
const PLAIN_OBJECT_ERROR_PATTERN = /plain|document|object/i
const SYMBOL_PROPERTY_ERROR_PATTERN = /symbol|property|document/i
const TEXT_WORK_ERROR_PATTERN = /text|work|length/i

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

  test("preserves whitespace, line breaks, tabs, and Unicode", () => {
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
    ["mailto:user@example.com", '<a href="mailto:user@example.com">safe</a>'],
    ["tg://user?id=123", '<a href="tg://user?id=123">safe</a>'],
  ])("accepts the explicitly supported link target %s", (href, html) => {
    const document = documentWith([
      paragraphWith([textWith("safe", [{ type: "link", attrs: { href } }])]),
    ])

    expect(serializeFormattedText(document).html).toBe(html)
  })

  test.each([
    "javascript:alert(1)",
    "data:text/html,payload",
    "file:///etc/passwd",
    "https://user:secret@example.com/private",
    "https://exa\u0000mple.com",
    "https://example.com/%00hidden",
    "https://example.com/line\nbreak",
    "not a URL",
    "//example.com/path",
    "mailto:not-an-address",
    "tg://user?id=0",
    "tg://resolve?domain=unsafe&start=payload",
  ])("rejects dangerous or malformed link target %j", (href) => {
    const document = documentWith([
      paragraphWith([textWith("unsafe", [{ type: "link", attrs: { href } }])]),
    ])

    expect(() => serializeFormattedText(document)).toThrow(LINK_ERROR_PATTERN)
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

  test("rejects inherited objects, accessors, symbols, and sparse arrays", () => {
    const inheritedDocument = Object.create({ type: "doc" })
    const sparseContent = new Array(1)
    const accessorDocument = Object.defineProperty({}, "type", {
      enumerable: true,
      get: () => {
        throw new Error("must not execute")
      },
    })
    const symbolDocument = { type: "doc", content: [] } as Record<
      PropertyKey,
      unknown
    >
    symbolDocument[Symbol("hidden")] = "value"

    expect(() => serializeFormattedText(inheritedDocument)).toThrow(
      PLAIN_OBJECT_ERROR_PATTERN,
    )
    expect(() =>
      serializeFormattedText({ type: "doc", content: sparseContent }),
    ).toThrow(DENSE_ARRAY_ERROR_PATTERN)
    expect(() => serializeFormattedText(accessorDocument)).toThrow(
      DATA_PROPERTY_ERROR_PATTERN,
    )
    expect(() => serializeFormattedText(symbolDocument)).toThrow(
      SYMBOL_PROPERTY_ERROR_PATTERN,
    )
  })

  test("rejects circular values, unknown nodes, and unknown marks", () => {
    const circular = { type: "doc", content: [] as unknown[] }
    circular.content.push(circular)

    expect(() => serializeFormattedText(circular)).toThrow(
      CIRCULAR_ERROR_PATTERN,
    )
    expect(() =>
      serializeFormattedText(documentWith([{ type: "script", text: "x" }])),
    ).toThrow(NODE_ERROR_PATTERN)
    expect(() =>
      serializeFormattedText(
        documentWith([paragraphWith([textWith("x", [{ type: "rainbow" }])])]),
      ),
    ).toThrow(MARK_ERROR_PATTERN)
  })

  test("bounds structural depth, node work, and cumulative text work", () => {
    let nested: unknown = paragraphWith([textWith("leaf")])
    for (
      let depth = 0;
      depth <= TELEGRAM_FORMATTED_TEXT_LIMITS.maxDepth;
      depth += 1
    ) {
      nested = { type: "blockquote", content: [nested] }
    }

    const tooManyNodes = paragraphWith(
      Array.from(
        { length: TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes + 1 },
        () => ({ type: "hardBreak" }),
      ),
    )
    const tooMuchText = textWith(
      "x".repeat(TELEGRAM_FORMATTED_TEXT_LIMITS.maxTextCodeUnits + 1),
    )

    expect(() => serializeFormattedText(documentWith([nested]))).toThrow(
      DEPTH_ERROR_PATTERN,
    )
    expect(() => serializeFormattedText(documentWith([tooManyNodes]))).toThrow(
      NODE_WORK_ERROR_PATTERN,
    )
    expect(() =>
      serializeFormattedText(documentWith([paragraphWith([tooMuchText])])),
    ).toThrow(TEXT_WORK_ERROR_PATTERN)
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
