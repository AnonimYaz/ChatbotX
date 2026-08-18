// @vitest-environment node

import { describe, expect, test } from "vitest"
import {
  buildOptimisticManualMessage,
  createManualMessageFormReset,
  createMessageRequest,
  resolveManualMessageContentAttributes,
  resolveManualMessageTarget,
} from "../src/features/messages/schema/mutation"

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
    })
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

  test("preserves submitted Telegram state through execute and rejection, then clears it and rotates clientId after success", () => {
    const parsedInput = createMessageRequest.parse({
      text: "Canonical fallback",
      files: [new File(["photo"], "photo.png", { type: "image/png" })],
      clientId: "303",
      replyToMessageId: "reply-202",
      replyToMessageCreatedAt: "2026-08-18T10:15:00.000Z",
      telegram: validTelegramOptions,
    })

    const executeReset = createManualMessageFormReset(
      parsedInput.clientId ?? "",
      parsedInput.telegram,
    )

    expect(executeReset).toEqual({
      clientId: "303",
      files: [],
      replyToMessageCreatedAt: undefined,
      replyToMessageId: undefined,
      telegram: validTelegramOptions,
      text: "",
    })
    expect(executeReset.telegram).toEqual(parsedInput.telegram)

    const successReset = createManualMessageFormReset("404")
    expect(successReset).toEqual({
      clientId: "404",
      files: [],
      replyToMessageCreatedAt: undefined,
      replyToMessageId: undefined,
      telegram: undefined,
      text: "",
    })
  })
})
