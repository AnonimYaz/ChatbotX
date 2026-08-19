import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, test, vi } from "vitest"
import { TelegramEntityText } from "../telegram-entity-text"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}))

let container: HTMLDivElement | null = null
let root: Root | null = null

const renderEntityText = (
  text: string,
  entities: readonly Record<string, unknown>[],
) => {
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => {
    root?.render(<TelegramEntityText entities={entities} text={text} />)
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

describe("TelegramEntityText", () => {
  test("renders exact nested UTF-16 entity intervals without splitting astral text", () => {
    const element = renderEntityText("A😀BCD", [
      { type: "bold", offset: 1, length: 4 },
      { type: "italic", offset: 3, length: 2 },
    ])

    const strong = element.querySelector("strong")
    expect(strong?.textContent).toBe("😀BC")
    expect(strong?.querySelector("em")?.textContent).toBe("BC")
    expect(element.textContent).toBe("A😀BCD")
  })

  test("falls back byte-for-byte to plain React text for invalid ranges", () => {
    const text = "A😀B"
    const element = renderEntityText(text, [
      { type: "bold", offset: 1, length: 1 },
    ])

    expect(element.textContent).toBe(text)
    expect(element.children).toHaveLength(0)
  })

  test("falls back to plain text for crossing intervals", () => {
    const element = renderEntityText("abcdef", [
      { type: "bold", offset: 0, length: 4 },
      { type: "italic", offset: 2, length: 4 },
    ])

    expect(element.textContent).toBe("abcdef")
    expect(element.querySelector("strong")).toBeNull()
  })

  test("links only safe web and Telegram destinations", () => {
    const safeWeb = "https://example.com/path"
    const safeTelegram = "open user"
    const unsafe = "javascript:alert(1)"
    const text = `${safeWeb} ${safeTelegram} ${unsafe}`
    const element = renderEntityText(text, [
      { type: "url", offset: 0, length: safeWeb.length },
      {
        type: "text_link",
        offset: safeWeb.length + 1,
        length: safeTelegram.length,
        url: "tg://user?id=42",
      },
      {
        type: "url",
        offset: safeWeb.length + safeTelegram.length + 2,
        length: unsafe.length,
      },
    ])

    const links = element.querySelectorAll("a")
    expect(links).toHaveLength(2)
    expect(links[0]?.getAttribute("href")).toBe(safeWeb)
    expect(links[0]?.getAttribute("target")).toBe("_blank")
    expect(links[0]?.getAttribute("rel")).toBe("noopener noreferrer")
    expect(links[1]?.getAttribute("href")).toBe("tg://user?id=42")
    expect(links[1]?.hasAttribute("target")).toBe(false)
    expect(element.textContent).toContain(unsafe)
  })

  test("reveals spoilers through a keyboard-operable native control", () => {
    const element = renderEntityText("secret", [
      { type: "spoiler", offset: 0, length: 6 },
    ])
    const spoiler = element.querySelector("button")

    expect(spoiler?.getAttribute("type")).toBe("button")
    expect(spoiler?.getAttribute("aria-expanded")).toBe("false")
    expect(spoiler?.getAttribute("aria-label")).toBe("telegram.revealSpoiler")

    act(() => spoiler?.click())

    expect(spoiler?.getAttribute("aria-expanded")).toBe("true")
    expect(spoiler?.getAttribute("aria-label")).toBe("telegram.hideSpoiler")
    expect(spoiler?.textContent).toBe("secret")
  })

  test("keeps metadata entities visible and non-executable", () => {
    const text = "🙂 2026 Alice code pre quote"
    const emojiOffset = text.indexOf("🙂")
    const dateOffset = text.indexOf("2026")
    const mentionOffset = text.indexOf("Alice")
    const codeOffset = text.indexOf("code")
    const preOffset = text.indexOf("pre")
    const quoteOffset = text.indexOf("quote")
    const element = renderEntityText(text, [
      {
        type: "custom_emoji",
        offset: emojiOffset,
        length: 2,
        customEmojiId: "123",
      },
      {
        type: "date_time",
        offset: dateOffset,
        length: 4,
        unixTime: 1_788_585_600,
        dateTimeFormat: "yyyy",
      },
      {
        type: "text_mention",
        offset: mentionOffset,
        length: 5,
        user: { id: 42, isBot: false, firstName: "Alice" },
      },
      { type: "code", offset: codeOffset, length: 4 },
      { type: "pre", offset: preOffset, length: 3, language: "typescript" },
      { type: "blockquote", offset: quoteOffset, length: 5 },
    ])

    expect(element.textContent).toBe(text)
    expect(
      element.querySelector('[data-telegram-custom-emoji-id="123"]')
        ?.textContent,
    ).toBe("🙂")
    expect(element.querySelector("time")?.getAttribute("datetime")).toBeTruthy()
    expect(
      element.querySelector('[data-telegram-user-id="42"]')?.textContent,
    ).toBe("Alice")
    expect(element.querySelector("code")?.textContent).toBe("code")
    expect(element.querySelector("pre code")?.textContent).toBe("pre")
    expect(element.querySelector("blockquote")?.textContent).toBe("quote")
    expect(element.querySelector("script")).toBeNull()
  })
})
