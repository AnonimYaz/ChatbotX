// @vitest-environment jsdom

import type { TelegramMessageOptions as TelegramMessageOptionsContract } from "@chatbotx.io/flow-config"
import {
  act,
  createElement,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const harness = vi.hoisted(() => ({
  activeConversationId: "telegram-conversation" as string | null,
  conversations: [] as Record<string, unknown>[],
  generatedId: 0,
  messages: [] as Record<string, unknown>[],
  replyToMessage: null,
  values: {} as Record<string, unknown>,
  watchers: new Set<(values: Record<string, unknown>) => void>(),
}))

vi.mock("@chatbotx.io/utils", async () => {
  const actual =
    await vi.importActual<typeof import("@chatbotx.io/utils")>(
      "@chatbotx.io/utils",
    )
  return {
    ...actual,
    createId: () => `generated-${++harness.generatedId}`,
  }
})

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key}:${Object.values(values).join(":")}` : key,
}))

vi.mock("@chatbotx.io/ui/components/ui/button", () => ({
  Button: ({
    children,
    type = "button",
    ...props
  }: {
    children?: ReactNode
    type?: "button" | "reset" | "submit"
  }) =>
    // biome-ignore lint/a11y/useButtonType: mock forwards the explicit component type
    createElement("button", { ...props, type }, children),
}))

vi.mock("@chatbotx.io/ui/components/ui/input", () => ({
  Input: (props: InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
}))

vi.mock("@chatbotx.io/ui/components/ui/textarea", () => ({
  Textarea: (props: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
    <textarea {...props} />
  ),
}))

vi.mock("@chatbotx.io/ui/components/ui/switch", () => ({
  Switch: ({
    checked,
    onCheckedChange,
    ...props
  }: {
    checked?: boolean
    onCheckedChange?: (checked: boolean) => void
    [key: string]: unknown
  }) => (
    <button
      {...props}
      aria-checked={checked}
      onClick={() => onCheckedChange?.(!checked)}
      role="switch"
      type="button"
    />
  ),
}))

vi.mock("@/features/telegram/components/telegram-rich-text-editor", () => ({
  TelegramRichTextEditor: ({
    initialContent,
    onChange,
    placeholder,
  }: {
    initialContent?: unknown
    onChange?: (value: {
      document: unknown
      html: string
      plainText: string
    }) => void
    placeholder?: string
  }) => (
    <textarea
      aria-label={placeholder}
      data-initial={
        typeof initialContent === "string" ? initialContent : undefined
      }
      onChange={(event) =>
        onChange?.({
          document: {},
          html: `<b>${event.target.value}</b>`,
          plainText: event.target.value,
        })
      }
    />
  ),
}))

vi.mock("@/features/telegram/components/telegram-rich-message-editor", () => ({
  TelegramRichMessageEditor: ({
    labels,
    onChange,
  }: {
    labels: { source: string }
    onChange: (value: {
      draftSequence: {
        draftId: number
        intervalMs: number
        updates: { html: string }[]
      }
      richMessage: { markdown: string }
    }) => void
  }) => (
    <button
      aria-label={labels.source}
      onClick={() =>
        onChange({
          draftSequence: {
            draftId: 7,
            intervalMs: 250,
            updates: [{ html: "<tg-thinking>Preparing</tg-thinking>" }],
          },
          richMessage: { markdown: "**Advanced body**" },
        })
      }
      type="button"
    >
      advanced editor
    </button>
  ),
}))

vi.mock("@next-safe-action/adapter-react-hook-form/hooks", () => ({
  useHookFormAction: (
    _action: unknown,
    _resolver: unknown,
    options: {
      actionProps: Record<string, unknown>
      formProps: { defaultValues: Record<string, unknown> }
    },
  ) => {
    if (Object.keys(harness.values).length === 0) {
      harness.values = { ...options.formProps.defaultValues }
    }
    const notify = () => {
      for (const watcher of harness.watchers) {
        watcher(harness.values)
      }
    }
    return {
      form: {
        control: {},
        formState: { isSubmitting: false, isValid: true },
        getValues: (name: string) => harness.values[name],
        reset: (values: Record<string, unknown>) => {
          harness.values = { ...values }
          notify()
        },
        setValue: (name: string, value: unknown) => {
          harness.values[name] = value
          notify()
        },
        watch: (callback: (values: Record<string, unknown>) => void) => {
          harness.watchers.add(callback)
          return { unsubscribe: () => harness.watchers.delete(callback) }
        },
      },
      handleSubmitWithAction: vi.fn(),
    }
  },
}))

vi.mock("react-hook-form", () => ({
  Controller: ({
    name,
    render,
  }: {
    name: string
    render: (props: { field: Record<string, unknown> }) => ReactNode
  }) =>
    render({
      field: {
        name,
        onChange: (event: { target?: { value?: string } } | string) => {
          harness.values[name] =
            typeof event === "string" ? event : (event.target?.value ?? "")
        },
        value: harness.values[name] ?? "",
      },
    }),
  useWatch: ({ name }: { name: string }) => harness.values[name],
}))

vi.mock("next-safe-action/hooks", () => ({
  useAction: () => ({ execute: vi.fn() }),
}))

vi.mock("@/features/conversations/actions/disable-bot.action", () => ({
  disableBotAction: vi.fn(),
}))

vi.mock("@/features/messages/actions/create-message.action", () => ({
  createMessageAction: vi.fn(),
}))

vi.mock("@/lib/auth/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { id: "user-1" } } }) },
}))

vi.mock("@/features/chat/store/chat-store-provider", () => ({
  useChatStore: (selector: (state: object) => unknown) =>
    selector({
      ...harness,
      appendMessage: vi.fn(),
      setReplyToMessage: vi.fn(),
      updateConversation: vi.fn(),
    }),
}))

vi.mock("@chatbotx.io/ui/components/ui/form", () => ({
  Form: ({ children }: { children: ReactNode }) => children,
}))

vi.mock("@chatbotx.io/ui/components/ui/alert-dialog", () => ({
  AlertDialog: ({ children }: { children?: ReactNode }) => children ?? null,
  AlertDialogAction: ({ children }: { children?: ReactNode }) =>
    children ?? null,
  AlertDialogCancel: ({ children }: { children?: ReactNode }) =>
    children ?? null,
  AlertDialogContent: ({ children }: { children?: ReactNode }) =>
    children ?? null,
  AlertDialogDescription: ({ children }: { children?: ReactNode }) =>
    children ?? null,
  AlertDialogFooter: ({ children }: { children?: ReactNode }) =>
    children ?? null,
  AlertDialogHeader: ({ children }: { children?: ReactNode }) =>
    children ?? null,
  AlertDialogTitle: ({ children }: { children?: ReactNode }) =>
    children ?? null,
  AlertDialogTrigger: ({ children }: { children?: ReactNode }) =>
    children ?? null,
}))

vi.mock("@/features/inboxes/components/inbox-icon", () => ({
  InboxIcon: () => null,
}))

vi.mock("@/features/saved-replies/quick-replies-popover", () => ({
  QuickRepliesPopover: ({ children }: { children: ReactNode }) => children,
}))

vi.mock("@/features/messages/components/file-upload", () => ({
  FileUploadPreview: () => null,
}))

vi.mock("@/features/messages/components/input-menu", () => ({
  InputMenu: () => <div data-testid="legacy-input-menu" />,
}))

const { TelegramMessageOptions } = await import(
  "@/features/telegram/components/telegram-message-options"
)
const { MessageInput } = await import(
  "@/features/messages/components/message-input"
)

const click = (element: Element | null): void => {
  if (!(element instanceof HTMLElement)) {
    throw new TypeError("Expected clickable element")
  }
  act(() => element.dispatchEvent(new MouseEvent("click", { bubbles: true })))
}

const change = (element: Element | null, value: string): void => {
  if (
    !(
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    )
  ) {
    throw new TypeError("Expected input element")
  }
  const prototype =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, value)
  act(() => element.dispatchEvent(new Event("input", { bubbles: true })))
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true
  harness.generatedId = 0
  harness.values = {}
  harness.watchers.clear()
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe("TelegramMessageOptions", () => {
  const renderControlled = (hasFiles = true) => {
    let latest: TelegramMessageOptionsContract | undefined
    let text = "Plain fallback"
    let draftKey = "draft-1"

    const Harness = () => (
      <TelegramMessageOptions
        draftKey={draftKey}
        hasFiles={hasFiles}
        onChange={(value) => {
          latest = value
          root.render(<Harness />)
        }}
        onTextChange={(value) => {
          text = value
          root.render(<Harness />)
        }}
        text={text}
        value={latest}
      />
    )

    act(() => root.render(<Harness />))
    return {
      getLatest: () => latest,
      getText: () => text,
      restore: (value: TelegramMessageOptionsContract) => {
        latest = value
        act(() => root.render(<Harness />))
      },
      reset: () => {
        latest = undefined
        text = ""
        draftKey = "draft-2"
        act(() => root.render(<Harness />))
      },
    }
  }

  test("round-trips conventional formatting and canonical delivery options", () => {
    const state = renderControlled()
    click(container.querySelector('[aria-label="toggle"]'))

    change(
      container.querySelector('[aria-label="body.placeholder"]'),
      "Formatted",
    )
    change(
      container.querySelector('[aria-label="preview.url"]'),
      "https://example.com/card",
    )
    click(container.querySelector('[aria-label="preview.size.large"]'))
    click(container.querySelector('[aria-label="preview.above"]'))
    click(container.querySelector('[aria-label="preview.disabled"]'))
    change(container.querySelector('[aria-label="effect.label"]'), "effect-42")
    click(container.querySelector('[aria-label="delivery.silent"]'))
    click(container.querySelector('[aria-label="delivery.protected"]'))
    change(
      container.querySelector('[aria-label="caption.placeholder"]'),
      "Caption",
    )
    click(container.querySelector('[aria-label="caption.spoiler"]'))
    click(container.querySelector('[aria-label="caption.above"]'))

    expect(state.getText()).toBe("Formatted")
    expect(state.getLatest()).toEqual({
      caption: {
        hasSpoiler: true,
        html: "<b>Caption</b>",
        showCaptionAboveMedia: true,
      },
      disableNotification: true,
      html: "<b>Formatted</b>",
      linkPreviewOptions: {
        isDisabled: true,
        preferLargeMedia: true,
        showAboveText: true,
        url: "https://example.com/card",
      },
      messageEffectId: "effect-42",
      protectContent: true,
    })
    expect(container.textContent).toContain("eligibility.customEmoji")
    expect(container.textContent).toContain("eligibility.effects")
    expect(container.textContent).toContain("eligibility.richLimits")
    expect(container.textContent).toContain("eligibility.drafts")
  })

  test("switches to an advanced rich message with a draft sequence and resets to conventional mode", () => {
    const state = renderControlled(false)
    click(container.querySelector('[aria-label="toggle"]'))
    click(container.querySelector('[aria-label="mode.advanced"]'))
    click(container.querySelector('[aria-label="advanced.source"]'))

    expect(state.getLatest()).toEqual({
      draftSequence: {
        draftId: 7,
        intervalMs: 250,
        updates: [{ html: "<tg-thinking>Preparing</tg-thinking>" }],
      },
      richMessage: { markdown: "**Advanced body**" },
    })
    expect(
      container
        .querySelector('[aria-label="mode.advanced"]')
        ?.getAttribute("aria-pressed"),
    ).toBe("true")

    state.reset()
    click(container.querySelector('[aria-label="toggle"]'))
    expect(
      container
        .querySelector('[aria-label="mode.conventional"]')
        ?.getAttribute("aria-pressed"),
    ).toBe("true")
    expect(
      (
        container.querySelector(
          '[aria-label="effect.label"]',
        ) as HTMLInputElement
      ).value,
    ).toBe("")
  })

  test("reveals an externally restored advanced draft after a submission reset", () => {
    const state = renderControlled(false)
    state.reset()
    state.restore({ richMessage: { markdown: "**Recovered**" } })

    expect(
      container
        .querySelector('[aria-label="toggle"]')
        ?.getAttribute("aria-checked"),
    ).toBe("true")
    expect(
      container
        .querySelector('[aria-label="mode.advanced"]')
        ?.getAttribute("aria-pressed"),
    ).toBe("true")
  })

  test("hydrates externally restored conventional HTML", () => {
    const state = renderControlled(false)
    state.restore({ html: "<b>Recovered</b>" })

    expect(
      container
        .querySelector('[aria-label="body.placeholder"]')
        ?.getAttribute("data-initial"),
    ).toBe("<b>Recovered</b>")
  })
})

describe("MessageInput Telegram visibility", () => {
  const older = {
    channel: "whatsapp",
    id: "101",
    inboxId: "101",
    lastMessageAt: "2026-08-18T09:00:00.000Z",
  }
  const newerTelegram = {
    channel: "telegram",
    id: "202",
    inboxId: "202",
    lastMessageAt: "2026-08-18T10:00:00.000Z",
  }

  test("uses the server-equivalent resolved target and keeps non-Telegram textarea/menu markup unchanged", () => {
    harness.activeConversationId = "telegram-conversation"
    harness.conversations = [
      {
        botEnabled: true,
        botResumeAt: null,
        contactInboxes: [older, newerTelegram],
        id: "telegram-conversation",
        sourceId: null,
        workspaceId: "ws-1",
      },
    ]
    act(() => root.render(<MessageInput />))

    expect(container.querySelector('[aria-label="toggle"]')).not.toBeNull()
    expect(
      container.querySelector('[data-testid="legacy-input-menu"]'),
    ).not.toBeNull()

    harness.activeConversationId = "whatsapp-conversation"
    harness.conversations = [
      {
        botEnabled: true,
        botResumeAt: null,
        contactInboxes: [
          newerTelegram,
          {
            ...older,
            id: "303",
            inboxId: "303",
            lastMessageAt: "2026-08-18T11:00:00.000Z",
          },
        ],
        id: "whatsapp-conversation",
        sourceId: null,
        workspaceId: "ws-1",
      },
    ]
    act(() => root.render(<MessageInput />))

    const textarea = container.querySelector(
      'textarea[aria-label="actions.typeMessage"]',
    )
    expect(container.querySelector('[aria-label="toggle"]')).toBeNull()
    expect(textarea?.getAttribute("placeholder")).toBe(
      "actions.messagePlaceholder",
    )
    for (const className of [
      "h-16",
      "resize-none",
      "border-0",
      "px-1.5",
      "py-1",
      "shadow-none",
    ]) {
      expect(textarea?.classList.contains(className)).toBe(true)
    }
    expect(
      container.querySelector('[data-testid="legacy-input-menu"]'),
    ).not.toBeNull()
  })
})
