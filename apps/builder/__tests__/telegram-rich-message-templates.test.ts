import { describe, expect, expectTypeOf, test } from "vitest"
import type {
  TelegramRichMessageTemplateId,
  TelegramRichMessageTemplateInsertionValues,
  TelegramRichMessageTemplateValues,
} from "@/features/telegram/lib/rich-message-templates"
import {
  insertTelegramRichMessageTemplate,
  listTelegramRichMessageTemplates,
  renderTelegramRichMessageTemplate,
  TELEGRAM_RICH_MESSAGE_LIMITS,
  TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG,
} from "@/features/telegram/lib/rich-message-templates"
import { serializeFormattedText } from "@/features/telegram/lib/serialize-formatted-text"

const ALIGNMENT_ERROR_PATTERN = /align/i
const ANCHOR_NAME_ERROR_PATTERN = /anchor|name/i
const DENSE_ITEMS_ERROR_PATTERN = /dense|items|array/i
const DRAFT_ONLY_ERROR_PATTERN = /draft/i
const HEADING_LEVEL_ERROR_PATTERN = /heading|level/i
const LATITUDE_ERROR_PATTERN = /latitude/i
const MEDIA_URL_ERROR_PATTERN = /media|URL/i
const PLAIN_VALUES_ERROR_PATTERN = /plain|values|object/i
const PROXY_ERROR_PATTERN =
  /plain data object|proxies are not supported|dense array/i
