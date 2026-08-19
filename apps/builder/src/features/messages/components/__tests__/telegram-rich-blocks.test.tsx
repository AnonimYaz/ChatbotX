import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, test, vi } from "vitest"
import { TelegramRichBlocks } from "../telegram-rich-blocks"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}))

let container: HTMLDivElement | null = null
let root: Root | null = null

const renderBlocks = (blocks: readonly unknown[]) => {
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => {
    root?.render(<TelegramRichBlocks blocks={blocks} />)
  })
  return container
}

afterEach(() => {
  if (root) {
    act(() => root?.unmount())
  }
  container?.remove()
  container = null
  root = null
})

const caption = {
  text: { type: "bold", text: "Caption" },
  credit: "Credit",
}

const OPENSTREETMAP_URL_PATTERN = /^https:\/\/www\.openstreetmap\.org\//

const allOfficialBlockFamilies: readonly Record<string, unknown>[] = [
  {
    type: "paragraph",
    text: [
      { type: "bold", text: "Bold" },
      " ",
      { type: "italic", text: "Italic" },
      " ",
      { type: "underline", text: "Under" },
      " ",
      { type: "strikethrough", text: "Strike" },
      " ",
      { type: "marked", text: "Mark" },
      " ",
      { type: "subscript", text: "Sub" },
      { type: "superscript", text: "Super" },
      " ",
      { type: "code", text: "Code" },
      " ",
      {
        type: "custom_emoji",
        custom_emoji_id: "123",
        alternative_text: "🙂",
      },
      " ",
      { type: "mathematical_expression", expression: "x^2" },
      " ",
      { type: "url", url: "https://example.com", text: "Example" },
      " ",
      {
        type: "date_time",
        unix_time: 1_788_585_600,
        date_time_format: "yyyy",
        text: "2026",
      },
      " ",
      {
        type: "text_mention",
        user: { id: 42, is_bot: false, first_name: "Alice" },
        text: "Alice",
      },
    ],
  },
  { type: "heading", size: 3, text: "Heading" },
  { type: "pre", language: "typescript", text: "const safe = true" },
  { type: "footer", text: "Footer" },
  { type: "divider" },
  { type: "mathematical_expression", expression: "E = mc^2" },
  { type: "anchor", name: "section-one" },
  {
    type: "list",
    items: [
      {
        label: "Task",
        has_checkbox: true,
        is_checked: true,
        blocks: [{ type: "paragraph", text: "List body" }],
      },
    ],
  },
  {
    type: "blockquote",
    blocks: [{ type: "paragraph", text: "Quoted body" }],
    credit: "Quoted credit",
  },
  { type: "pullquote", text: "Pull quote", credit: "Pull credit" },
  {
    type: "collage",
    blocks: [{ type: "photo", photo: { file_id: "photo-collage" } }],
    caption,
  },
  {
    type: "slideshow",
    blocks: [{ type: "video", video: { file_id: "video-slide" } }],
    caption,
  },
  {
    type: "table",
    is_bordered: true,
    is_striped: true,
    caption: "Table caption",
    cells: [
      [
        {
          text: "Header",
          is_header: true,
          align: "left",
          valign: "top",
        },
        { text: "Value", align: "right", valign: "bottom" },
      ],
    ],
  },
  {
    type: "details",
    summary: "Summary",
    is_open: true,
    blocks: [{ type: "paragraph", text: "Details body" }],
  },
  {
    type: "map",
    location: { latitude: 41.0082, longitude: 28.9784 },
    zoom: 15,
    width: 600,
    height: 400,
    caption,
  },
  { type: "animation", animation: { file_id: "animation-1" }, caption },
  { type: "audio", audio: { file_id: "audio-1" }, caption },
  { type: "photo", photo: [{ file_id: "photo-1" }], caption },
  { type: "video", video: { file_id: "video-1" }, caption },
  { type: "voice_note", voice_note: { file_id: "voice-1" }, caption },
  { type: "thinking", text: "Thinking safely" },
]

