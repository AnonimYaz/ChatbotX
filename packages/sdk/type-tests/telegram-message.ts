import { telegramIncomingRichMessageSchema } from "@chatbotx.io/flow-config"
import type {
  IncomingMessage,
  MessageButtonTemplate,
  MessageCardTemplate,
  OutgoingMessage,
  TelegramIncomingMessageMetadata,
  TelegramMessageContentAttributes,
} from "../src/lib/shared/message"

const _legacyOutgoingAttributes: TelegramMessageContentAttributes = {
  telegram: {
    html: "<b>Hello</b>",
    disableNotification: true,
  },
}

const _legacyHtml: string | undefined = _legacyOutgoingAttributes.telegram?.html

const _outgoingMessage: OutgoingMessage = {
  id: "message-1",
  workspaceId: "workspace-1",
  conversationId: "conversation-1",
  contentType: "text",
  text: "Hello",
  messageType: "outgoing",
  contentAttributes: {
    telegram: {
      html: "<b>Hello</b>",
      caption: {
        text: "Photo caption",
        entities: [{ type: "bold", offset: 0, length: 5 }],
      },
      linkPreviewOptions: { isDisabled: true },
      disableNotification: true,
    },
  },
}

const _incomingMessage: IncomingMessage = {
  sourceId: "message-2",
  contentType: "text",
  messageType: "incoming",
  text: "Hello",
  contentAttributes: {
    telegram: {
      chatType: "private",
    },
    providerTraceId: "trace-1",
  },
}

const _officialNestedRichMessage = telegramIncomingRichMessageSchema.parse({
  blocks: [
    {
      type: "details",
      summary: {
        type: "bold",
        text: ["SDK ", { type: "code", text: "metadata" }],
      },
      blocks: [
        {
          type: "blockquote",
          blocks: [
            {
              type: "paragraph",
              text: [
                "Nested ",
                {
                  type: "url",
                  text: { type: "italic", text: "RichText" },
                  url: "https://example.com/rich-text",
                },
              ],
            },
          ],
          credit: { type: "italic", text: "Telegram" },
        },
      ],
    },
  ],
})

const _incomingRichMessageMetadata: TelegramIncomingMessageMetadata = {
  chatType: "private",
  richMessage: _officialNestedRichMessage,
}

const _outgoingRejectsIncomingTelegramMetadata: OutgoingMessage = {
  id: "message-incoming-metadata",
  workspaceId: "workspace-1",
  conversationId: "conversation-1",
  contentType: "text",
  text: "Hello",
  messageType: "outgoing",
  contentAttributes: {
    telegram: {
      // @ts-expect-error Incoming chat metadata is not valid outbound configuration.
      chatType: "private",
    },
    providerTraceId: "trace-2",
  },
}

const _incomingRejectsOutgoingTelegramOptions: IncomingMessage = {
  sourceId: "message-outgoing-options",
  contentType: "text",
  messageType: "incoming",
  text: "Hello",
  contentAttributes: {
    telegram: {
      chatType: "private",
      // @ts-expect-error Outbound HTML is not incoming Telegram metadata.
      html: "<b>Hello</b>",
    },
  },
}

const _button: MessageButtonTemplate = {
  id: "button-1",
  label: "Continue",
  buttonType: "postback",
  postback: "continue",
  telegram: {
    iconCustomEmojiId: "5368324170671202286",
    style: "success",
  },
}

const _card: MessageCardTemplate = {
  id: "card-1",
  title: "Welcome",
  telegram: {
    disableNotification: true,
  },
}

const _invalidButtonStyle: MessageButtonTemplate = {
  id: "button-2",
  label: "Continue",
  buttonType: "postback",
  postback: "continue",
  telegram: {
    // @ts-expect-error Telegram button styles are constrained.
    style: "warning",
  },
}

const _invalidKeyboardMode: OutgoingMessage = {
  id: "message-3",
  workspaceId: "workspace-1",
  conversationId: "conversation-1",
  contentType: "text",
  text: "Hello",
  messageType: "outgoing",
  contentAttributes: {
    telegram: {
      // @ts-expect-error Telegram keyboard modes are constrained.
      keyboardMode: "invalid",
    },
  },
}

const _invalidCaptionEntitiesWithoutText: OutgoingMessage = {
  id: "message-4",
  workspaceId: "workspace-1",
  conversationId: "conversation-1",
  contentType: "text",
  text: "Hello",
  messageType: "outgoing",
  contentAttributes: {
    telegram: {
      // @ts-expect-error Telegram caption entities require their exact text.
      caption: {
        entities: [{ type: "bold" as const, offset: 0, length: 1 }],
      },
    },
  },
}
