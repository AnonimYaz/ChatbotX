// @vitest-environment node

import { beforeEach, describe, expect, test, vi } from "vitest"
import { createMessageRequest } from "../src/features/messages/schema/mutation"

const {
  mockChatQueueAdd,
  mockContactInboxUpdateTracking,
  mockCreateMessageRepository,
  mockDbUpdate,
  mockIntegrationQueueAdd,
  mockRepositoryCreate,
  mockRepositoryCreateWithAttachments,
  mockUploadMultipleFiles,
  updateBuilder,
} = vi.hoisted(() => {
  const updateBuilder = {
    set: vi.fn(),
    where: vi.fn(),
  }
  updateBuilder.set.mockReturnValue(updateBuilder)
  updateBuilder.where.mockResolvedValue(undefined)

  const mockRepositoryCreate = vi.fn()
  const mockRepositoryCreateWithAttachments = vi.fn()

  return {
    mockChatQueueAdd: vi.fn().mockResolvedValue(undefined),
    mockContactInboxUpdateTracking: vi.fn().mockResolvedValue(null),
    mockCreateMessageRepository: vi.fn().mockResolvedValue({
      create: mockRepositoryCreate,
      createWithAttachments: mockRepositoryCreateWithAttachments,
    }),
    mockDbUpdate: vi.fn().mockReturnValue(updateBuilder),
    mockIntegrationQueueAdd: vi.fn().mockResolvedValue(undefined),
    mockRepositoryCreate,
    mockRepositoryCreateWithAttachments,
    mockUploadMultipleFiles: vi.fn(),
    updateBuilder,
  }
})

vi.mock("@/lib/safe-action", () => ({
  workspaceActionClient: {
    bindArgsSchemas: vi.fn(() => ({
      inputSchema: vi.fn(() => ({
        action: vi.fn(),
      })),
    })),
  },
}))

vi.mock("@chatbotx.io/business", () => ({
  contactInboxService: { updateTracking: mockContactInboxUpdateTracking },
  resolveTenantSettings: vi
    .fn()
    .mockResolvedValue({ storageUrl: "https://storage.example.com" }),
}))

vi.mock("@chatbotx.io/business/errors", () => ({
  ChatbotXException: class ChatbotXException extends Error {},
}))

vi.mock("@chatbotx.io/business/utils", () => ({
  getPublicFileUrl: vi.fn((path: string, base: string) => `${base}/${path}`),
}))

vi.mock("@chatbotx.io/database/client", () => ({
  db: {
    query: {
      contactInboxModel: { findFirst: vi.fn() },
    },
    update: mockDbUpdate,
  },
  eq: vi.fn((col: unknown, val: unknown) => ({ __eq: [col, val] })),
  findOrFail: vi.fn(),
  sql: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
    strings,
    values,
  })),
}))

vi.mock("@chatbotx.io/database/repositories", () => ({
  createMessageRepository: mockCreateMessageRepository,
}))

vi.mock("@chatbotx.io/database/schema", () => ({
  contactInboxModel: {
    id: "contactInboxId",
    firstInteractionAt: "firstInteractionAt",
  },
  conversationModel: { id: "conversationId" },
}))

vi.mock("@chatbotx.io/filesystem", () => ({
  uploadMultipleFiles: mockUploadMultipleFiles,
}))

vi.mock("@chatbotx.io/partysocket-config", () => ({
  RealtimeEventType: { messageCreated: "messageCreated" },
}))

vi.mock("@chatbotx.io/worker-config", () => ({
  ChatJobAction: {
    broadcastEvent: "broadcastEvent",
    sendChannelMessage: "sendChannelMessage",
  },
  chatQueue: { add: mockChatQueueAdd },
  IntegrationJobAction: { sendFlow: "sendFlow" },
  integrationQueue: { add: mockIntegrationQueueAdd },
}))

const { createMessage } = await import(
  "../src/features/messages/actions/create-message.action"
)

const conversation = {
  id: "conv-1",
  workspaceId: "ws-1",
  contactId: "contact-1",
}

const contactInbox = {
  id: "ci-1",
  inboxId: "inbox-1",
  contactId: "contact-1",
  channel: "telegram",
}

