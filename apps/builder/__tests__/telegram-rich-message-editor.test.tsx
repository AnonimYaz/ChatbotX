// @vitest-environment jsdom

import type { TelegramRichMessage } from "@chatbotx.io/flow-config"
import {
  act,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react"
import { createRoot, type Root } from "react-dom/client"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { TelegramRichMessageTemplateId } from "@/features/telegram/lib/rich-message-templates"

vi.mock("@chatbotx.io/ui/components/ui/button", () => ({
  Button: ({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button {...props}>{children}</button>
  ),
}))

vi.mock("@chatbotx.io/ui/components/ui/input", () => ({
  Input: (props: InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
}))

vi.mock("@chatbotx.io/ui/components/ui/switch", () => ({
  Switch: ({
    checked,
    disabled,
    onCheckedChange,
    ...props
  }: {
    checked?: boolean
    disabled?: boolean
    onCheckedChange?: (checked: boolean) => void
    [key: string]: unknown
  }) => (
    <button
      {...props}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange?.(!checked)}
      role="switch"
      type="button"
    />
  ),
}))

vi.mock("@chatbotx.io/ui/components/ui/textarea", () => ({
  Textarea: (props: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
    <textarea {...props} />
  ),
}))

const {
  MAX_TELEGRAM_RICH_MESSAGE_JSON_SOURCE_CODE_UNITS,
  TELEGRAM_RICH_MESSAGE_EDITOR_MODES,
  TelegramRichMessageEditor,
  applyTelegramRichMessageEditorSource,
} = await import("@/features/telegram/components/telegram-rich-message-editor")
const { TelegramRichMessagePreview } = await import(
  "@/features/telegram/components/telegram-rich-message-preview"
)
const { TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG } = await import(
  "@/features/telegram/lib/rich-message-templates"
)

type EditorValue = Parameters<typeof TelegramRichMessageEditor>[0]["value"]
type EditorLabels = Parameters<typeof TelegramRichMessageEditor>[0]["labels"]

const BLOCK_ERROR_PATTERN = /official|type/i
const MEDIA_ERROR_PATTERN = /id|invalid|format/i
const THINKING_ERROR_PATTERN = /thinking|draft/i
const SOURCE_LIMIT_ERROR_PATTERN = /length|limit|large/i
const JSON_ERROR_PATTERN = /JSON|syntax|unexpected/i

const labels = {
  addDraft: "Add draft",
  draft: (index: number) => `Draft ${index + 1}`,
  draftId: "Draft ID",
  emptyPreview: "Nothing to preview",
  finalMessage: "Final message",
  intervalMs: "Draft interval (ms)",
  modeGroup: "Rich message representation",
  modes: {
    blocks: "Blocks JSON",
    html: "Rich HTML",
    markdown: "Rich Markdown",
    media: "Embedded media JSON",
  },
  preview: "Safe preview",
  removeDraft: "Remove draft",
  settingsGroup: "Rich message settings",
  source: "Rich message source",
  template: (id: TelegramRichMessageTemplateId) => `Insert ${id}`,
  templateGroup: "Rich HTML templates",
  toggleRtl: "Right-to-left message",
  toggleSkipEntityDetection: "Skip entity detection",
} satisfies EditorLabels

const initialValue = {
  richMessage: {
    html: "<p>Initial</p>",
    isRtl: true,
    skipEntityDetection: true,
  },
} satisfies EditorValue

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
})

const click = (element: Element | null): void => {
  if (!(element instanceof HTMLElement)) {
    throw new TypeError("Expected a clickable element")
  }
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }))
  })
}

const changeInput = (
  element: Element | null,
  value: string,
  eventType: "change" | "input" = "input",
): void => {
  if (
    !(
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    )
  ) {
    throw new TypeError("Expected an input element")
  }
  const prototype =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, value)
  act(() => {
    element.dispatchEvent(new Event(eventType, { bubbles: true }))
  })
}

const renderControlledEditor = (startingValue: EditorValue = initialValue) => {
  const changes: EditorValue[] = []
  let latest = startingValue

  const Harness = () => (
    <TelegramRichMessageEditor
      labels={labels}
      onChange={(value) => {
        changes.push(value)
        latest = value
        root.render(<Harness />)
      }}
      value={latest}
    />
  )

  act(() => {
    root.render(<Harness />)
  })

  return { changes, getLatest: () => latest }
}

