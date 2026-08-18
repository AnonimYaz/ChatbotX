import { channelTypes } from "@chatbotx.io/database/partials"
import {
  type TelegramMessageOptions,
  telegramMessageOptionsSchema,
} from "@chatbotx.io/flow-config"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"

const MAX_FILE_SIZE = 5 * 1000 * 1000
const MAX_TELEGRAM_METADATA_ENVELOPE_BYTES = 64 * 1024
const MANUAL_MESSAGE_DECIMAL_ID_PATTERN = /^\d+$/
const MANUAL_MESSAGE_LEADING_ZERO_PATTERN = /^0+/
const manualTelegramMessageOptionsSchema = telegramMessageOptionsSchema.strict()

const createMessageMetadataShape = {
  inboxId: zodBigintAsString().optional().meta({
    description:
      "ID of the channel to send the message on. null to send message on the last interacted channel (if any).",
  }),
  clientId: zodBigintAsString().optional(),
  replyToMessageId: z.string().optional(),
  replyToMessageCreatedAt: z.coerce.date().optional(),
  telegram: manualTelegramMessageOptionsSchema.optional(),
}

const manualMessageMetadataShape = {
  ...createMessageMetadataShape,
  flowId: z.never().optional(),
}

export const createMessageRequest = z
  .union([
    z.object({
      text: z.string().trim().min(1).max(1000),
      files: z
        .array(
          z.instanceof(File).refine((file) => file.size <= MAX_FILE_SIZE, {
            message: "Max image size is 5MB.",
          }),
        )
        .min(1),
      ...manualMessageMetadataShape,
    }),
    z.object({
      text: z.string().trim().min(1).max(1000),
      ...manualMessageMetadataShape,
    }),
    z.object({
      files: z
        .array(
          z.instanceof(File).refine((file) => file.size <= MAX_FILE_SIZE, {
            message: "Max image size is 5MB.",
          }),
        )
        .min(1),
      ...manualMessageMetadataShape,
    }),
    // z.object({
    //   fileUrl: z.url(),
    // }),
    z.object({
      flowId: zodBigintAsString(),
      nodeId: zodBigintAsString().optional(),
      ...createMessageMetadataShape,
    }),
  ])
  .superRefine((request, ctx) => {
    if (request.telegram === undefined) {
      return
    }

    if ("flowId" in request) {
      ctx.addIssue({
        code: "custom",
        message: "Telegram options are not supported for flow messages",
        path: ["telegram"],
      })
      return
    }

    const caption = request.telegram.caption
    const hasFormattedSource =
      request.telegram.html !== undefined ||
      request.telegram.entities !== undefined ||
      request.telegram.richMessage !== undefined ||
      request.telegram.draftSequence !== undefined ||
      caption?.html !== undefined ||
      caption?.text !== undefined ||
      caption?.entities !== undefined

    if (hasFormattedSource && !("text" in request)) {
      ctx.addIssue({
        code: "custom",
        message: "Telegram formatted messages require plain fallback text",
        path: ["text"],
      })
    }
  })
  .transform((request, ctx) => {
    if (request.telegram === undefined) {
      return request
    }

    const telegramMetadataEnvelope = JSON.stringify({
      root: request.telegram,
      buttons: [],
      cards: [],
    })
    if (
      new TextEncoder().encode(telegramMetadataEnvelope).byteLength >
      MAX_TELEGRAM_METADATA_ENVELOPE_BYTES
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Telegram metadata exceeds the allowed size",
        path: ["telegram"],
      })
      return z.NEVER
    }

    return { ...request, telegramMetadataEnvelope }
  })
export type CreateMessageRequest = z.infer<typeof createMessageRequest>

export type ManualMessageContentAttributes = Record<string, unknown> & {
  telegram?: TelegramMessageOptions
}

type ManualMessageTarget = {
  channel?: string | null
  id: string
  inboxId: string
  lastMessageAt?: Date | string | null
}

const manualMessageTargetTimestamp = (
  lastMessageAt: ManualMessageTarget["lastMessageAt"],
) => {
  if (lastMessageAt === null || lastMessageAt === undefined) {
    return Number.NEGATIVE_INFINITY
  }

  const timestamp = new Date(lastMessageAt).getTime()
  return Number.isFinite(timestamp) ? timestamp : Number.NEGATIVE_INFINITY
}

const isHigherManualMessageTargetId = (
  candidateId: string,
  currentId: string,
) => {
  if (
    MANUAL_MESSAGE_DECIMAL_ID_PATTERN.test(candidateId) &&
    MANUAL_MESSAGE_DECIMAL_ID_PATTERN.test(currentId)
  ) {
    const normalizedCandidateId =
      candidateId.replace(MANUAL_MESSAGE_LEADING_ZERO_PATTERN, "") || "0"
    const normalizedCurrentId =
      currentId.replace(MANUAL_MESSAGE_LEADING_ZERO_PATTERN, "") || "0"

    if (normalizedCandidateId.length !== normalizedCurrentId.length) {
      return normalizedCandidateId.length > normalizedCurrentId.length
    }

    return normalizedCandidateId > normalizedCurrentId
  }

  return candidateId > currentId
}

export const resolveManualMessageTarget = <
  Target extends ManualMessageTarget,
