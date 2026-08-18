// @vitest-environment jsdom

import { act, createElement, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { MessageInput } from "../src/features/messages/components/message-input"
import {
  buildOptimisticManualMessage,
  createMessageRequest,
  resolveManualMessageContentAttributes,
  resolveManualMessageTarget,
} from "../src/features/messages/schema/mutation"

type ActionLifecycle = {
  onError?: (args: { error: { serverError?: string }; input: unknown }) => void
  onExecute: (args: { input: unknown }) => void
  onSettled?: (args: { input: unknown }) => void
  onSuccess: (args: { input: unknown }) => void
}

const messageInputHarness = vi.hoisted(() => {
  const reset = vi.fn()
  const setValue = vi.fn()

  return {
    appendMessage: vi.fn(),
    disableBot: vi.fn(),
    generatedId: 0,
    lifecycles: [] as Array<{
      conversationId: string | null
      lifecycle: ActionLifecycle
    }>,
    submissions: [] as Array<{ input: Record<string, unknown> }>,
    reset,
    resetFormAndAction: vi.fn(),
    setReplyToMessage: vi.fn(),
    setValue,
    values: {} as Record<string, unknown>,
    watchers: new Set<(values: Record<string, unknown>) => void>(),
  }
})

const telegramConversationA = {
  id: "conv-a",
  workspaceId: "ws-1",
  botEnabled: true,
  botResumeAt: null,
  sourceId: null,
  contactInboxes: [
    {
      id: "ci-a",
      inboxId: "inbox-a",
      channel: "telegram",
      lastMessageAt: "2026-08-18T10:00:00.000Z",
    },
  ],
}

const telegramConversationB = {
  ...telegramConversationA,
  id: "conv-b",
  contactInboxes: [
    {
      ...telegramConversationA.contactInboxes[0],
      id: "ci-b",
      inboxId: "inbox-b",
    },
  ],
}

const GENERATED_CLIENT_ID_PATTERN = /^generated-/

const chatState = vi.hoisted(() => ({
  activeConversationId: "conv-a" as string | null,
  conversations: [] as Record<string, unknown>[],
  messages: [] as Record<string, unknown>[],
  replyToMessage: null,
}))

vi.mock("@chatbotx.io/utils", async () => {
  const actual =
    await vi.importActual<typeof import("@chatbotx.io/utils")>(
      "@chatbotx.io/utils",
    )
  return {
    ...actual,
    createId: () => `generated-${++messageInputHarness.generatedId}`,
  }
})

vi.mock("@next-safe-action/adapter-react-hook-form/hooks", () => ({
  useHookFormAction: (
    _action: unknown,
    _resolver: unknown,
    options: {
      actionProps: ActionLifecycle
      formProps: { defaultValues: Record<string, unknown> }
    },
  ) => {
    if (Object.keys(messageInputHarness.values).length === 0) {
      messageInputHarness.values = { ...options.formProps.defaultValues }
    }
    messageInputHarness.lifecycles.push({
      conversationId: chatState.activeConversationId,
      lifecycle: options.actionProps,
    })
    return {
      form: {
        control: {},
        formState: { isSubmitting: false, isValid: true },
        getValues: (name: string) => messageInputHarness.values[name],
        reset: messageInputHarness.reset,
        setValue: messageInputHarness.setValue,
        watch: (callback: (values: Record<string, unknown>) => void) => {
          messageInputHarness.watchers.add(callback)
          return {
            unsubscribe: () => messageInputHarness.watchers.delete(callback),
          }
        },
      },
      handleSubmitWithAction: () => {
        const input = { ...messageInputHarness.values }
        messageInputHarness.submissions.push({ input })
        options.actionProps.onExecute({ input })
      },
      resetFormAndAction: messageInputHarness.resetFormAndAction,
    }
  },
}))

vi.mock("react-hook-form", () => ({
  Controller: ({
    render,
  }: {
    render: (props: { field: object }) => ReactNode
  }) => render({ field: {} }),
  useWatch: () => [],
}))

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}))

