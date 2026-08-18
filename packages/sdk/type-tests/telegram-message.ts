import type {
  IncomingMessage,
  MessageButtonTemplate,
  MessageCardTemplate,
  OutgoingMessage,
} from "../src/lib/shared/message"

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
      keyboardMode: "reply",
    },
  },
}

const _button: MessageButtonTemplate = {
  id: "button-1",
  label: "Continue",
  buttonType: "postback",
  postback: "continue",
  telegram: {
    iconCustomEmojiId: "emoji-1",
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
