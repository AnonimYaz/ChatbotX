// @vitest-environment jsdom
import { act, createRef, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  addCustomEmojiToLibrary,
  CUSTOM_EMOJI_LIBRARY_LIMIT,
  CUSTOM_EMOJI_LIBRARY_STORAGE_KEY,
  isCanonicalTelegramId,
  readCustomEmojiLibrary,
  removeCustomEmojiFromLibrary,
} from "@/features/telegram/components/custom-emoji-dialog"
import {
  isTelegramDateTimeFormat,
  TELEGRAM_DATE_TIME_FORMATS,
} from "@/features/telegram/components/date-time-dialog"
import {
  TelegramRichTextEditor,
  type TelegramRichTextEditorHandle,
} from "@/features/telegram/components/telegram-rich-text-editor"

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => {
    const messages: Record<string, string> = {
      "editor.ariaLabel": "Telegram message",
      "toolbar.blockquote": "Blockquote",
      "toolbar.bold": "Bold",
      "toolbar.code": "Inline code",
      "toolbar.customEmoji": "Custom emoji",
      "toolbar.dateTime": "Date and time",
      "toolbar.expandableBlockquote": "Expandable blockquote",
      "toolbar.italic": "Italic",
      "toolbar.link": "Link",
      "toolbar.mention": "Text mention",
      "toolbar.pre": "Preformatted code",
      "toolbar.spoiler": "Spoiler",
      "toolbar.strike": "Strikethrough",
      "toolbar.underline": "Underline",
    }
    return messages[key] ?? key
  },
}))

const createMemoryStorage = (): Storage => {
  const values = new Map<string, string>()
  return {
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => Array.from(values.keys())[index] ?? null,
    get length() {
      return values.size
    },
    removeItem: (key) => values.delete(key),
    setItem: (key, value) => values.set(key, value),
  }
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList
  Range.prototype.getBoundingClientRect = () => new DOMRect()
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
})

const render = async (ui: ReactNode) => {
  await act(() => {
    root.render(ui)
  })
}

describe("Telegram rich text helpers", () => {
  test("accepts only canonical positive signed-64 Telegram IDs", () => {
    expect(isCanonicalTelegramId("1")).toBe(true)
    expect(isCanonicalTelegramId("9223372036854775807")).toBe(true)
    expect(isCanonicalTelegramId("0")).toBe(false)
    expect(isCanonicalTelegramId("01")).toBe(false)
    expect(isCanonicalTelegramId("-1")).toBe(false)
    expect(isCanonicalTelegramId("9223372036854775808")).toBe(false)
  })

  test("uses the exact Telegram date_time_format grammar", () => {
    expect(TELEGRAM_DATE_TIME_FORMATS).toEqual([
      "r",
      "T",
      "D",
      "DT",
      "w",
      "wT",
      "wD",
      "wDT",
    ])
    for (const format of TELEGRAM_DATE_TIME_FORMATS) {
      expect(isTelegramDateTimeFormat(format)).toBe(true)
    }
    for (const invalid of ["", "R", "TD", "Dw", "ww", "wDTD"]) {
      expect(isTelegramDateTimeFormat(invalid)).toBe(false)
    }
  })

  test("keeps a bounded device-local emoji library with only entered IDs and labels", () => {
    const storage = createMemoryStorage()
    for (let index = 1; index <= CUSTOM_EMOJI_LIBRARY_LIMIT + 2; index += 1) {
      addCustomEmojiToLibrary(storage, {
        emojiId: String(index),
        fallback: `emoji ${index}`,
      })
    }

    const stored = readCustomEmojiLibrary(storage)
    expect(stored).toHaveLength(CUSTOM_EMOJI_LIBRARY_LIMIT)
    expect(stored.at(-1)).toEqual({
      emojiId: String(CUSTOM_EMOJI_LIBRARY_LIMIT + 2),
      fallback: `emoji ${CUSTOM_EMOJI_LIBRARY_LIMIT + 2}`,
    })
    expect(
      JSON.parse(storage.getItem(CUSTOM_EMOJI_LIBRARY_STORAGE_KEY) ?? "[]")[0],
    ).toEqual(
      expect.objectContaining({
        emojiId: expect.any(String),
        fallback: expect.any(String),
      }),
    )
    expect(
      Object.keys(
        JSON.parse(
          storage.getItem(CUSTOM_EMOJI_LIBRARY_STORAGE_KEY) ?? "[]",
        )[0],
      ).sort(),
    ).toEqual(["emojiId", "fallback"])
  })

  test("ignores malformed local emoji storage and supports removal", () => {
    const storage = createMemoryStorage()
    storage.setItem(CUSTOM_EMOJI_LIBRARY_STORAGE_KEY, "not json")
    expect(readCustomEmojiLibrary(storage)).toEqual([])

    addCustomEmojiToLibrary(storage, {
      emojiId: "42",
      fallback: "🙂",
    })
    expect(removeCustomEmojiFromLibrary(storage, "42")).toEqual([])
    expect(readCustomEmojiLibrary(storage)).toEqual([])
  })
})