vi.mock("next-safe-action/hooks", () => ({
  useAction: () => ({ execute: messageInputHarness.disableBot }),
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
      ...chatState,
      appendMessage: messageInputHarness.appendMessage,
      setReplyToMessage: messageInputHarness.setReplyToMessage,
      updateConversation: vi.fn(),
    }),
}))

vi.mock("@chatbotx.io/ui/components/ui/form", () => ({
  Form: ({ children }: { children: ReactNode }) => children,
}))

vi.mock("@chatbotx.io/ui/components/ui/textarea", () => ({
  Textarea: (props: Record<string, unknown>) =>
    createElement("textarea", {
      ...props,
      onChange: (event: { target: { value: string } }) => {
        messageInputHarness.values.text = event.target.value
        for (const watcher of messageInputHarness.watchers) {
          watcher(messageInputHarness.values)
        }
      },
      value: messageInputHarness.values.text ?? "",
    }),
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
    // biome-ignore lint/a11y/useButtonType: the mock forwards the component's explicit type
    createElement("button", { ...props, type }, children),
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
  InputMenu: () => null,
}))

const fallbackText = "Hello 😀 from Telegram"
const validRichMessage = {
  blocks: [
    {
      type: "paragraph" as const,
      text: ["Hello ", { type: "bold", text: "from Telegram" }],
    },
  ],
}

const validTelegramOptions = {
  richMessage: validRichMessage,
  caption: {
    text: "Photo caption",
    entities: [{ type: "bold" as const, offset: 0, length: 5 }],
    hasSpoiler: true,
    showCaptionAboveMedia: true,
  },
  linkPreviewOptions: {
    url: "https://example.com/article",
    preferLargeMedia: true,
    showAboveText: true,
  },
  messageEffectId: "effect-42",
  disableNotification: true,
  protectContent: true,
  keyboardMode: "inline" as const,
  draftSequence: {
    draftId: 42,
    intervalMs: 250,
    updates: [
      {
        blocks: [
          {
            type: "thinking" as const,
            text: "Preparing",
          },
        ],
      },
    ],
  },
}