describe("applyTelegramRichMessageEditorSource", () => {
  test("enforces one runtime representation while preserving common settings", () => {
    const markdown = applyTelegramRichMessageEditorSource({
      current: initialValue.richMessage,
      mode: "markdown",
      source: "**Updated**",
      target: "final",
    })

    expect(markdown).toEqual({
      success: true,
      value: {
        isRtl: true,
        markdown: "**Updated**",
        skipEntityDetection: true,
      },
    })
    if (!markdown.success) {
      throw new TypeError(markdown.error)
    }
    expect(Object.hasOwn(markdown.value, "html")).toBe(false)
    expect(Object.hasOwn(markdown.value, "blocks")).toBe(false)

    const blocks = applyTelegramRichMessageEditorSource({
      current: markdown.value,
      mode: "blocks",
      source: '[{"type":"paragraph","text":"Hello"}]',
      target: "final",
    })
    expect(blocks).toMatchObject({
      success: true,
      value: { blocks: [{ text: "Hello", type: "paragraph" }] },
    })
  })

  test("edits embedded media without introducing another representation", () => {
    const result = applyTelegramRichMessageEditorSource({
      current: initialValue.richMessage,
      mode: "media",
      source:
        '[{"id":"hero","media":{"type":"photo","media":"https://example.com/hero.jpg"}}]',
      target: "final",
    })

    expect(result).toEqual({
      success: true,
      value: {
        html: "<p>Initial</p>",
        isRtl: true,
        media: [
          {
            id: "hero",
            media: {
              media: "https://example.com/hero.jpg",
              type: "photo",
            },
          },
        ],
        skipEntityDetection: true,
      },
    })
  })

  test("validates strict block and media JSON through final and draft schemas", () => {
    const invalidBlock = applyTelegramRichMessageEditorSource({
      current: initialValue.richMessage,
      mode: "blocks",
      source: '[{"type":"not_official"}]',
      target: "final",
    })
    const invalidMedia = applyTelegramRichMessageEditorSource({
      current: initialValue.richMessage,
      mode: "media",
      source:
        '[{"id":"spaces are invalid","media":{"type":"photo","media":"x"}}]',
      target: "final",
    })
    const finalThinking = applyTelegramRichMessageEditorSource({
      current: initialValue.richMessage,
      mode: "blocks",
      source: '[{"type":"thinking","text":"Working"}]',
      target: "final",
    })
    const draftThinking = applyTelegramRichMessageEditorSource({
      current: { html: "Draft" },
      mode: "blocks",
      source: '[{"type":"thinking","text":"Working"}]',
      target: "draft",
    })
    const finalThinkingHtml = applyTelegramRichMessageEditorSource({
      current: initialValue.richMessage,
      mode: "html",
      source: "<tg-thinking>Working</tg-thinking>",
      target: "final",
    })

    expect(invalidBlock).toMatchObject({ success: false })
    expect(invalidBlock.success ? "" : invalidBlock.error).toMatch(
      BLOCK_ERROR_PATTERN,
    )
    expect(invalidMedia).toMatchObject({ success: false })
    expect(invalidMedia.success ? "" : invalidMedia.error).toMatch(
      MEDIA_ERROR_PATTERN,
    )
    expect(finalThinking).toMatchObject({ success: false })
    expect(finalThinking.success ? "" : finalThinking.error).toMatch(
      THINKING_ERROR_PATTERN,
    )
    expect(finalThinkingHtml).toMatchObject({ success: false })
    expect(finalThinkingHtml.success ? "" : finalThinkingHtml.error).toMatch(
      THINKING_ERROR_PATTERN,
    )
    expect(draftThinking).toMatchObject({ success: true })
  })

  test("caps JSON before parsing and returns bounded actionable errors", () => {
    const tooLarge = `[${" ".repeat(
      MAX_TELEGRAM_RICH_MESSAGE_JSON_SOURCE_CODE_UNITS,
    )}]`
    const result = applyTelegramRichMessageEditorSource({
      current: initialValue.richMessage,
      mode: "blocks",
      source: tooLarge,
      target: "final",
    })

    expect(result).toMatchObject({ success: false })
    expect(result.success ? "" : result.error).toMatch(
      SOURCE_LIMIT_ERROR_PATTERN,
    )
    expect((result.success ? "" : result.error).length).toBeLessThanOrEqual(720)
  })
})