describe("TelegramRichTextEditor", () => {
  test("hydrates serializer-approved HTML", async () => {
    const onChange = vi.fn()
    const source =
      '<b>Recovered</b><tg-spoiler>hidden</tg-spoiler><a href="tg://user?id=42">Ada</a><tg-emoji emoji-id="5368324170671202286">👍</tg-emoji><tg-time unix="1700000000" format="r">soon</tg-time>'

    await render(
      <TelegramRichTextEditor initialContent={source} onChange={onChange} />,
    )

    expect(onChange.mock.calls.at(-1)?.[0]).toMatchObject({
      html: source,
      plainText: "RecoveredhiddenAda👍soon",
    })
    expect(container.textContent).toContain("Recovered")
    expect(container.textContent).toContain("hidden")
  })

  test("hydrates localized-time HTML that uses Telegram's default format", async () => {
    const onChange = vi.fn()
    const source = '<tg-time unix="1788585600">soon</tg-time>'

    await render(
      <TelegramRichTextEditor initialContent={source} onChange={onChange} />,
    )

    expect(onChange.mock.calls.at(-1)?.[0]).toMatchObject({
      html: source,
      plainText: "soon",
    })
  })

  test("hydrates expandable blockquotes from canonical HTML", async () => {
    const onChange = vi.fn()

    await render(
      <TelegramRichTextEditor
        initialContent="<blockquote expandable>secret</blockquote>"
        onChange={onChange}
      />,
    )

    expect(onChange.mock.calls.at(-1)?.[0].html).toBe(
      "<blockquote expandable>secret</blockquote>",
    )
  })

  test("emits serializer-approved plain text and escaped HTML", async () => {
    const onChange = vi.fn()

    await render(
      <TelegramRichTextEditor
        initialContent={{
          content: [
            {
              content: [
                {
                  marks: [{ type: "bold" }],
                  text: "<admin> & {{contact.name}}",
                  type: "text",
                },
                {
                  attrs: { emojiId: "42", fallback: "<🙂>" },
                  type: "customEmoji",
                },
                {
                  attrs: {
                    fallback: "tomorrow",
                    format: "wDT",
                    unix: 1_800_000_000,
                  },
                  type: "localizedTime",
                },
              ],
              type: "paragraph",
            },
          ],
          type: "doc",
        }}
        onChange={onChange}
      />,
    )

    expect(onChange).toHaveBeenCalled()
    expect(onChange.mock.calls.at(-1)?.[0]).toMatchObject({
      html: '<b>&lt;admin&gt; &amp; {{contact.name}}</b><tg-emoji emoji-id="42">&lt;🙂&gt;</tg-emoji><tg-time unix="1800000000" format="wDT">tomorrow</tg-time>',
      plainText: "<admin> & {{contact.name}}<🙂>tomorrow",
    })
    expect(container.querySelector('[contenteditable="true"]')).not.toBeNull()
    expect(container.innerHTML).not.toContain("<admin>")
  })

  test("inserts saved replies and tokens as text rather than active HTML", async () => {
    const onChange = vi.fn()
    const ref = createRef<TelegramRichTextEditorHandle>()
    await render(<TelegramRichTextEditor onChange={onChange} ref={ref} />)

    await act(() => {
      ref.current?.insertText('<img src=x onerror="alert(1)"> {{coupon.code}}')
    })

    expect(onChange.mock.calls.at(-1)?.[0]).toMatchObject({
      html: '&lt;img src=x onerror="alert(1)"&gt; {{coupon.code}}',
      plainText: '<img src=x onerror="alert(1)"> {{coupon.code}}',
    })
    expect(container.querySelector("img")).toBeNull()
  })

  test("pastes HTML as escaped visible text", async () => {
    const onChange = vi.fn()
    await render(<TelegramRichTextEditor onChange={onChange} />)
    const editable = container.querySelector('[contenteditable="true"]')
    expect(editable).not.toBeNull()

    const paste = new Event("paste", { bubbles: true, cancelable: true })
    Object.defineProperty(paste, "clipboardData", {
      value: {
        getData: (type: string) =>
          type === "text/html" ? "<b>unsafe</b><script>bad()</script>" : "",
      },
    })
    await act(() => {
      editable?.dispatchEvent(paste)
    })

    expect(onChange.mock.calls.at(-1)?.[0].html).not.toContain("<b>")
    expect(onChange.mock.calls.at(-1)?.[0].html).not.toContain("<script>")
    expect(onChange.mock.calls.at(-1)?.[0].plainText).toContain("unsafe")
  })

  test("moves toolbar focus with arrow keys", async () => {
    await render(<TelegramRichTextEditor />)
    const bold = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Bold"]',
    )
    const italic = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Italic"]',
    )
    expect(bold?.disabled).toBe(false)
    bold?.focus()
    await act(() => {
      bold?.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "ArrowRight" }),
      )
    })
    expect(document.activeElement).toBe(italic)
  })

  test("renders every Telegram formatting control with an accessible name", async () => {
    await render(<TelegramRichTextEditor />)

    const labels = [
      "Bold",
      "Italic",
      "Underline",
      "Strikethrough",
      "Spoiler",
      "Link",
      "Text mention",
      "Inline code",
      "Preformatted code",
      "Blockquote",
      "Expandable blockquote",
      "Custom emoji",
      "Date and time",
    ]

    for (const label of labels) {
      expect(
        container.querySelector(`button[aria-label="${label}"]`),
        `missing ${label} control`,
      ).not.toBeNull()
    }
  })

  test("renders an accessible bold formatting control", async () => {
    const ref = createRef<TelegramRichTextEditorHandle>()

    await render(<TelegramRichTextEditor ref={ref} />)

    expect(container.querySelector('button[aria-label="Bold"]')).not.toBeNull()
  })
})
