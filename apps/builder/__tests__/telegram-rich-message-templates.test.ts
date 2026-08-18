import { describe, expect, expectTypeOf, test } from "vitest"
import type {
  TelegramRichMessageTemplateId,
  TelegramRichMessageTemplateValues,
} from "@/features/telegram/lib/rich-message-templates"
import {
  insertTelegramRichMessageTemplate,
  listTelegramRichMessageTemplates,
  renderTelegramRichMessageTemplate,
  TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG,
} from "@/features/telegram/lib/rich-message-templates"

const ALIGNMENT_ERROR_PATTERN = /align/i
const ANCHOR_NAME_ERROR_PATTERN = /anchor|name/i
const DENSE_ITEMS_ERROR_PATTERN = /dense|items|array/i
const DRAFT_ONLY_ERROR_PATTERN = /draft/i
const HEADING_LEVEL_ERROR_PATTERN = /heading|level/i
const LATITUDE_ERROR_PATTERN = /latitude/i
const MEDIA_URL_ERROR_PATTERN = /media|URL/i
const PLAIN_VALUES_ERROR_PATTERN = /plain|values|object/i
const RANGE_ERROR_PATTERN = /range/i
const SOURCE_LENGTH_ERROR_PATTERN = /length|limit|source/i
const SURROGATE_BOUNDARY_ERROR_PATTERN = /surrogate|boundary/i

const EXPECTED_TEMPLATE_IDS = [
  "heading",
  "paragraph",
  "unordered-list",
  "ordered-list",
  "checklist",
  "divider",
  "footer",
  "blockquote",
  "pullquote",
  "details",
  "table",
  "marked",
  "subscript",
  "superscript",
  "anchor",
  "reference",
  "inline-math",
  "block-math",
  "map",
  "image",
  "video",
  "audio",
  "voice-note",
  "animation",
  "spoiler",
  "collage",
  "slideshow",
  "rtl",
  "thinking",
] as const satisfies readonly TelegramRichMessageTemplateId[]

const EXPECTED_FEATURES = [
  "alignment",
  "anchor",
  "animation",
  "audio",
  "block-math",
  "blockquote",
  "borders",
  "checklist",
  "collage",
  "details",
  "divider",
  "footer",
  "heading",
  "image",
  "inline-math",
  "marked",
  "ordered-list",
  "paragraph",
  "pullquote",
  "reference",
  "rtl",
  "slideshow",
  "spoiler",
  "striping",
  "subscript",
  "superscript",
  "table",
  "thinking",
  "unordered-list",
  "video",
  "voice-note",
] as const

describe("Telegram Rich Message template catalog", () => {
  test("is canonical, typed, deeply immutable, and covers every requested feature", () => {
    const headingValues = {
      level: 2,
      text: "Heading",
    } satisfies TelegramRichMessageTemplateValues["heading"]

    expectTypeOf(headingValues).toMatchTypeOf<
      TelegramRichMessageTemplateValues["heading"]
    >()
    expectTypeOf<
      (typeof EXPECTED_TEMPLATE_IDS)[number]
    >().toEqualTypeOf<TelegramRichMessageTemplateId>()

    expect(TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG.map(({ id }) => id)).toEqual(
      EXPECTED_TEMPLATE_IDS,
    )
    expect(
      [
        ...new Set(
          TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG.flatMap(
            ({ features }) => features,
          ),
        ),
      ].sort(),
    ).toEqual(EXPECTED_FEATURES)
    expect(Object.isFrozen(TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG)).toBe(true)
    for (const template of TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG) {
      expect(Object.isFrozen(template)).toBe(true)
      expect(Object.isFrozen(template.features)).toBe(true)
    }
    expect(() =>
      (TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG as unknown as unknown[]).push({}),
    ).toThrow()
  })

  test("makes final and draft availability explicit and excludes thinking from final", () => {
    const finalIds = listTelegramRichMessageTemplates("final").map(
      ({ id }) => id,
    )
    const draftIds = listTelegramRichMessageTemplates("draft").map(
      ({ id }) => id,
    )
    const thinking = TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG.find(
      ({ id }) => id === "thinking",
    )

    expect(finalIds).not.toContain("thinking")
    expect(draftIds).toEqual(EXPECTED_TEMPLATE_IDS)
    expect(thinking).toMatchObject({
      availability: "draft-only",
      supports: { draft: true, final: false },
    })
    expect(Object.isFrozen(listTelegramRichMessageTemplates("final"))).toBe(
      true,
    )
  })
})