describe("createMessageRequest Telegram options", () => {
  test("returns canonical Telegram options paired with required plain fallback text", () => {
    const parsed = createMessageRequest.parse({
      text: fallbackText,
      telegram: validTelegramOptions,
      channel: "telegram",
      contentAttributes: {
        attackerControlled: true,
      },
    })

    expect(parsed).toEqual({
      text: fallbackText,
      telegram: validTelegramOptions,
      telegramMetadataEnvelope: expect.any(String),
    })
    if (!("telegramMetadataEnvelope" in parsed)) {
      throw new TypeError("Expected the bounded Telegram metadata envelope")
    }
    expect(JSON.parse(parsed.telegramMetadataEnvelope)).toEqual({
      root: parsed.telegram,
      buttons: [],
      cards: [],
    })
    expect(parsed).not.toHaveProperty("channel")
    expect(parsed).not.toHaveProperty("contentAttributes")
  })

  test("preserves conventional HTML source alongside its plain fallback", () => {
    expect(
      createMessageRequest.parse({
        text: "Bold fallback",
        telegram: {
          html: "<b>Bold fallback</b>",
        },
      }),
    ).toEqual({
      text: "Bold fallback",
      telegram: {
        html: "<b>Bold fallback</b>",
      },
      telegramMetadataEnvelope: JSON.stringify({
        root: { html: "<b>Bold fallback</b>" },
        buttons: [],
        cards: [],
      }),
    })
  })

  test("rejects a parsed Telegram envelope above the bounded UTF-8 budget", () => {
    const entities = Array.from({ length: 2000 }, () => ({
      type: "bold" as const,
      offset: 0,
      length: 1,
    }))

    expect(
      createMessageRequest.safeParse({
        text: fallbackText,
        telegram: { entities },
      }).success,
    ).toBe(false)
  })

  test("rejects formatted Telegram source without plain fallback text", () => {
    const file = new File(["image"], "photo.png", { type: "image/png" })

    expect(
      createMessageRequest.safeParse({
        files: [file],
        telegram: {
          richMessage: validRichMessage,
        },
      }).success,
    ).toBe(false)
  })

  test.each([
    ["text", { text: fallbackText }],
    [
      "files",
      {
        files: [new File(["image"], "photo.png", { type: "image/png" })],
      },
    ],
  ])("rejects %s manual messages mixed with flowId and Telegram options", (_label, manualContent) => {
    expect(
      createMessageRequest.safeParse({
        ...manualContent,
        flowId: "123",
        telegram: { protectContent: true },
      }).success,
    ).toBe(false)
  })

  test("keeps plain flowId requests routed through the flow branch", () => {
    expect(createMessageRequest.parse({ flowId: "123" })).toEqual({
      flowId: "123",
    })
  })

  test.each([
    ["unknown option keys", { unknownKey: true }],
    ["blank message effect IDs", { messageEffectId: "   " }],
    [
      "unsafe link preview URLs",
      { linkPreviewOptions: { url: "javascript:alert(1)" } },
    ],
    [
      "malformed custom emoji entity IDs",
      {
        entities: [
          {
            type: "custom_emoji",
            offset: 0,
            length: 1,
            customEmojiId: "0",
          },
        ],
      },
    ],
    [
      "unknown Rich Message blocks",
      { richMessage: { blocks: [{ type: "not_a_real_block", text: "x" }] } },
    ],
    [
      "drafts without a final Rich Message",
      {
        draftSequence: {
          updates: [{ html: "<b>Preparing</b>" }],
        },
      },
    ],
  ])("rejects %s", (_label, telegram) => {
    expect(
      createMessageRequest.safeParse({
        text: fallbackText,
        telegram,
      }).success,
    ).toBe(false)
  })

  test("rejects sparse and proxy-like entity JSON through the shared strict schema", () => {
    const sparseEntities = new Array(1)
    const proxyEntities = new Proxy([{ type: "bold", offset: 0, length: 5 }], {
      getPrototypeOf() {
        throw new Error("hostile prototype trap")
      },
    })

    for (const entities of [sparseEntities, proxyEntities]) {
      const result = createMessageRequest.safeParse({
        text: fallbackText,
        telegram: { entities },
      })

      expect(result.success).toBe(false)
    }
  })
})

describe("resolveManualMessageContentAttributes", () => {
  test("merges canonical Telegram options without losing trusted attributes", () => {
    const trustedContentAttributes = {
      audit: { source: "manual" },
      providerMessageId: "provider-42",
      telegram: { html: "<i>stale</i>" },
    }

    const resolved = resolveManualMessageContentAttributes({
      channel: "telegram",
      telegram: { html: "<b>Canonical</b>" },
      trustedContentAttributes,
    })

    expect(resolved).toEqual({
      audit: { source: "manual" },
      providerMessageId: "provider-42",
      telegram: { html: "<b>Canonical</b>" },
    })
    expect(trustedContentAttributes).toEqual({
      audit: { source: "manual" },
      providerMessageId: "provider-42",
      telegram: { html: "<i>stale</i>" },
    })
  })

  test("removes only Telegram metadata for a non-Telegram target", () => {
    expect(
      resolveManualMessageContentAttributes({
        channel: "whatsapp",
        telegram: { html: "<b>Forged</b>" },
        trustedContentAttributes: {
          audit: { source: "manual" },
          telegram: { html: "<i>stale</i>" },
        },
      }),
    ).toEqual({ audit: { source: "manual" } })
  })
})