const RANGE_ERROR_PATTERN = /range/i
const SOURCE_HTML_ERROR_PATTERN = /source|html|tag|attribute|escaped|balanced/i
const SOURCE_LENGTH_ERROR_PATTERN = /length|limit|source/i
const SURROGATE_BOUNDARY_ERROR_PATTERN = /surrogate|boundary/i
const THINKING_SOURCE_ERROR_PATTERN = /thinking|draft|final/i
const WORK_LIMIT_ERROR_PATTERN = /depth|item|limit|work/i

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
  "map",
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

  test("correlates each template ID with its direct-render and insertion values", () => {
    const assertTypeContracts = (): void => {
      const insertAnchor =
        {} satisfies TelegramRichMessageTemplateInsertionValues["anchor"]
      const insertReference = {
        linkText: "Note",
        text: "Body",
      } satisfies TelegramRichMessageTemplateInsertionValues["reference"]

      renderTelegramRichMessageTemplate("anchor", { name: "section" })
      renderTelegramRichMessageTemplate("reference", {
        linkText: "Note",
        name: "note",
        text: "Body",
      })
      insertTelegramRichMessageTemplate("", "anchor", insertAnchor)
      insertTelegramRichMessageTemplate("", "reference", insertReference)

      // @ts-expect-error heading values must be selected by the heading ID
      renderTelegramRichMessageTemplate("heading", { items: ["wrong"] })
      // @ts-expect-error insertion values must be selected by the heading ID
      insertTelegramRichMessageTemplate("", "heading", { items: ["wrong"] })
      // @ts-expect-error a directly rendered anchor requires an explicit name
      renderTelegramRichMessageTemplate("anchor", {})
      // @ts-expect-error a directly rendered reference requires an explicit name
      renderTelegramRichMessageTemplate("reference", {
        linkText: "Note",
        text: "Body",
      })
    }

    expectTypeOf(assertTypeContracts).toBeFunction()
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

  test("renders recursively nested unordered and ordered list children", () => {
    expect(
      renderTelegramRichMessageTemplate("unordered-list", {
        items: [
          "Root",
          {
            children: ["Child", { children: ["Leaf <safe>"], text: "Branch" }],
            text: "Parent & safe",
          },
        ],
      }).html,
    ).toBe(
      "<ul><li>Root</li><li>Parent &amp; safe<ul><li>Child</li><li>Branch<ul><li>Leaf &lt;safe&gt;</li></ul></li></ul></li></ul>",
    )
    expect(
      renderTelegramRichMessageTemplate("ordered-list", {
        items: [
          {
            children: [{ children: ["Deep"], text: "Nested" }, "Second child"],
            text: "First",
          },
        ],
        start: 2,
        type: "A",
      }).html,
    ).toBe(
      '<ol start="2" type="A"><li>First<ol><li>Nested<ol><li>Deep</li></ol></li><li>Second child</li></ol></li></ol>',
    )
  })

  test("renders recursively nested checklist children", () => {
    expect(
      renderTelegramRichMessageTemplate("checklist", {
        items: [
          {
            checked: true,
            children: [
              {
                checked: false,
                children: [{ checked: true, text: "Deep" }],
                text: "Child",
              },
            ],
            text: "Parent",
          },
        ],
      }).html,
    ).toBe(
      '<ul><li><input type="checkbox" checked>Parent<ul><li><input type="checkbox">Child<ul><li><input type="checkbox" checked>Deep</li></ul></li></ul></li></ul>',
    )
  })

  test("renders only source-canonical semantic boundary values that roundtrip through insertion", () => {
    const boundaryTemplates = [
      ["details", { body: " b ", summary: " s " }],
      ["footer", { text: " footer " }],
      ["blockquote", { credit: " credit ", text: " quote " }],
      ["pullquote", { credit: " credit ", text: " pullquote " }],
      [
        "checklist",
        {
          items: [
            {
              checked: false,
              children: [{ checked: true, text: " child " }],
              text: " item ",
            },
          ],
        },
      ],
      ["table", { headers: [""], rows: [[""]] }],
      [
        "collage",
        { items: [{ type: "image", url: "https://example.com/one.jpg" }] },
      ],
      [
        "slideshow",
        { items: [{ type: "video", url: "https://example.com/one.mp4" }] },
      ],
      ["ordered-list", { items: ["one"], start: Number.MAX_SAFE_INTEGER }],
      ["map", { latitude: 1e-7, longitude: -1e-7, zoom: 0 }],
    ] as const

    for (const [id, values] of boundaryTemplates) {
      const rendered = renderTelegramRichMessageTemplate(id, values as never)
      expect(
        insertTelegramRichMessageTemplate(rendered.html, "divider", {}).html,
      ).toBe(`${rendered.html}<hr/>`)
    }

    for (const [id, values] of [
      ["details", { body: "Body", summary: " \t\n " }],
      ["details", { body: "\u00a0", summary: "Summary" }],
      ["checklist", { items: [] }],
      [
        "checklist",
        {
          items: [
            {
              checked: false,
              children: [{ checked: true, children: [], text: "Nested child" }],
              text: "Parent",
            },
          ],
        },
      ],
      ["checklist", { items: [{ checked: false, text: " \n " }] }],
      ["table", { headers: [], rows: [] }],
      ["collage", { items: [] }],
      ["slideshow", { items: [] }],
    ] as const) {
      expect(() =>
        renderTelegramRichMessageTemplate(id, values as never),
      ).toThrow()
    }
  })

  test("bounds recursive list depth, cumulative items, and cumulative text work", () => {
    let tooDeep: unknown = "Leaf"
    for (let depth = 0; depth < 33; depth += 1) {
      tooDeep = { children: [tooDeep], text: `Level ${depth}` }
    }

    const tooMany = Array.from(
      { length: TELEGRAM_RICH_MESSAGE_LIMITS.maxItems },
      (_, index) =>
        index === 0
          ? { children: ["Overflow"], text: "Parent" }
          : `Item ${index}`,
    )
    const exactChecklist = Array.from(
      { length: TELEGRAM_RICH_MESSAGE_LIMITS.maxItems - 1 },
      (_, index) =>
        index === 0
          ? {
              checked: false,
              children: [{ checked: true, text: "Child" }],
              text: "Parent",
            }
          : { checked: false, text: `Item ${index}` },
    )
    const overflowingChecklist = [
      ...exactChecklist,
      { checked: false, text: "One too many" },
    ]

    expect(
      renderTelegramRichMessageTemplate("checklist", {
        items: exactChecklist,
      }).html,
    ).toContain("Child")
    expect(() =>
      renderTelegramRichMessageTemplate("checklist", {
        items: overflowingChecklist,
      }),
    ).toThrow(WORK_LIMIT_ERROR_PATTERN)

    expect(() =>
      renderTelegramRichMessageTemplate("unordered-list", {
        items: [tooDeep] as never,
      }),
    ).toThrow(WORK_LIMIT_ERROR_PATTERN)
    expect(() =>
      renderTelegramRichMessageTemplate("unordered-list", {
        items: tooMany,
      }),
    ).toThrow(WORK_LIMIT_ERROR_PATTERN)
    expect(() =>
      renderTelegramRichMessageTemplate("ordered-list", {
        items: [
          {
            children: [
              "x".repeat(TELEGRAM_RICH_MESSAGE_LIMITS.maxTextCodeUnits),
            ],
            text: "Overflow",
          },
        ],
      }),
    ).toThrow(WORK_LIMIT_ERROR_PATTERN)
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

  test("snapshots a transparent value proxy once and normalizes unsafe proxy traps", () => {
    let ownKeysCalls = 0
    const transparent = new Proxy({ text: "proxied" }, {})
    const counted = new Proxy(
      { text: "snapshotted" },
      {
        ownKeys: (target) => {
          ownKeysCalls += 1
          return Reflect.ownKeys(target)
        },
      },
    )
    const throwing = new Proxy(
      { text: "proxied" },
      {
        ownKeys: () => {
          throw new Error("proxy trap leaked")
        },
      },
    )
    const revoked = Proxy.revocable({ text: "proxied" }, {})
    revoked.revoke()

    expect(
      renderTelegramRichMessageTemplate("paragraph", transparent).html,
    ).toBe("<p>proxied</p>")
    expect(renderTelegramRichMessageTemplate("paragraph", counted).html).toBe(
      "<p>snapshotted</p>",
    )
    expect(ownKeysCalls).toBe(1)

    for (const values of [throwing, revoked.proxy]) {
      expect(() =>
        renderTelegramRichMessageTemplate("paragraph", values),
      ).toThrow(PROXY_ERROR_PATTERN)
    }
  })

  test("snapshots a transparent array proxy and normalizes unsafe array proxy traps", () => {
    const transparent = new Proxy(["proxied"], {})
    const throwing = new Proxy(["proxied"], {
      getPrototypeOf: () => {
        throw new Error("proxy trap leaked")
      },
    })
    const revoked = Proxy.revocable(["proxied"], {})
    revoked.revoke()

    expect(
      renderTelegramRichMessageTemplate("unordered-list", {
        items: transparent,
      }).html,
    ).toBe("<ul><li>proxied</li></ul>")

    for (const items of [throwing, revoked.proxy]) {
      expect(() =>
        renderTelegramRichMessageTemplate("unordered-list", { items }),
      ).toThrow(PROXY_ERROR_PATTERN)
    }
  })

  test.each([
    "01",
    "1.0",
    "4294967295",
    "4294967296",
  ])("rejects noncanonical array property %s", (key) => {
    const items = ["one"]
    Object.defineProperty(items, key, {
      configurable: true,
      enumerable: true,
      value: "smuggled",
    })

    expect(() =>
      renderTelegramRichMessageTemplate("unordered-list", { items }),
    ).toThrow(DENSE_ITEMS_ERROR_PATTERN)
  })

  test("rejects unsafe graph shapes and snapshot budget overflow", () => {
    const accessorValues = Object.defineProperty({}, "text", {
      enumerable: true,
      get: () => "unsafe",
    })
    const symbolValues = { text: "safe", [Symbol("hidden")]: true }
    const dangerousValues = { text: "safe" }
    Object.defineProperty(dangerousValues, "__proto__", {
      enumerable: true,
      value: "unsafe",
    })
    const repeated = { children: ["child"], text: "same" }

    expect(() =>
      renderTelegramRichMessageTemplate("paragraph", accessorValues as never),
    ).toThrow(PLAIN_VALUES_ERROR_PATTERN)
    expect(() =>
      renderTelegramRichMessageTemplate("paragraph", symbolValues),
    ).toThrow(PLAIN_VALUES_ERROR_PATTERN)
    expect(() =>
      renderTelegramRichMessageTemplate("paragraph", dangerousValues),
    ).toThrow(PLAIN_VALUES_ERROR_PATTERN)
    expect(() =>
      renderTelegramRichMessageTemplate("unordered-list", {
        items: [repeated, repeated],
      }),
    ).toThrow(PLAIN_VALUES_ERROR_PATTERN)
    expect(
      renderTelegramRichMessageTemplate("paragraph", {
        text: "x".repeat(TELEGRAM_RICH_MESSAGE_LIMITS.maxTextCodeUnits),
      }).html,
    ).toHaveLength(TELEGRAM_RICH_MESSAGE_LIMITS.maxTextCodeUnits + 7)
    expect(() =>
      renderTelegramRichMessageTemplate("paragraph", {
        text: "x".repeat(TELEGRAM_RICH_MESSAGE_LIMITS.maxTextCodeUnits + 1),
      }),
    ).toThrow(WORK_LIMIT_ERROR_PATTERN)
  })
})

describe("insertTelegramRichMessageTemplate", () => {
  test("splices a safe snippet at explicit UTF-16 boundaries", () => {
    const inserted = insertTelegramRichMessageTemplate(
      "leftRIGHT",
      "paragraph",
      { text: "middle & safe" },
      { from: 4, target: "final", to: 4 },
    )

    expect(inserted).toEqual({
      cursor: "left<p>middle &amp; safe</p>".length,
      html: "left<p>middle &amp; safe</p>RIGHT",
      isRtl: false,
      snippet: "<p>middle &amp; safe</p>",
      target: "final",
    })
    expect(inserted.html.slice(inserted.cursor)).toBe("RIGHT")
    expect(inserted.cursor).toBeLessThanOrEqual(inserted.html.length)
  })

  test("returns the exact insertion endpoint for empty, append, and replacement cases", () => {
    const empty = insertTelegramRichMessageTemplate("", "divider", {})
    const appended = insertTelegramRichMessageTemplate("prefix", "paragraph", {
      text: "Tail",
    })
    const replaced = insertTelegramRichMessageTemplate(
      "beforeOLDafter",
      "marked",
      { text: "New" },
      { from: "before".length, to: "beforeOLD".length },
    )

    expect(empty.cursor).toBe(empty.snippet.length)
    expect(empty.cursor).toBe(empty.html.length)
    expect(appended.cursor).toBe(appended.html.length)
    expect(replaced.cursor).toBe("before<mark>New</mark>".length)
    expect(replaced.html.slice(replaced.cursor)).toBe("after")
    for (const result of [empty, appended, replaced]) {
      expect(result.cursor).toBeLessThanOrEqual(result.html.length)
    }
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

  test("deterministically deconflicts caller-supplied names already used by names or hrefs", () => {
    const source =
      '<a name="custom"></a><a href="#custom-2">Existing</a><tg-reference name="note">Old</tg-reference><a href="#note-2">Second</a>'

    const anchor = insertTelegramRichMessageTemplate(
      source,
      "anchor",
      { name: "custom" },
      { target: "final" },
    )
    const reference = insertTelegramRichMessageTemplate(
      source,
      "reference",
      { linkText: "New", name: "note", text: "Body" },
      { target: "final" },
    )

    expect(anchor.snippet).toBe('<a name="custom-3"></a>')
    expect(reference.snippet).toBe(
      '<a href="#note-3">New</a><tg-reference name="note-3">Body</tg-reference>',
    )
  })

  test("recognizes every canonical stable-name suffix including ten and above", () => {
    const source = [
      '<a name="custom"></a>',
      ...Array.from(
        { length: 9 },
        (_, index) => `<a href="#custom-${index + 2}">Used</a>`,
      ),
    ].join("")

    expect(
      insertTelegramRichMessageTemplate(source, "anchor", { name: "custom" })
        .snippet,
    ).toBe('<a name="custom-11"></a>')
  })

  test("allocates after semantically equivalent entity-encoded names and fragments", () => {
    const source = [
      '<a name="section&#45;1"></a>',
      '<a href="#section&#x2d;2">Section</a>',
      '<tg-reference name="note&#x2d;2">Old</tg-reference>',
      '<a href="#note&#45;3">Note</a>',
    ].join("")

    expect(
      insertTelegramRichMessageTemplate(source, "anchor", {}).snippet,
    ).toBe('<a name="section-3"></a>')
    expect(
      insertTelegramRichMessageTemplate(source, "reference", {
        linkText: "New",
        name: "note",
        text: "Body",
      }).snippet,
    ).toBe(
      '<a href="#note-4">New</a><tg-reference name="note-4">Body</tg-reference>',
    )

    const exactOccupiedIds = Array.from(
      { length: TELEGRAM_RICH_MESSAGE_LIMITS.maxIds },
      (_, index) =>
        index % 2 === 0
          ? `<a name="occupied&#45;${index}"></a>`
          : `<a href="#occupied&#x2d;${index}">Used</a>`,
    ).join("")
    const duplicateOccupiedIds = `${exactOccupiedIds}<tg-reference name="occupied&#45;0">Duplicate</tg-reference><a href="#occupied-1">Duplicate</a>`

    expect(
      insertTelegramRichMessageTemplate(exactOccupiedIds, "divider", {}).html,
    ).toBe(`${exactOccupiedIds}<hr/>`)
    expect(
      insertTelegramRichMessageTemplate(duplicateOccupiedIds, "divider", {})
        .html,
    ).toBe(`${duplicateOccupiedIds}<hr/>`)
    expect(() =>
      insertTelegramRichMessageTemplate(
        `${duplicateOccupiedIds}<tg-reference name="occupied-extra">Overflow</tg-reference>`,
        "divider",
        {},
      ),
    ).toThrow(WORK_LIMIT_ERROR_PATTERN)
  })

  test("accepts canonical formatted-text companion output", () => {
    const formattedSources = [
      serializeFormattedText({
        content: [
          {
            content: [{ text: "plain <code>", type: "text" }],
            type: "codeBlock",
          },
        ],
        type: "doc",
      }).html,
      serializeFormattedText({
        content: [
          {
            attrs: { language: "typescript" },
            content: [{ text: "const x = 1", type: "text" }],
            type: "codeBlock",
          },
        ],
        type: "doc",
      }).html,
      serializeFormattedText({
        content: [
          {
            attrs: { expandable: true },
            content: [
              {
                content: [
                  {
                    marks: [{ type: "bold" }],
                    text: "nested quote",
                    type: "text",
                  },
                ],
                type: "paragraph",
              },
              {
                content: [{ text: "code", type: "text" }],
                type: "codeBlock",
              },
            ],
            type: "blockquote",
          },
        ],
        type: "doc",
      }).html,
    ]
    const source = `<tg-time unix="1700000000" format="wDT">soon</tg-time>${formattedSources.join("")}`

    expect(insertTelegramRichMessageTemplate(source, "divider", {}).html).toBe(
      `${source}<hr/>`,
    )
  })

  test.each([
    '<tg-time unix="-1" format="r">bad</tg-time>',
    '<tg-time unix="1" format="bad">bad</tg-time>',
    '<code class="language-unsafe value">bad</code>',
    '<blockquote expandable="true">bad</blockquote>',
  ])("rejects malformed formatted-text companion source %j", (source) => {
    expect(() =>
      insertTelegramRichMessageTemplate(source, "divider", {}),
    ).toThrow(SOURCE_HTML_ERROR_PATTERN)
  })

  test("accepts bounded decimal and hexadecimal numeric entities", () => {
    for (const source of ["&#1114111;", "&#x10ffff;"]) {
      expect(
        insertTelegramRichMessageTemplate(source, "divider", {}).html,
      ).toBe(`${source}<hr/>`)
    }
    for (const source of ["&#1114112;", "&#x110000;", `&#${"9".repeat(64)};`]) {
      expect(() =>
        insertTelegramRichMessageTemplate(source, "divider", {}),
      ).toThrow(SOURCE_HTML_ERROR_PATTERN)
    }
  })

  test.each([
    "<li>orphan</li>",
    "<th>orphan</th>",
    "<td>orphan</td>",
    "<tr><td>orphan row</td></tr>",
    '<img src="https://example.com/orphan.jpg"/>',
    "<figcaption>orphan</figcaption>",
    "<summary>orphan</summary>",
    '<input type="checkbox">',
    "<details><p>missing summary</p></details>",
  ])("rejects reverse-ownership violation %j", (source) => {
    expect(() =>
      insertTelegramRichMessageTemplate(source, "divider", {}),
    ).toThrow(SOURCE_HTML_ERROR_PATTERN)
  })

  test.each([
    "<details><summary>Only summary</summary></details>",
    "<details><p>Body first</p><summary>Late</summary></details>",
    "<details><summary>Summary</summary><p></p></details>",
    "<figure></figure>",
    '<figure><figcaption>Caption first</figcaption><img src="https://example.com/image.jpg"/></figure>',
    '<figure><img src="https://example.com/one.jpg"/><video src="https://example.com/two.mp4"></video></figure>',
    '<figure><img src="https://example.com/image.jpg"/><figcaption>Caption</figcaption><figcaption>Again</figcaption></figure>',
    "<table></table>",
    "<table><tr></tr></table>",
    "<table><tr><th>Header</th><td>Data</td></tr></table>",
    "<table><tr><td>Data</td></tr><tr><th>Late header</th></tr></table>",
    "<table><tr><th>Header</th></tr><caption>Late</caption></table>",
    "<tg-collage></tg-collage>",
    '<tg-slideshow><figcaption>Caption</figcaption><img src="https://example.com/image.jpg"/></tg-slideshow>',
    '<tg-collage><img src="https://example.com/image.jpg"/><figcaption>Caption</figcaption><video src="https://example.com/video.mp4"></video></tg-collage>',
    '<ul><li>Before<input type="checkbox"></li></ul>',
    '<ul><li><input type="checkbox"></li></ul>',
    '<ul><li><input type="checkbox">Item<input type="checkbox"></li></ul>',
    "<table><tr><th>A</th><th>B</th></tr><tr><td>one</td></tr></table>",
    "<table><tr><th>A</th></tr><tr><td>one</td><td>two</td></tr></table>",
    '<ul><li><input type="checkbox">Parent<ul><li>Missing checkbox</li></ul></li></ul>',
    '<ul><li>Missing checkbox</li><li><input type="checkbox">Checked</li></ul>',
    '<ul><li>Missing parent checkbox<ul><li><input type="checkbox">Child</li></ul></li></ul>',
  ])("rejects incomplete or misordered owner structure %j", (source) => {
    expect(() =>
      insertTelegramRichMessageTemplate(source, "divider", {}),
    ).toThrow(SOURCE_HTML_ERROR_PATTERN)
  })

  test.each([
    "<table><tr><th><p>Header</p></th></tr><tr><td>Data</td></tr></table>",
    "<table><tr><th><footer>Header</footer></th></tr><tr><td>Data</td></tr></table>",
    "<table><tr><th><b>Header</b></th></tr><tr><td>Data</td></tr></table>",
    "<table><tr><th>Header</th></tr><tr><td><p>Data</p></td></tr></table>",
    "<table><tr><th>Header</th></tr><tr><td><footer>Data</footer></td></tr></table>",
    "<table><tr><th>Header</th></tr><tr><td><b>Data</b></td></tr></table>",
  ])("rejects nested table cell content %j", (source) => {
    expect(() =>
      insertTelegramRichMessageTemplate(source, "divider", {}),
    ).toThrow(SOURCE_HTML_ERROR_PATTERN)
  })

  test("accepts renderer and entity text as canonical table cells", () => {
    const rendered = renderTelegramRichMessageTemplate("table", {
      headers: ["<Header>", ""],
      rows: [
        ["Fish & Chips", ""],
        ["", "Last > first"],
      ],
    }).html
    const entitySource =
      "<table><tr><th>&lt;Header&gt;</th><th>&#65;</th></tr><tr><td>Fish &amp; Chips</td><td></td></tr><tr><td>&#x1f41f;</td><td>Last &gt; first</td></tr></table>"

    expect(
      insertTelegramRichMessageTemplate(rendered, "divider", {}).html,
    ).toBe(`${rendered}<hr/>`)
    expect(
      insertTelegramRichMessageTemplate(entitySource, "divider", {}).html,
    ).toBe(`${entitySource}<hr/>`)
  })

  test("enforces canonical semantic owners without affecting ordinary nested lists", () => {
    const source = "<ul><li>Parent<ul><li>Child</li></ul></li></ul>"

    expect(insertTelegramRichMessageTemplate(source, "divider", {}).html).toBe(
      `${source}<hr/>`,
    )
    expect(() =>
      insertTelegramRichMessageTemplate(
        '<ul><li><input type="checkbox">Parent<ul></ul></li></ul>',
        "divider",
        {},
      ),
    ).toThrow(SOURCE_HTML_ERROR_PATTERN)

    for (const noncanonicalSource of [
      '<code class="language-typescript">outside pre</code>',
      "<pre><p>block</p></pre>",
      "<pre><blockquote>block</blockquote></pre>",
      "<pre><code>missing language</code></pre>",
      '<pre> <code class="language-typescript">code</code></pre>',
      '<pre><code class="language-typescript">code</code>tail</pre>',
      "<blockquote><table><tr><th>Header</th></tr></table></blockquote>",
      "<blockquote><footer>unsupported owner</footer></blockquote>",
      "<aside><cite>credit first</cite>quote</aside>",
      "<aside>quote<cite>one</cite><cite>two</cite></aside>",
      "<aside><pre>block</pre></aside>",
      "<footer><b>formatted</b></footer>",
      "<footer><cite>credit</cite></footer>",
    ]) {
      expect(() =>
        insertTelegramRichMessageTemplate(noncanonicalSource, "divider", {}),
      ).toThrow(SOURCE_HTML_ERROR_PATTERN)
    }
  })

  test.each([
    '<ol start=""><li>one</li></ol>',
    '<ol start="+1"><li>one</li></ol>',
    '<ol start="01"><li>one</li></ol>',
    '<ol start="1.0"><li>one</li></ol>',
    '<ol start="9007199254740992"><li>one</li></ol>',
    '<figure><tg-map lat="" long="0" zoom="0"/></figure>',
    '<figure><tg-map lat="+1" long="0" zoom="0"/></figure>',
    '<figure><tg-map lat="01" long="0" zoom="0"/></figure>',
    '<figure><tg-map lat="1.0" long="0" zoom="0"/></figure>',
    '<figure><tg-map lat="1e-07" long="0" zoom="0"/></figure>',
    '<figure><tg-map lat="0" long="-0" zoom="0"/></figure>',
    '<figure><tg-map lat="0" long="0" zoom="0.0"/></figure>',
  ])("rejects renderer-noncanonical numeric source attributes %j", (source) => {
    expect(() =>
      insertTelegramRichMessageTemplate(source, "divider", {}),
    ).toThrow(SOURCE_HTML_ERROR_PATTERN)
  })

  test("accepts only canonical positive signed-64-bit tg user IDs", () => {
    const maximum = '<a href="tg://user?id=9223372036854775807">maximum</a>'

    expect(insertTelegramRichMessageTemplate(maximum, "divider", {}).html).toBe(
      `${maximum}<hr/>`,
    )

    for (const id of ["9223372036854775808", "0", "01", "+1", "-1"]) {
      expect(() =>
        insertTelegramRichMessageTemplate(
          `<a href="tg://user?id=${id}">invalid</a>`,
          "divider",
          {},
        ),
      ).toThrow(SOURCE_HTML_ERROR_PATTERN)
    }
  })

  test.each([
    "<b>unterminated",
    "<b><i>crossed</b></i>",
    "<ul><p>wrong child</p></ul>",
    "<script>alert(1)</script>",
    '<b onclick="alert(1)">bad</b>',
    '<a href="javascript:alert(1)">bad</a>',
    '<a href="data:text/html,bad">bad</a>',
    '<a href="mailto:user@example.com">bad</a>',
    '<a href="tg://resolve?domain=admin">bad</a>',
    '<a href="https://example.com/?a=1&b=2">bad</a>',
    '<tg-emoji emoji-id="0">x</tg-emoji>',
    '<tg-emoji emoji-id="9223372036854775808">x</tg-emoji>',
    '<tg-emoji emoji-id="123" onclick="bad">x</tg-emoji>',
    "Tom & Jerry",
    "Unknown &bogus; entity",
  ])("rejects malformed or unsafe source HTML %j before insertion", (source) => {
    expect(() =>
      insertTelegramRichMessageTemplate(source, "paragraph", { text: "Safe" }),
    ).toThrow(SOURCE_HTML_ERROR_PATTERN)
  })

  test("preserves validated Telegram-safe source byte-for-byte around insertion", () => {
    const source =
      '<p>Hello &amp; <b>safe</b> <a href="https://example.com/path?q=one&amp;page=2">web</a> <a href="tg://user?id=123">user</a> <tg-emoji emoji-id="5368324170671202286">👍</tg-emoji></p><a name="section-1"></a><tg-reference name="reference-1">Source</tg-reference>'
    const from = source.indexOf('<a name="section-1">')

    const inserted = insertTelegramRichMessageTemplate(
      source,
      "divider",
      {},
      { from, to: from },
    )

    expect(inserted.html).toBe(
      `${source.slice(0, from)}<hr/>${source.slice(from)}`,
    )
    expect(inserted.cursor).toBe(from + inserted.snippet.length)
    expect(inserted.html.slice(inserted.cursor)).toBe(source.slice(from))
  })

  test("rejects insertion ranges that split tags or create incompatible nesting", () => {
    expect(() =>
      insertTelegramRichMessageTemplate(
        "<b>safe</b>",
        "divider",
        {},
        { from: 1, to: 1 },
      ),
    ).toThrow(SOURCE_HTML_ERROR_PATTERN)
    expect(() =>
      insertTelegramRichMessageTemplate(
        "<p>safe</p>",
        "paragraph",
        { text: "nested" },
        { from: 3, to: 3 },
      ),
    ).toThrow(SOURCE_HTML_ERROR_PATTERN)
  })

  test("rejects existing thinking tags for final insertion but preserves them in drafts", () => {
    const source = "<tg-thinking>Working</tg-thinking>"

    expect(() =>
      insertTelegramRichMessageTemplate(
        source,
        "paragraph",
        { text: "Done" },
        { target: "final" },
      ),
    ).toThrow(THINKING_SOURCE_ERROR_PATTERN)
    expect(
      insertTelegramRichMessageTemplate(
        source,
        "divider",
        {},
        {
          target: "draft",
        },
      ).html,
    ).toBe(`${source}<hr/>`)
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
    const exactDepth = `${"<b>".repeat(TELEGRAM_RICH_MESSAGE_LIMITS.maxDepth)}safe${"</b>".repeat(TELEGRAM_RICH_MESSAGE_LIMITS.maxDepth)}`
    const excessiveDepth = `<b>${exactDepth}</b>`

    expect(
      insertTelegramRichMessageTemplate(exactDepth, "divider", {}).html,
    ).toBe(`${exactDepth}<hr/>`)
    expect(() =>
      insertTelegramRichMessageTemplate(excessiveDepth, "divider", {}),
    ).toThrow(WORK_LIMIT_ERROR_PATTERN)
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

  test("bounds the final post-insertion output at max and max plus one", () => {
    const snippetLength = "<hr/>".length
    const exactSource = "x".repeat(
      TELEGRAM_RICH_MESSAGE_LIMITS.maxSourceCodeUnits - snippetLength,
    )
    const overflowSource = `${exactSource}x`

    expect(
      insertTelegramRichMessageTemplate(exactSource, "divider", {}).html,
    ).toHaveLength(TELEGRAM_RICH_MESSAGE_LIMITS.maxSourceCodeUnits)
    expect(() =>
      insertTelegramRichMessageTemplate(overflowSource, "divider", {}),
    ).toThrow(SOURCE_LENGTH_ERROR_PATTERN)
    expect(() =>
      insertTelegramRichMessageTemplate("", "paragraph", {
        text: "&".repeat(TELEGRAM_RICH_MESSAGE_LIMITS.maxTextCodeUnits),
      }),
    ).toThrow(SOURCE_LENGTH_ERROR_PATTERN)
  })
})