describe("renderTelegramRichMessageTemplate", () => {
  test.each([
    [
      "heading",
      { level: 2, text: 'Roadmap <Q3> & "go"' },
      '<h2>Roadmap &lt;Q3&gt; &amp; "go"</h2>',
    ],
    ["paragraph", { text: "Body & <copy>" }, "<p>Body &amp; &lt;copy&gt;</p>"],
    [
      "unordered-list",
      { items: ["One", "Two & <three>"] },
      "<ul><li>One</li><li>Two &amp; &lt;three&gt;</li></ul>",
    ],
    [
      "ordered-list",
      { items: ["Third", "Fourth"], reversed: true, start: 3, type: "a" },
      '<ol start="3" type="a" reversed><li>Third</li><li>Fourth</li></ol>',
    ],
    [
      "checklist",
      {
        items: [
          { checked: true, text: "Done" },
          { checked: false, text: "Later" },
        ],
      },
      '<ul><li><input type="checkbox" checked>Done</li><li><input type="checkbox">Later</li></ul>',
    ],
    ["divider", {}, "<hr/>"],
    [
      "footer",
      { text: "Footer & notes" },
      "<footer>Footer &amp; notes</footer>",
    ],
    [
      "blockquote",
      { credit: "Ada <L>", text: "Quoted & safe" },
      "<blockquote>Quoted &amp; safe<cite>Ada &lt;L&gt;</cite></blockquote>",
    ],
    [
      "pullquote",
      { credit: "Grace", text: "Centered" },
      "<aside>Centered<cite>Grace</cite></aside>",
    ],
    [
      "details",
      { body: "Hidden <body>", open: true, summary: "Read & more" },
      "<details open><summary>Read &amp; more</summary><p>Hidden &lt;body&gt;</p></details>",
    ],
    [
      "table",
      {
        alignments: ["left", "right"],
        bordered: true,
        caption: "Metrics & totals",
        headers: ["Name", "Value"],
        rows: [["A < B", "2"]],
        striped: true,
      },
      '<table bordered striped><caption>Metrics &amp; totals</caption><tr><th align="left">Name</th><th align="right">Value</th></tr><tr><td align="left">A &lt; B</td><td align="right">2</td></tr></table>',
    ],
    ["marked", { text: "Marked <text>" }, "<mark>Marked &lt;text&gt;</mark>"],
    ["subscript", { text: "H2" }, "<sub>H2</sub>"],
    ["superscript", { text: "x2" }, "<sup>x2</sup>"],
    ["anchor", { name: "section-1" }, '<a name="section-1"></a>'],
    [
      "reference",
      { linkText: "See note", name: "note-1", text: "Footnote & source" },
      '<a href="#note-1">See note</a><tg-reference name="note-1">Footnote &amp; source</tg-reference>',
    ],
    [
      "inline-math",
      { expression: "x < y & z" },
      "<tg-math>x &lt; y &amp; z</tg-math>",
    ],
    [
      "block-math",
      { expression: "E = mc^2" },
      "<tg-math-block>E = mc^2</tg-math-block>",
    ],
    [
      "map",
      {
        caption: "Rome & Vatican",
        credit: "Open <Map>",
        latitude: 41.9,
        longitude: 12.5,
        zoom: 14,
      },
      '<figure><tg-map lat="41.9" long="12.5" zoom="14"/><figcaption>Rome &amp; Vatican<cite>Open &lt;Map&gt;</cite></figcaption></figure>',
    ],
    [
      "image",
      {
        caption: "Photo & caption",
        credit: "Photographer",
        spoiler: true,
        url: "https://example.com/photo.jpg",
      },
      '<figure><img src="https://example.com/photo.jpg" tg-spoiler/><figcaption>Photo &amp; caption<cite>Photographer</cite></figcaption></figure>',
    ],
    [
      "video",
      { caption: "Video", spoiler: true, url: "https://example.com/video.mp4" },
      '<figure><video src="https://example.com/video.mp4" tg-spoiler></video><figcaption>Video</figcaption></figure>',
    ],
    [
      "audio",
      { caption: "Audio", url: "https://example.com/audio.mp3" },
      '<figure><audio src="https://example.com/audio.mp3"></audio><figcaption>Audio</figcaption></figure>',
    ],
    [
      "voice-note",
      { caption: "Voice", url: "https://example.com/voice.ogg" },
      '<figure><audio src="https://example.com/voice.ogg"></audio><figcaption>Voice</figcaption></figure>',
    ],
    [
      "animation",
      {
        caption: "Animation",
        spoiler: true,
        url: "https://example.com/run.gif",
      },
      '<figure><video src="https://example.com/run.gif" tg-spoiler></video><figcaption>Animation</figcaption></figure>',
    ],
    [
      "spoiler",
      { text: "Secret <value>" },
      "<tg-spoiler>Secret &lt;value&gt;</tg-spoiler>",
    ],
    [
      "collage",
      {
        caption: "Collage",
        items: [
          { type: "image", url: "https://example.com/one.jpg" },
          {
            spoiler: true,
            type: "video",
            url: "https://example.com/two.mp4",
          },
        ],
      },
      '<tg-collage><img src="https://example.com/one.jpg"/><video src="https://example.com/two.mp4" tg-spoiler></video><figcaption>Collage</figcaption></tg-collage>',
    ],
    [
      "slideshow",
      {
        caption: "Slides",
        items: [
          { type: "video", url: "https://example.com/one.mp4" },
          { type: "image", url: "https://example.com/two.jpg" },
        ],
      },
      '<tg-slideshow><video src="https://example.com/one.mp4"></video><img src="https://example.com/two.jpg"/><figcaption>Slides</figcaption></tg-slideshow>',
    ],
    ["rtl", { text: "مرحبا بالعالم" }, "<p>مرحبا بالعالم</p>"],
  ] as const)("renders exact safe final HTML for %s", (id, values, html) => {
    expect(
      renderTelegramRichMessageTemplate(id, values, { target: "final" }),
    ).toEqual({ html, isRtl: id === "rtl", target: "final" })
  })

  test("renders thinking only for drafts and rejects it for final messages", () => {
    expect(
      renderTelegramRichMessageTemplate(
        "thinking",
        { text: "Thinking <safely>" },
        { target: "draft" },
      ),
    ).toEqual({
      html: "<tg-thinking>Thinking &lt;safely&gt;</tg-thinking>",
      isRtl: false,
      target: "draft",
    })

    expect(() =>
      renderTelegramRichMessageTemplate(
        "thinking",
        { text: "not final" },
        { target: "final" },
      ),
    ).toThrow(DRAFT_ONLY_ERROR_PATTERN)
    expect(() =>
      renderTelegramRichMessageTemplate("thinking", { text: "default final" }),
    ).toThrow(DRAFT_ONLY_ERROR_PATTERN)
  })

  test("escapes every textual placeholder and never treats it as raw HTML", () => {
    const malicious = '<script>alert("x")</script>&'

    expect(
      renderTelegramRichMessageTemplate("paragraph", { text: malicious }).html,
    ).toBe('<p>&lt;script&gt;alert("x")&lt;/script&gt;&amp;</p>')
    expect(
      renderTelegramRichMessageTemplate("reference", {
        linkText: malicious,
        name: "safe-id",
        text: malicious,
      }).html,
    ).not.toContain("<script>")
  })

  test.each([
    "javascript:alert(1)",
    "data:text/html,payload",
    "file:///tmp/file",
    "https://user:password@example.com/photo.jpg",
    "https://example.com/control\u0000.jpg",
    "https://example.com/%00.jpg",
    "mailto:user@example.com",
    "tg://user?id=123",
    "not a URL",
  ])("rejects unsafe or unsupported media URL %j", (url) => {
    expect(() => renderTelegramRichMessageTemplate("image", { url })).toThrow(
      MEDIA_URL_ERROR_PATTERN,
    )
  })

  test("validates structural and attribute placeholders", () => {
    const sparseItems = new Array(1)
    const inheritedValues = Object.create({ text: "inherited" })

    expect(() =>
      renderTelegramRichMessageTemplate("heading", {
        level: 7,
        text: "bad",
      } as never),
    ).toThrow(HEADING_LEVEL_ERROR_PATTERN)
    expect(() =>
      renderTelegramRichMessageTemplate("anchor", {
        name: 'bad" onclick="x',
      }),
    ).toThrow(ANCHOR_NAME_ERROR_PATTERN)
    expect(() =>
      renderTelegramRichMessageTemplate("map", {
        latitude: 91,
        longitude: 12,
        zoom: 14,
      }),
    ).toThrow(LATITUDE_ERROR_PATTERN)
    expect(() =>
      renderTelegramRichMessageTemplate("unordered-list", {
        items: sparseItems as string[],
      }),
    ).toThrow(DENSE_ITEMS_ERROR_PATTERN)
    expect(() =>
      renderTelegramRichMessageTemplate("paragraph", inheritedValues),
    ).toThrow(PLAIN_VALUES_ERROR_PATTERN)
    expect(() =>
      renderTelegramRichMessageTemplate("table", {
        alignments: ["diagonal"],
        headers: ["A"],
        rows: [["B"]],
      } as never),
    ).toThrow(ALIGNMENT_ERROR_PATTERN)
  })
})