describe("resolveManualMessageTarget", () => {
  const olderInbox = {
    id: "101",
    inboxId: "101",
    channel: "whatsapp",
    lastMessageAt: new Date("2026-08-18T09:00:00.000Z"),
  }
  const newestInbox = {
    id: "202",
    inboxId: "202",
    channel: "telegram",
    lastMessageAt: "2026-08-18T10:00:00.000Z",
  }

  test("selects the newest lastMessageAt when inboxId is absent", () => {
    expect(
      resolveManualMessageTarget({
        contactInboxes: [olderInbox, newestInbox],
      }),
    ).toBe(newestInbox)
    expect(
      resolveManualMessageTarget({
        contactInboxes: [newestInbox, olderInbox],
      }),
    ).toBe(newestInbox)
  })

  test("honors an explicit inboxId instead of recency", () => {
    expect(
      resolveManualMessageTarget({
        contactInboxes: [newestInbox, olderInbox],
        inboxId: olderInbox.inboxId,
      }),
    ).toBe(olderInbox)
  })

  test("uses the higher contact inbox id to break equal timestamp ties", () => {
    const lowerIdInbox = {
      ...olderInbox,
      lastMessageAt: "2026-08-18T10:00:00.000Z",
    }

    for (const contactInboxes of [
      [lowerIdInbox, newestInbox],
      [newestInbox, lowerIdInbox],
    ]) {
      expect(resolveManualMessageTarget({ contactInboxes })).toBe(newestInbox)
    }
  })

  test("uses the same deterministic tie break for missing and invalid timestamps", () => {
    const lowerIdInbox = { ...olderInbox, lastMessageAt: null }
    const higherIdInbox = { ...newestInbox, lastMessageAt: "not-a-date" }

    for (const contactInboxes of [
      [lowerIdInbox, higherIdInbox],
      [higherIdInbox, lowerIdInbox],
    ]) {
      expect(resolveManualMessageTarget({ contactInboxes })).toBe(higherIdInbox)
    }
  })
})

