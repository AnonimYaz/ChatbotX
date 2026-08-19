// @vitest-environment jsdom

import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, test, vi } from "vitest"
import { parseTelegramHtml, TelegramHtmlText } from "../telegram-html-text"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}))

let container: HTMLDivElement | null = null
let root: Root | null = null

afterEach(() => {
  if (root) {
    act(() => root?.unmount())
  }
  container?.remove()
  root = null
  container = null
})

const renderHtml = (source: string) => {
  const nodes = parseTelegramHtml(source)
  expect(nodes).toBeDefined()
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root?.render(<TelegramHtmlText nodes={nodes ?? []} />))
  return container
}

describe("TelegramHtmlText", () => {
  test("renders every approved Telegram HTML tag without injecting markup", () => {
    const source =
      '<b>B</b><strong>S</strong><i>I</i><em>E</em><u>U</u><ins>N</ins><s>X</s><strike>Y</strike><del>D</del><tg-spoiler>H</tg-spoiler><span class="tg-spoiler">P</span><code>C</code><pre><code class="language-ts">PC</code></pre><blockquote>Q</blockquote><blockquote expandable>EQ</blockquote><a href="tg://user?id=42">A</a><tg-emoji emoji-id="123">🙂</tg-emoji><tg-time unix="1788585600" format="yyyy">2026</tg-time>&lt;safe&gt;&amp;'
    const element = renderHtml(source)

    expect(
      Array.from(
        element.querySelectorAll("strong"),
        (node) => node.textContent,
      ),
    ).toEqual(["B", "S"])
    expect(
      Array.from(element.querySelectorAll("em"), (node) => node.textContent),
    ).toEqual(["I", "E"])
    expect(
      Array.from(element.querySelectorAll("u"), (node) => node.textContent),
    ).toEqual(["U", "N"])
    expect(
      Array.from(element.querySelectorAll("s"), (node) => node.textContent),
    ).toEqual(["X", "Y", "D"])
    expect(element.querySelectorAll("button")).toHaveLength(2)
    expect(element.querySelector("pre code")?.textContent).toBe("PC")
    expect(
      element.querySelector("pre code")?.getAttribute("data-language"),
    ).toBe("ts")
    expect(element.querySelectorAll("blockquote")).toHaveLength(1)
    expect(element.querySelector("details summary")?.textContent).toBe("EQ")
    expect(element.querySelector("a")?.getAttribute("href")).toBe(
      "tg://user?id=42",
    )
    expect(
      element.querySelector('[data-telegram-custom-emoji-id="123"]')
        ?.textContent,
    ).toBe("🙂")
    expect(element.querySelector("time")?.getAttribute("datetime")).toBe(
      "2026-09-05T05:20:00.000Z",
    )
    expect(element.textContent).toContain("<safe>&")
    expect(element.querySelector("script")).toBeNull()
  })

  test("accepts localized times without an explicit display format", () => {
    const nodes = parseTelegramHtml(
      '<tg-time unix="1788585600">September 2026</tg-time>',
    )

    expect(nodes).toBeDefined()
  })

  test("rejects malformed, unknown, credential-bearing, and executable markup", () => {
    for (const source of [
      "<b>missing close",
      "<unknown>text</unknown>",
      '<b class="x">text</b>',
      '<a href="javascript:alert(1)">text</a>',
      '<a href="https://user:password@example.com">text</a>',
      '<tg-time unix="9007199254740991" format="yyyy">far</tg-time>',
      '<code class="language-ts">standalone language</code>',
      "unsupported &apos; entity",
      "raw > delimiter",
      "raw & ampersand",
      "<b><i>cross</b></i>",
    ]) {
      expect(parseTelegramHtml(source)).toBeUndefined()
    }
  })
})
