import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, test, vi } from "vitest"
import { MessageItem } from "@/features/messages/components/message-item"
import type { MessageResourceWithRelations } from "@/features/messages/schema/resource"

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}))

vi.mock("@chatbotx.io/ui/components/ui/avatar", () => ({
  Avatar: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
  AvatarImage: () => null,
  AvatarFallback: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
}))

let container: HTMLDivElement | null = null
let root: Root | null = null

const renderMessage = (message: MessageResourceWithRelations) => {
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root?.render(<MessageItem message={message} />))
  return container
}

const makeMessage = (overrides: Partial<MessageResourceWithRelations> = {}) =>
  ({
    id: "message-1",
    workspaceId: "workspace-1",
    conversationId: "conversation-1",
    createdAt: new Date("2026-08-18T00:00:00.000Z"),
    messageType: "incoming",
    type: "message",
    text: "Plain fallback",
    deletedAt: null,
    attributes: null,
    contentAttributes: null,
    attachments: [],
    ...overrides,
  }) as unknown as MessageResourceWithRelations

afterEach(() => {
  if (root) {
    act(() => root?.unmount())
  }
  container?.remove()
  root = null
  container = null
})

describe("MessageItem Telegram rich content", () => {
  test("renders Telegram entities only from canonical nested Telegram metadata", () => {
    const element = renderMessage(
      makeMessage({
        text: "Hello Telegram",
        contentAttributes: {
          telegram: {
            entities: [{ type: "bold", offset: 0, length: 5 }],
          },
        },
      }),
    )

    expect(
      element.querySelector("[data-telegram-entity-text] strong")?.textContent,
    ).toBe("Hello")
    expect(
      element.querySelector("[data-telegram-entity-text]")?.textContent,
    ).toBe("Hello Telegram")
  })

  test("renders caption entities against the persisted caption fallback", () => {
    const element = renderMessage(
      makeMessage({
        text: "Caption text",
        contentAttributes: {
          telegram: {
            caption: {
              text: "Caption text",
              entities: [{ type: "italic", offset: 0, length: 7 }],
            },
          },
        },
      }),
    )

    expect(
      element.querySelector("[data-telegram-entity-text] em")?.textContent,
    ).toBe("Caption")
    expect(
      element.querySelector("[data-telegram-entity-text]")?.textContent,
    ).toBe("Caption text")
  })

  test("renders Telegram RichBlocks instead of duplicating the plain fallback", () => {
    const element = renderMessage(
      makeMessage({
        text: "Canonical plain fallback",
        contentAttributes: {
          telegram: {
            richMessage: {
              blocks: [
                { type: "heading", size: 2, text: "Rich heading" },
                { type: "paragraph", text: "Rich body" },
              ],
            },
          },
        },
      }),
    )

    expect(element.querySelector("h2")?.textContent).toBe("Rich heading")
    expect(element.querySelector("p")?.textContent).toBe("Rich body")
    expect(element.textContent).not.toContain("Canonical plain fallback")
    expect(element.querySelector("pre")).toBeNull()
  })

  test("falls back to exact plain text for invalid blocks or unsupported markdown", () => {
    const text = '<b>literal</b><script>alert("no")</script>'
    for (const richMessage of [
      { blocks: [null] },
      { markdown: "**literal**" },
    ]) {
      const element = renderMessage(
        makeMessage({
          text,
          contentAttributes: { telegram: { richMessage } },
        }),
      )

      expect(element.querySelector("pre")?.textContent).toBe(text)
      expect(element.querySelector("strong")).toBeNull()
      expect(element.querySelector("script")).toBeNull()

      act(() => root?.unmount())
      container?.remove()
      root = null
      container = null
    }
  })

  test("preserves plain text as one exact text node without Telegram metadata", () => {
    const text = '<b>literal</b><script>alert("no")</script>'
    const element = renderMessage(makeMessage({ text }))
    const pre = element.querySelector("pre")

    expect(pre?.textContent).toBe(text)
    expect(pre?.childNodes).toHaveLength(1)
    expect(pre?.firstChild?.nodeType).toBe(Node.TEXT_NODE)
    expect(element.querySelector("strong")).toBeNull()
    expect(element.querySelector("script")).toBeNull()
  })

  test("does not interpret lookalike Telegram metadata", () => {
    const text = "Keep this exact output"
    const element = renderMessage(
      makeMessage({
        text,
        contentAttributes: {
          entities: [{ type: "bold", offset: 0, length: 4 }],
        },
      }),
    )
    const pre = element.querySelector("pre")

    expect(pre?.textContent).toBe(text)
    expect(pre?.childNodes).toHaveLength(1)
    expect(pre?.firstChild?.nodeType).toBe(Node.TEXT_NODE)
    expect(element.querySelector("strong")).toBeNull()
  })

  test("renders validated Telegram HTML from conventional, rich, and caption metadata", () => {
    const html =
      '<b>Bold</b> <tg-spoiler>hidden</tg-spoiler> <a href="https://example.com/path">Example</a>'
    const text = "Bold hidden Example"
    for (const telegram of [
      { html },
      { richMessage: { html } },
      { caption: { html } },
    ]) {
      const element = renderMessage(
        makeMessage({ text, contentAttributes: { telegram } }),
      )

      expect(element.querySelector("strong")?.textContent).toBe("Bold")
      expect(element.querySelector("button")?.textContent).toBe("hidden")
      expect(element.querySelector("a")?.getAttribute("href")).toBe(
        "https://example.com/path",
      )
      expect(element.textContent).toContain(text)

      act(() => root?.unmount())
      container?.remove()
      root = null
      container = null
    }
  })

  test("renders validated Telegram HTML without requiring fallback text", () => {
    const element = renderMessage(
      makeMessage({
        text: null,
        contentAttributes: { telegram: { html: "<b>Only HTML</b>" } },
      }),
    )

    expect(element.querySelector("strong")?.textContent).toBe("Only HTML")
  })

  test("falls back to exact plain text for unsafe Telegram HTML", () => {
    const text = "Safe fallback"
    for (const telegram of [
      { html: '<a href="javascript:alert(1)">unsafe</a>' },
      {
        entities: [{ type: "bold", offset: 0, length: 4 }],
        html: "<b>ambiguous</b>",
      },
      {
        richMessage: {
          blocks: [null],
          html: "<b>ambiguous</b>",
        },
      },
    ]) {
      const element = renderMessage(
        makeMessage({ text, contentAttributes: { telegram } }),
      )

      expect(element.querySelector("pre")?.textContent).toBe(text)
      expect(element.querySelector("a")).toBeNull()
      expect(element.querySelector("strong")).toBeNull()

      act(() => root?.unmount())
      container?.remove()
      root = null
      container = null
    }
  })
})