describe("TelegramRichBlocks", () => {
  test("renders every official block family with safe accessible semantics", () => {
    const element = renderBlocks(allOfficialBlockFamilies)

    expect(element.querySelector("p strong")?.textContent).toBe("Bold")
    expect(element.querySelector("p em")?.textContent).toBe("Italic")
    expect(element.querySelector("mark")?.textContent).toBe("Mark")
    expect(element.querySelector("sub")?.textContent).toBe("Sub")
    expect(element.querySelector("sup")?.textContent).toBe("Super")
    expect(element.querySelector("h3")?.textContent).toBe("Heading")
    expect(
      element.querySelector("pre code")?.getAttribute("data-language"),
    ).toBe("typescript")
    expect(element.querySelector("footer")?.textContent).toContain("Footer")
    expect(element.querySelector("hr")).not.toBeNull()
    expect(
      element.querySelector('[data-telegram-math="E = mc^2"]')?.textContent,
    ).toBe("E = mc^2")
    expect(
      element.querySelector('[data-telegram-anchor="section-one"]'),
    ).not.toBeNull()
    expect(element.querySelector("li")?.textContent).toContain("Task")
    expect(
      element.querySelector('input[type="checkbox"]')?.hasAttribute("disabled"),
    ).toBe(true)
    expect(element.querySelector("blockquote")?.textContent).toContain(
      "Quoted body",
    )
    expect(element.querySelectorAll("figure")).toHaveLength(2)

    const table = element.querySelector("table")
    expect(table?.querySelector("caption")?.textContent).toBe("Table caption")
    expect(table?.querySelector("th")?.getAttribute("scope")).toBe("col")
    expect(table?.querySelector("td")?.textContent).toBe("Value")

    const details = element.querySelector("details")
    expect(details?.hasAttribute("open")).toBe(true)
    expect(details?.querySelector("summary")?.textContent).toBe("Summary")
    expect(
      element
        .querySelector('[data-telegram-rich-block="map"] a')
        ?.getAttribute("href"),
    ).toMatch(OPENSTREETMAP_URL_PATTERN)

    for (const type of [
      "animation",
      "audio",
      "photo",
      "video",
      "voice_note",
      "thinking",
    ]) {
      expect(
        element.querySelector(`[data-telegram-rich-block="${type}"]`),
      ).not.toBeNull()
    }

    expect(element.querySelector("script")).toBeNull()
    expect(element.querySelector("iframe")).toBeNull()
  })

  test("renders safe text fallbacks for unknown blocks without interpreting HTML", () => {
    const payload = '<img src=x onerror="alert(1)"><script>alert(2)</script>'
    const element = renderBlocks([{ type: "future_block", text: payload }])

    expect(element.textContent).toContain(payload)
    expect(element.querySelector("img")).toBeNull()
    expect(element.querySelector("script")).toBeNull()
  })

  test("never exposes credential-bearing media URLs", () => {
    const element = renderBlocks([
      {
        type: "video",
        video: { media: "https://user:password@example.com/private.mp4" },
        caption: { text: "Private video" },
      },
    ])

    expect(element.textContent).toContain("Private video")
    expect(element.querySelector("a")).toBeNull()
    expect(element.querySelector("video")).toBeNull()
  })

  test("fails closed before rendering over-budget block arrays", () => {
    const blocks = Array.from({ length: 501 }, (_, index) => ({
      type: "paragraph",
      text: `row-${index}`,
    }))
    const element = renderBlocks(blocks)

    expect(element.querySelector("p")).toBeNull()
    expect(element.textContent).toBe("telegram.unsupportedRichContent")
  })

  test("does not invoke accessor properties from malformed persisted content", () => {
    const malformed = { type: "paragraph" }
    Object.defineProperty(malformed, "text", {
      enumerable: true,
      get: () => {
        throw new Error("must not execute")
      },
    })

    const element = renderBlocks([malformed])

    expect(element.textContent).toBe("telegram.unsupportedRichContent")
  })
})