describe("insertTelegramRichMessageTemplate", () => {
  test("splices a safe snippet at explicit UTF-16 boundaries", () => {
    expect(
      insertTelegramRichMessageTemplate(
        "leftRIGHT",
        "paragraph",
        { text: "middle & safe" },
        { from: 4, target: "final", to: 4 },
      ),
    ).toEqual({
      cursor: 30,
      html: "left<p>middle &amp; safe</p>RIGHT",
      isRtl: false,
      snippet: "<p>middle &amp; safe</p>",
      target: "final",
    })
  })

  test("allocates unique stable anchor and reference IDs without randomness", () => {
    const firstAnchor = insertTelegramRichMessageTemplate(
      "",
      "anchor",
      {},
      { target: "final" },
    )
    const secondAnchor = insertTelegramRichMessageTemplate(
      firstAnchor.html,
      "anchor",
      {},
      { target: "final" },
    )
    const firstReference = insertTelegramRichMessageTemplate(
      secondAnchor.html,
      "reference",
      { linkText: "Note", text: "Body" },
      { target: "final" },
    )

    expect(firstAnchor.snippet).toBe('<a name="section-1"></a>')
    expect(secondAnchor.snippet).toBe('<a name="section-2"></a>')
    expect(firstReference.snippet).toBe(
      '<a href="#reference-1">Note</a><tg-reference name="reference-1">Body</tg-reference>',
    )
    expect(
      insertTelegramRichMessageTemplate(
        firstAnchor.html,
        "anchor",
        {},
        { target: "final" },
      ).snippet,
    ).toBe(secondAnchor.snippet)
  })

  test("propagates RTL metadata and enforces draft-only insertion", () => {
    expect(
      insertTelegramRichMessageTemplate("", "rtl", { text: "مرحبا" }),
    ).toMatchObject({ isRtl: true, target: "final" })
    expect(() =>
      insertTelegramRichMessageTemplate("", "thinking", { text: "wait" }),
    ).toThrow(DRAFT_ONLY_ERROR_PATTERN)
    expect(
      insertTelegramRichMessageTemplate(
        "",
        "thinking",
        { text: "wait" },
        { target: "draft" },
      ).snippet,
    ).toBe("<tg-thinking>wait</tg-thinking>")
  })

  test("rejects invalid ranges, surrogate splits, and oversized source work", () => {
    expect(() =>
      insertTelegramRichMessageTemplate(
        "short",
        "divider",
        {},
        { from: 4, to: 2 },
      ),
    ).toThrow(RANGE_ERROR_PATTERN)
    expect(() =>
      insertTelegramRichMessageTemplate(
        "😀",
        "divider",
        {},
        { from: 1, to: 1 },
      ),
    ).toThrow(SURROGATE_BOUNDARY_ERROR_PATTERN)
    expect(() =>
      insertTelegramRichMessageTemplate("x".repeat(32_769), "divider", {}),
    ).toThrow(SOURCE_LENGTH_ERROR_PATTERN)
  })
})