describe("MessageInput manual submission seams", () => {
  const olderInbox = {
    id: "101",
    inboxId: "101",
    channel: "whatsapp",
    lastMessageAt: new Date("2026-08-18T09:00:00.000Z"),
  }
  const newestInbox = {
    id: "202",
    inboxId: "202",
    channel: "telegram",
    lastMessageAt: "2026-08-18T10:00:00.000Z",
  }
  const conversation = {
    id: "conv-1",
    workspaceId: "ws-1",
    contactInboxes: [olderInbox, newestInbox],
  }

  test("builds optimistic messages with the same implicit and explicit targets used by persistence", () => {
    const createdAt = new Date("2026-08-18T10:30:00.000Z")
    const parsedInput = createMessageRequest.parse({
      text: "Canonical fallback",
      clientId: "303",
      telegram: { html: "<b>Canonical fallback</b>" },
    })
    if (!("text" in parsedInput)) {
      throw new Error("Expected a text manual message")
    }

    expect(
      buildOptimisticManualMessage({
        conversation,
        createdAt,
        messageId: "optimistic-303",
        parsedInput,
        senderId: "user-1",
      }),
    ).toEqual({
      attributes: null,
      clientId: "303",
      contactInboxId: "202",
      contentAttributes: { telegram: parsedInput.telegram },
      contentType: "text",
      conversationId: "conv-1",
      createdAt,
      deletedAt: null,
      id: "optimistic-303",
      messageType: "outgoing",
      parentId: null,
      sendError: null,
      senderId: "user-1",
      senderType: "user",
      sourceId: null,
      text: "Canonical fallback",
      type: "message",
      updatedAt: createdAt,
      workspaceId: "ws-1",
    })

    const explicitWhatsappInput = createMessageRequest.parse({
      text: "Plain fallback",
      clientId: "404",
      inboxId: "101",
      telegram: { html: "<b>Must be discarded</b>" },
    })
    if (!("text" in explicitWhatsappInput)) {
      throw new Error("Expected a text manual message")
    }
    expect(
      buildOptimisticManualMessage({
        conversation,
        createdAt,
        messageId: "optimistic-404",
        parsedInput: explicitWhatsappInput,
        senderId: "user-1",
      }),
    ).toEqual(
      expect.objectContaining({
        clientId: "404",
        contactInboxId: "101",
        contentAttributes: null,
      }),
    )
  })

  describe("rendered submission lifecycle", () => {
    let container: HTMLDivElement
    let root: Root

    const renderConversation = (conversationId: "conv-a" | "conv-b") => {
      chatState.activeConversationId = conversationId
      act(() => {
        root.render(createElement(MessageInput))
      })
    }

    const lifecycleFor = (conversationId: string) => {
      const match = messageInputHarness.lifecycles
        .filter((entry) => entry.conversationId === conversationId)
        .at(-1)
      if (!match) {
        throw new Error(`Missing MessageInput lifecycle for ${conversationId}`)
      }
      return match.lifecycle
    }

    const typeInRenderedTextarea = (
      textarea: HTMLTextAreaElement,
      value: string,
    ) => {
      const valueSetter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )?.set
      if (!valueSetter) {
        throw new Error("Missing textarea value setter")
      }
      valueSetter.call(textarea, value)
      textarea.dispatchEvent(new Event("input", { bubbles: true }))
    }

    beforeEach(() => {
      Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
      chatState.activeConversationId = "conv-a"
      chatState.conversations = [telegramConversationA, telegramConversationB]
      messageInputHarness.generatedId = 0
      messageInputHarness.lifecycles.length = 0
      messageInputHarness.submissions.length = 0
      messageInputHarness.values = {}
      messageInputHarness.watchers.clear()
      messageInputHarness.appendMessage.mockClear()
      messageInputHarness.disableBot.mockClear()
      messageInputHarness.reset.mockReset()
      messageInputHarness.reset.mockImplementation(
        (values: Record<string, unknown>) => {
          messageInputHarness.values = {
            ...values,
            telegram:
              values.telegram === undefined
                ? undefined
                : structuredClone(values.telegram),
          }
          for (const watcher of messageInputHarness.watchers) {
            watcher(messageInputHarness.values)
          }
        },
      )
      messageInputHarness.resetFormAndAction.mockClear()
      messageInputHarness.setReplyToMessage.mockClear()
      messageInputHarness.setValue.mockReset()
      messageInputHarness.setValue.mockImplementation(
        (name: string, value: unknown) => {
          messageInputHarness.values[name] = value
          for (const watcher of messageInputHarness.watchers) {
            watcher(messageInputHarness.values)
          }
        },
      )
      container = document.createElement("div")
      document.body.append(container)
      root = createRoot(container)
    })

    afterEach(() => {
      act(() => root.unmount())
      container.remove()
    })

    test("uses distinct generated client IDs for real overlapping form submissions", () => {
      renderConversation("conv-a")
      const form = container.querySelector("form")
      const textarea = container.querySelector("textarea")
      if (!(form && textarea)) {
        throw new Error("Expected the rendered MessageInput form")
      }

      act(() => {
        textarea.value = "First"
        textarea.dispatchEvent(new Event("change", { bubbles: true }))
        form.requestSubmit()
      })
      expect(messageInputHarness.submissions).toHaveLength(1)

      act(() => {
        textarea.value = "Second"
        textarea.dispatchEvent(new Event("change", { bubbles: true }))
        form.requestSubmit()
      })

      expect(messageInputHarness.submissions).toHaveLength(2)
      expect(messageInputHarness.submissions[0]?.input.clientId).not.toBe(
        messageInputHarness.submissions[1]?.input.clientId,
      )
    })

    test("clears pending Telegram options from the rendered post-submit draft and restores them after a matching failure", () => {
      renderConversation("conv-a")
      const form = container.querySelector("form")
      const textarea = container.querySelector("textarea")
      if (!(form && textarea)) {
        throw new Error("Expected the rendered MessageInput form")
      }
      messageInputHarness.values.files = [
        new File(["photo"], "photo.png", { type: "image/png" }),
      ]
      messageInputHarness.values.telegram = validTelegramOptions

      act(() => {
        typeInRenderedTextarea(textarea, "Rich Telegram fallback")
        form.requestSubmit()
      })

      const submission = messageInputHarness.submissions[0]?.input
      expect(submission?.telegram).toEqual(validTelegramOptions)
      expect(messageInputHarness.values).toEqual({
        clientId: expect.stringMatching(GENERATED_CLIENT_ID_PATTERN),
        files: [],
        replyToMessageCreatedAt: undefined,
        replyToMessageId: undefined,
        telegram: undefined,
        text: "",
      })

      act(() =>
        lifecycleFor("conv-a").onError?.({
          error: { serverError: "rejected" },
          input: structuredClone(submission),
        }),
      )

      expect(messageInputHarness.values.telegram).toEqual(validTelegramOptions)
      expect(messageInputHarness.values.telegram).not.toBe(submission?.telegram)
      expect(messageInputHarness.values.files).toEqual([])
    })

    test("does not restore failed Telegram options over newer typed content", () => {
      renderConversation("conv-a")
      const lifecycle = lifecycleFor("conv-a")
      const input = {
        text: "Rich Telegram fallback",
        clientId: "303",
        telegram: validTelegramOptions,
      }
      act(() => lifecycle.onExecute({ input }))

      messageInputHarness.setValue("text", "Newer typed draft")
      act(() =>
        lifecycle.onError?.({
          error: { serverError: "rejected" },
          input: structuredClone(input),
        }),
      )

      expect(messageInputHarness.values).toEqual({
        clientId: expect.stringMatching(GENERATED_CLIENT_ID_PATTERN),
        files: [],
        replyToMessageCreatedAt: undefined,
        replyToMessageId: undefined,
        telegram: undefined,
        text: "Newer typed draft",
      })
    })

    test("does not restore failed Telegram options after newer content is cleared", () => {
      renderConversation("conv-a")
      const textarea = container.querySelector("textarea")
      if (!textarea) {
        throw new Error("Expected the rendered MessageInput textarea")
      }
      const lifecycle = lifecycleFor("conv-a")
      const input = {
        text: "Rich Telegram fallback",
        clientId: "303",
        telegram: validTelegramOptions,
      }
      act(() => lifecycle.onExecute({ input }))
      act(() => {
        typeInRenderedTextarea(textarea, "Newer typed draft")
      })
      messageInputHarness.setValue("text", "")

      act(() =>
        lifecycle.onError?.({
          error: { serverError: "rejected" },
          input: structuredClone(input),
        }),
      )

      expect(messageInputHarness.values.telegram).toBeUndefined()
      expect(messageInputHarness.values.text).toBe("")
    })

    test("does not restore failed Telegram options after newer draft options are cleared", () => {
      renderConversation("conv-a")
      const lifecycle = lifecycleFor("conv-a")
      const input = {
        text: "Rich Telegram fallback",
        clientId: "303",
        telegram: validTelegramOptions,
      }
      const newerTelegramOptions = { html: "<i>Newer options</i>" }
      act(() => lifecycle.onExecute({ input }))

      messageInputHarness.setValue("telegram", newerTelegramOptions)
      messageInputHarness.setValue("telegram", undefined)
      act(() =>
        lifecycle.onError?.({
          error: { serverError: "rejected" },
          input: structuredClone(input),
        }),
      )

      expect(messageInputHarness.values.telegram).toBeUndefined()
    })

    test("keeps an ordinary rendered overlap distinct from a pending rich Telegram submission", () => {
      renderConversation("conv-a")
      const form = container.querySelector("form")
      const textarea = container.querySelector("textarea")
      if (!(form && textarea)) {
        throw new Error("Expected the rendered MessageInput form")
      }
      messageInputHarness.values.telegram = validTelegramOptions

      act(() => {
        typeInRenderedTextarea(textarea, "Rich Telegram fallback")
        form.requestSubmit()
      })
      act(() => {
        typeInRenderedTextarea(textarea, "Ordinary follow-up")
        form.requestSubmit()
      })

      expect(messageInputHarness.submissions).toHaveLength(2)
      const [richSubmission, ordinarySubmission] =
        messageInputHarness.submissions
      expect(richSubmission?.input).toEqual(
        expect.objectContaining({
          text: "Rich Telegram fallback",
          telegram: validTelegramOptions,
        }),
      )
      expect(ordinarySubmission?.input).toEqual(
        expect.objectContaining({
          text: "Ordinary follow-up",
          telegram: undefined,
        }),
      )
      expect(ordinarySubmission?.input.clientId).not.toBe(
        richSubmission?.input.clientId,
      )
      expect(ordinarySubmission?.input.text).not.toBe(
        richSubmission?.input.text,
      )

      act(() =>
        lifecycleFor("conv-a").onError?.({
          error: { serverError: "rich failed late" },
          input: structuredClone(richSubmission?.input),
        }),
      )
      expect(messageInputHarness.values.telegram).toBeUndefined()
      expect(messageInputHarness.values.text).toBe("")
    })

    test("releases repeated completions while restoring only the matching newest Telegram retry draft", () => {
      renderConversation("conv-a")
      const lifecycle = lifecycleFor("conv-a")
      const failedInputs = Array.from({ length: 20 }, (_, index) => ({
        text: `Failure ${index}`,
        files: [new File([`payload-${index}`], `failure-${index}.txt`)],
        clientId: `failed-${index}`,
        telegram:
          index === 19
            ? validTelegramOptions
            : { html: `<b>Failure ${index}</b>` },
      }))

      for (const [index, input] of failedInputs.entries()) {
        act(() => lifecycle.onExecute({ input }))
        if (index === failedInputs.length - 1) {
          continue
        }
        if (index % 2 === 0) {
          act(() =>
            lifecycle.onError?.({
              error: { serverError: "rejected" },
              input: structuredClone(input),
            }),
          )
        } else {
          act(() => lifecycle.onSettled?.({ input: structuredClone(input) }))
        }
      }

      expect(messageInputHarness.values).toEqual({
        clientId: expect.stringMatching(GENERATED_CLIENT_ID_PATTERN),
        files: [],
        replyToMessageCreatedAt: undefined,
        replyToMessageId: undefined,
        telegram: undefined,
        text: "",
      })

      act(() =>
        lifecycle.onError?.({
          error: { serverError: "newest" },
          input: structuredClone(failedInputs.at(-1)),
        }),
      )
      expect(messageInputHarness.values.telegram).toEqual(validTelegramOptions)
      expect(messageInputHarness.values.telegram).not.toBe(validTelegramOptions)

      const newestDraft = { ...messageInputHarness.values }
      act(() =>
        lifecycle.onError?.({
          error: { serverError: "stale" },
          input: failedInputs[0],
        }),
      )
      for (const input of failedInputs) {
        act(() => lifecycle.onSuccess({ input }))
      }

      expect(messageInputHarness.disableBot).not.toHaveBeenCalled()
      expect(messageInputHarness.values).toEqual(newestDraft)
    })

    test("clears cloned Telegram retry options after the matching submission succeeds", () => {
      renderConversation("conv-a")
      const lifecycle = lifecycleFor("conv-a")
      const input = {
        text: "Canonical fallback",
        clientId: "303",
        telegram: validTelegramOptions,
      }

      act(() => lifecycle.onExecute({ input }))
      expect(messageInputHarness.values.telegram).not.toBe(input.telegram)
      act(() => lifecycle.onSuccess({ input: structuredClone(input) }))

      expect(messageInputHarness.values).toEqual({
        clientId: expect.stringMatching(GENERATED_CLIENT_ID_PATTERN),
        files: [],
        replyToMessageCreatedAt: undefined,
        replyToMessageId: undefined,
        telegram: undefined,
        text: "",
      })
      expect(messageInputHarness.values.clientId).not.toBe(input.clientId)
      expect(messageInputHarness.disableBot).toHaveBeenCalledWith({
        ids: ["conv-a"],
      })

      const form = container.querySelector("form")
      const textarea = container.querySelector("textarea")
      if (!(form && textarea)) {
        throw new Error("Expected the rendered MessageInput form")
      }
      act(() => {
        textarea.value = "Ordinary follow-up"
        textarea.dispatchEvent(new Event("change", { bubbles: true }))
        form.requestSubmit()
      })
      expect(
        messageInputHarness.submissions.at(-1)?.input.telegram,
      ).toBeUndefined()
    })

    test("clears retained state on conversation switch and ignores late completion from the old conversation", () => {
      renderConversation("conv-a")
      const lifecycleA = lifecycleFor("conv-a")
      const inputA = {
        text: "Message A",
        clientId: "303",
        telegram: validTelegramOptions,
      }
      act(() => lifecycleA.onExecute({ input: inputA }))

      renderConversation("conv-b")
      const switchedValues = { ...messageInputHarness.values }

      expect(switchedValues).toEqual({
        clientId: expect.stringMatching(GENERATED_CLIENT_ID_PATTERN),
        files: [],
        replyToMessageCreatedAt: undefined,
        replyToMessageId: undefined,
        telegram: undefined,
        text: "",
      })

      act(() =>
        lifecycleA.onError?.({ error: { serverError: "late" }, input: inputA }),
      )
      act(() => lifecycleA.onSuccess({ input: inputA }))

      expect(messageInputHarness.values).toEqual(switchedValues)
      expect(messageInputHarness.setReplyToMessage).toHaveBeenCalledTimes(1)
      expect(messageInputHarness.resetFormAndAction).not.toHaveBeenCalled()
    })

    test("disables the original conversation after navigation without mutating the untouched form", () => {
      renderConversation("conv-a")
      const lifecycleA = lifecycleFor("conv-a")
      const inputA = {
        text: "Message A",
        files: [new File(["photo"], "photo.png", { type: "image/png" })],
        clientId: "303",
        telegram: validTelegramOptions,
      }
      act(() => lifecycleA.onExecute({ input: inputA }))

      renderConversation("conv-b")
      const switchedValues = structuredClone(messageInputHarness.values)
      act(() => lifecycleA.onSuccess({ input: structuredClone(inputA) }))

      expect(messageInputHarness.disableBot).toHaveBeenCalledTimes(1)
      expect(messageInputHarness.disableBot).toHaveBeenCalledWith({
        ids: ["conv-a"],
      })
      expect(messageInputHarness.values).toEqual(switchedValues)
      expect(messageInputHarness.resetFormAndAction).not.toHaveBeenCalled()
    })

    test("stale overlapping success cannot mutate the newer pending draft", () => {
      renderConversation("conv-a")
      const lifecycle = lifecycleFor("conv-a")
      const firstInput = {
        text: "First",
        clientId: "303",
        telegram: { html: "<b>First</b>" },
      }
      const secondInput = {
        text: "Second",
        clientId: "404",
        telegram: validTelegramOptions,
      }

      act(() => lifecycle.onExecute({ input: firstInput }))
      act(() => lifecycle.onExecute({ input: secondInput }))
      const newerDraftClientId = messageInputHarness.values.clientId
      act(() => lifecycle.onSuccess({ input: structuredClone(firstInput) }))

      expect(messageInputHarness.values.telegram).toBeUndefined()
      expect(messageInputHarness.values.clientId).toBe(newerDraftClientId)
      expect(messageInputHarness.resetFormAndAction).not.toHaveBeenCalled()

      act(() => lifecycle.onSuccess({ input: structuredClone(secondInput) }))

      expect(messageInputHarness.values.telegram).toBeUndefined()
      expect(messageInputHarness.values.clientId).toBe(newerDraftClientId)
      expect(messageInputHarness.resetFormAndAction).not.toHaveBeenCalled()
    })
  })
})