>(props: {
  contactInboxes: readonly Target[]
  inboxId?: string
}): Target | undefined => {
  if (props.inboxId !== undefined) {
    return props.contactInboxes.find(
      (contactInbox) => contactInbox.inboxId === props.inboxId,
    )
  }

  let newestContactInbox: Target | undefined
  let newestTimestamp = Number.NEGATIVE_INFINITY

  for (const contactInbox of props.contactInboxes) {
    const timestamp = manualMessageTargetTimestamp(contactInbox.lastMessageAt)
    if (
      newestContactInbox === undefined ||
      timestamp > newestTimestamp ||
      (timestamp === newestTimestamp &&
        isHigherManualMessageTargetId(contactInbox.id, newestContactInbox.id))
    ) {
      newestContactInbox = contactInbox
      newestTimestamp = timestamp
    }
  }

  return newestContactInbox
}

export const resolveManualMessageContentAttributes = (props: {
  channel?: string | null
  telegram?: TelegramMessageOptions
  trustedContentAttributes?: ManualMessageContentAttributes | null
}): ManualMessageContentAttributes | null => {
  const contentAttributes: ManualMessageContentAttributes = Object.fromEntries(
    Object.entries(props.trustedContentAttributes ?? {}).filter(
      ([key]) => key !== "telegram",
    ),
  )

  if (
    props.channel === channelTypes.enum.telegram &&
    props.telegram !== undefined
  ) {
    contentAttributes.telegram = manualTelegramMessageOptionsSchema.parse(
      props.telegram,
    )
  }

  return Object.keys(contentAttributes).length > 0 ? contentAttributes : null
}

export const createManualMessageFormReset = (
  clientId: string,
  telegram?: TelegramMessageOptions,
) => ({
  clientId,
  files: [] as File[],
  replyToMessageCreatedAt: undefined,
  replyToMessageId: undefined,
  telegram,
  text: "",
})

export const buildOptimisticManualMessage = (props: {
  conversation?: {
    contactInboxes: readonly ManualMessageTarget[]
    id: string
    workspaceId: string
  } | null
  createdAt: Date
  messageId: string
  parsedInput: Extract<CreateMessageRequest, { text: string }>
  senderId: string | null
}) => {
  const contactInbox = resolveManualMessageTarget({
    contactInboxes: props.conversation?.contactInboxes ?? [],
    inboxId: props.parsedInput.inboxId,
  })
  const parentId = props.parsedInput.replyToMessageId ?? null

  return {
    attributes: null,
    clientId: props.parsedInput.clientId,
    contactInboxId: contactInbox?.id ?? "",
    contentAttributes: resolveManualMessageContentAttributes({
      channel: contactInbox?.channel,
      telegram: props.parsedInput.telegram,
    }),
    contentType: "text" as const,
    conversationId: props.conversation?.id ?? "",
    createdAt: props.createdAt,
    deletedAt: null,
    id: props.messageId,
    messageType: "outgoing" as const,
    parentId,
    sendError: null,
    senderId: props.senderId,
    senderType: "user" as const,
    sourceId: null,
    text: props.parsedInput.text,
    type: parentId ? ("comment" as const) : ("message" as const),
    updatedAt: props.createdAt,
    workspaceId: props.conversation?.workspaceId ?? "",
  }
}

export const createWebchatMessageRequest = z
  .union([
    z.object({
      text: z.string().trim().min(1).max(1000),
      postback: z.string().trim().optional(),
    }),
    z.object({
      flowId: zodBigintAsString(),
    }),
    z.object({
      initRef: z.string(),
    }),
    z.object({
      init: z.literal(true),
    }),
    z.object({
      files: z
        .array(
          z.instanceof(File).refine((file) => file.size <= MAX_FILE_SIZE, {
            message: "Max image size is 5MB.",
          }),
        )
        .min(1),
    }),
  ])
  .and(
    z.object({
      clientId: z.string().optional(),
      workspaceId: zodBigintAsString(),
      webchatId: zodBigintAsString(),
      guestConversationId: zodBigintAsString(),
      ref: z.string().optional(),
      parentUrl: z.url().max(2048).optional(),
      locale: z.string().max(35).optional(),
      timezone: z.string().max(64).optional(),
      accessToken: z.string().optional(),
      parentOrigin: z.string().optional(),
    }),
  )
export type CreateWebchatMessageRequest = z.infer<
  typeof createWebchatMessageRequest
>

export const deleteMessageRequest = z.object({
  id: z.string().min(1),
  createdAt: z.coerce.date(),
})
export type DeleteMessageRequest = z.infer<typeof deleteMessageRequest>

export const editMessageRequest = z.object({
  messageId: zodBigintAsString(),
  createdAt: z.coerce.date(),
  newText: z.string().trim().min(1).max(2000),
  newAttachmentPath: z.string().optional(),
  newAttachmentPublicUrl: z.string().optional(),
  newAttachmentMimeType: z.string().optional(),
  newAttachmentName: z.string().optional(),
  newAttachmentSize: z.number().int().optional(),
  removeAttachment: z.boolean().optional(),
})
export type EditMessageRequest = z.infer<typeof editMessageRequest>

export const sendFileMessageRequest = z.object({
  contactId: zodBigintAsString(),
  channel: channelTypes,
  file: z.file().refine((file) => file.size <= MAX_FILE_SIZE, {
    message: "Max image size is 5MB.",
  }),
})

export const sendFlowMessageRequest = z.object({
  contactId: zodBigintAsString(),
  channel: channelTypes,
  flowId: zodBigintAsString(),
})

export const changeMessageAttributesRequest = z.object({
  messageId: zodBigintAsString(),
  createdAt: z.coerce.date(),
  liked: z.boolean().optional(),
  hidden: z.boolean().optional(),
})
export type ChangeMessageAttributesRequest = z.infer<
  typeof changeMessageAttributesRequest
>

export const developerAccessTokenCreateMessageRequest =
  createMessageRequest.and(
    z.object({
      channel: channelTypes,
    }),
  )