describe("createMessage", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    updateBuilder.set.mockReturnValue(updateBuilder)
    updateBuilder.where.mockResolvedValue(undefined)
    mockDbUpdate.mockReturnValue(updateBuilder)
    mockRepositoryCreate.mockImplementation((input) =>
      Promise.resolve({
        id: "msg-1",
        ...input,
        sourceId: null,
        updatedAt: input.createdAt,
      }),
    )
    mockCreateMessageRepository.mockResolvedValue({
      create: mockRepositoryCreate,
      createWithAttachments: mockRepositoryCreateWithAttachments,
    })
    mockRepositoryCreateWithAttachments.mockImplementation(
      (input, attachments) =>
        Promise.resolve({
          id: "msg-1",
          ...input,
          sourceId: null,
          updatedAt: input.createdAt,
          attachments: attachments.map(
            (attachment: Record<string, unknown>, index: number) => ({
              id: `attachment-${index + 1}`,
              ...attachment,
            }),
          ),
        }),
    )
    mockUploadMultipleFiles.mockResolvedValue([])
    mockChatQueueAdd.mockResolvedValue(undefined)
  })

  test("uses one shared timestamp for the message and conversation read/activity fields", async () => {
    await createMessage({
      conversation: conversation as never,
      contactInbox: contactInbox as never,
      parsedInput: { text: "hello", clientId: "client-1" },
      user: { id: "user-1" } as never,
    })

    const messageInput = mockRepositoryCreate.mock.calls[0]?.[0] as {
      createdAt: Date
    }
    const conversationSet = updateBuilder.set.mock.calls[0]?.[0] as {
      agentLastReadAt: Date
      lastActivityAt: Date
      adminRepliedAt: Date
    }

    expect(conversationSet.agentLastReadAt).toBe(messageInput.createdAt)
    expect(conversationSet.lastActivityAt).toBe(messageInput.createdAt)
    expect(conversationSet.adminRepliedAt).toBe(messageInput.createdAt)
  })

  test("updates contact inbox lastMessageAt from the created message timestamp", async () => {
    await createMessage({
      conversation: conversation as never,
      contactInbox: contactInbox as never,
      parsedInput: { text: "hello" },
    })

    const messageInput = mockRepositoryCreate.mock.calls[0]?.[0] as {
      createdAt: Date
    }
    expect(mockContactInboxUpdateTracking).toHaveBeenCalledWith({
      contactInboxId: "ci-1",
      contactId: "contact-1",
      workspaceId: "ws-1",
      data: {
        firstInteractionAt: messageInput.createdAt,
        lastMessageAt: messageInput.createdAt,
      },
    })
  })

  test("persists canonical Telegram options with fallback text, attachments, captions, and reply metadata", async () => {
    const file = new File(["image"], "photo.png", { type: "image/png" })
    const replyCreatedAt = new Date("2026-08-18T10:00:00.000Z")
    const parsedInput = createMessageRequest.parse({
      text: "Fallback caption",
      files: [file],
      clientId: "1001",
      replyToMessageId: "reply-1",
      replyToMessageCreatedAt: replyCreatedAt,
      telegram: {
        html: "<b>Fallback caption</b>",
        caption: {
          html: "<i>Formatted caption</i>",
          hasSpoiler: true,
          showCaptionAboveMedia: true,
        },
        linkPreviewOptions: {
          url: "https://example.com/article",
          preferSmallMedia: true,
        },
      },
    })
    mockUploadMultipleFiles.mockResolvedValue([
      {
        name: "photo.png",
        mimeType: "image/png",
        originPath: "uploads/photo.png",
        size: file.size,
      },
    ])

    const result = await createMessage({
      conversation: conversation as never,
      contactInbox: contactInbox as never,
      parsedInput,
      user: { id: "user-1" } as never,
    })

    const canonicalAttributes = {
      telegram: parsedInput.telegram,
    }
    expect(mockRepositoryCreateWithAttachments).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Fallback caption",
        contentAttributes: canonicalAttributes,
        parentId: "reply-1",
        type: "comment",
      }),
      [
        expect.objectContaining({
          name: "photo.png",
          originPath: "uploads/photo.png",
          workspaceId: "ws-1",
          conversationId: "conv-1",
        }),
      ],
    )
    expect(result).toEqual(
      expect.objectContaining({
        text: "Fallback caption",
        contentAttributes: canonicalAttributes,
        parentId: "reply-1",
        attachments: [
          expect.objectContaining({
            name: "photo.png",
            url: "https://storage.example.com/uploads/photo.png",
          }),
        ],
      }),
    )

    const sendChannelCall = mockChatQueueAdd.mock.calls.find(
      ([action]) => action === "sendChannelMessage",
    )
    expect(sendChannelCall?.[1]).toEqual(
      expect.objectContaining({
        data: expect.objectContaining({
          message: expect.objectContaining({
            clientId: "1001",
            contentAttributes: canonicalAttributes,
            parentId: "reply-1",
            parentCreatedAt: replyCreatedAt,
          }),
        }),
      }),
    )
  })

  test("discards forged Telegram options for a non-Telegram destination without changing the legacy result", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-08-18T12:00:00.000Z"))

    try {
      const whatsappContactInbox = {
        ...contactInbox,
        channel: "whatsapp",
      }
      const legacyResult = await createMessage({
        conversation: conversation as never,
        contactInbox: whatsappContactInbox as never,
        parsedInput: {
          text: "Legacy plain message",
          clientId: "client-legacy",
          replyToMessageId: "reply-legacy",
          replyToMessageCreatedAt: new Date("2026-08-18T11:00:00.000Z"),
        },
        user: { id: "user-1" } as never,
      })

      const forgedResult = await createMessage({
        conversation: conversation as never,
        contactInbox: whatsappContactInbox as never,
        parsedInput: {
          text: "Legacy plain message",
          clientId: "client-legacy",
          replyToMessageId: "reply-legacy",
          replyToMessageCreatedAt: new Date("2026-08-18T11:00:00.000Z"),
          telegram: { html: "<b>Forged formatting</b>" },
          channel: "telegram",
          contentAttributes: { attackerControlled: true },
        } as never,
        user: { id: "user-1" } as never,
      })

      expect(forgedResult).toEqual(legacyResult)
      expect(mockRepositoryCreate.mock.calls[1]?.[0]).toEqual(
        mockRepositoryCreate.mock.calls[0]?.[0],
      )
      expect(mockRepositoryCreate.mock.calls[1]?.[0]).toEqual(
        expect.objectContaining({
          contentAttributes: null,
          parentId: "reply-legacy",
          text: "Legacy plain message",
        }),
      )
    } finally {
      vi.useRealTimers()
    }
  })
})