describe("TelegramRichMessageEditor", () => {
  test("exposes keyboard-accessible modes and emits only canonical valid values", () => {
    const { changes, getLatest } = renderControlledEditor()
    const htmlTab = container.querySelector('[aria-label="Rich HTML"]')
    const markdownTab = container.querySelector('[aria-label="Rich Markdown"]')

    expect(TELEGRAM_RICH_MESSAGE_EDITOR_MODES).toEqual([
      "html",
      "markdown",
      "blocks",
      "media",
    ])
    expect(htmlTab?.getAttribute("role")).toBe("tab")
    expect(htmlTab?.getAttribute("aria-selected")).toBe("true")

    if (!(htmlTab instanceof HTMLElement)) {
      throw new TypeError("Expected HTML tab")
    }
    htmlTab.focus()
    act(() => {
      htmlTab.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "ArrowRight" }),
      )
    })
    expect(document.activeElement).toBe(markdownTab)

    click(markdownTab)
    expect(getLatest().richMessage).toEqual({
      isRtl: true,
      markdown: "\u200B",
      skipEntityDetection: true,
    })
    expect(changes).toHaveLength(1)

    const source = container.querySelector(
      'textarea[aria-label="Rich message source"]',
    )
    changeInput(source, "_canonical markdown_")
    expect(getLatest().richMessage).toEqual({
      isRtl: true,
      markdown: "_canonical markdown_",
      skipEntityDetection: true,
    })
  })

  test("shows bounded JSON errors and does not emit invalid intermediate input", () => {
    const { changes } = renderControlledEditor()
    click(container.querySelector('[aria-label="Blocks JSON"]'))
    const countAfterModeSwitch = changes.length

    changeInput(
      container.querySelector('textarea[aria-label="Rich message source"]'),
      "{not JSON",
    )

    expect(container.querySelector('[role="alert"]')?.textContent).toMatch(
      JSON_ERROR_PATTERN,
    )
    expect(changes).toHaveLength(countAfterModeSwitch)
  })

  test("offers every final HTML template and inserts a canonical template", () => {
    const { getLatest } = renderControlledEditor()
    const finalTemplateIds = TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG.filter(
      ({ supports }) => supports.final,
    ).map(({ id }) => id)

    for (const id of finalTemplateIds) {
      expect(
        container.querySelector(`[aria-label="${labels.template(id)}"]`),
      ).not.toBeNull()
    }
    expect(container.querySelector('[aria-label="Insert thinking"]')).toBeNull()

    click(container.querySelector('[aria-label="Insert divider"]'))
    expect(getLatest().richMessage).toMatchObject({
      html: "<p>Initial</p><hr/>",
    })
  })

  test("round-trips RTL and skip-entity-detection settings", () => {
    const { getLatest } = renderControlledEditor()

    click(container.querySelector('[aria-label="Right-to-left message"]'))
    click(container.querySelector('[aria-label="Skip entity detection"]'))

    expect(getLatest().richMessage).toEqual({ html: "<p>Initial</p>" })
  })

  test("bounds draft updates, exposes thinking only for drafts, and edits sequence metadata", () => {
    const { getLatest } = renderControlledEditor()

    click(container.querySelector('[aria-label="Add draft"]'))
    expect(getLatest().draftSequence?.updates).toHaveLength(1)
    expect(
      container.querySelector('[aria-label="Insert thinking"]'),
    ).not.toBeNull()

    for (let index = 1; index < 10; index += 1) {
      click(container.querySelector('[aria-label="Add draft"]'))
    }
    expect(getLatest().draftSequence?.updates).toHaveLength(10)
    expect(container.querySelector('[aria-label="Add draft"]')).toHaveProperty(
      "disabled",
      true,
    )

    changeInput(
      container.querySelector('input[aria-label="Draft ID"]'),
      "42",
      "change",
    )
    changeInput(
      container.querySelector('input[aria-label="Draft interval (ms)"]'),
      "750",
      "change",
    )
    expect(getLatest().draftSequence).toMatchObject({
      draftId: 42,
      intervalMs: 750,
    })
  })
})

describe("TelegramRichMessagePreview", () => {
  test("renders hostile HTML and media as inert React text without executable elements", () => {
    const hostile = {
      html: '<script>alert("x")</script><img src=x onerror=alert(1)>Visible',
      media: [
        {
          id: "unsafe",
          media: { media: "javascript:alert(2)", type: "photo" },
        },
      ],
    } satisfies TelegramRichMessage

    const markup = renderToStaticMarkup(
      <TelegramRichMessagePreview
        emptyLabel={labels.emptyPreview}
        label={labels.preview}
        message={hostile}
        target="final"
      />,
    )
    const preview = document.createElement("div")
    preview.innerHTML = markup

    expect(preview.querySelector("script")).toBeNull()
    expect(preview.querySelector("img")).toBeNull()
    expect(preview.querySelector("iframe")).toBeNull()
    expect(preview.textContent).toContain("Visible")
    expect(preview.textContent).toContain("javascript:alert(2)")
  })

  test("renders a bounded structural approximation for nested blocks and RTL", () => {
    const markup = renderToStaticMarkup(
      <TelegramRichMessagePreview
        emptyLabel={labels.emptyPreview}
        label={labels.preview}
        message={{
          blocks: [
            {
              text: {
                text: ["Hello ", { text: "world", type: "bold" }],
                type: "spoiler",
              },
              type: "paragraph",
            },
          ],
          isRtl: true,
        }}
        target="final"
      />,
    )
    const preview = document.createElement("div")
    preview.innerHTML = markup

    expect(preview.firstElementChild?.getAttribute("dir")).toBe("rtl")
    expect(preview.textContent).toContain("paragraph")
    expect(preview.textContent).toContain("Hello world")
  })
})
