import { channelTypes } from "@chatbotx.io/database/partials"
import {
  type TelegramMessageOptions,
  telegramMessageOptionsSchema,
} from "@chatbotx.io/flow-config"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"

const MAX_FILE_SIZE = 5 * 1000 * 1000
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
      ...createMessageMetadataShape,
    }),
    z.object({
      text: z.string().trim().min(1).max(1000),
      ...createMessageMetadataShape,
    }),
    z.object({
      files: z
        .array(
          z.instanceof(File).refine((file) => file.size <= MAX_FILE_SIZE, {
            message: "Max image size is 5MB.",
          }),
        )
        .min(1),
      ...createMessageMetadataShape,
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
export type CreateMessageRequest = z.infer<typeof createMessageRequest>

export const resolveManualMessageContentAttributes = (props: {
  channel?: string | null
  telegram?: TelegramMessageOptions
}): { telegram: TelegramMessageOptions } | null => {
  if (
    props.channel !== channelTypes.enum.telegram ||
    props.telegram === undefined
  ) {
    return null
  }

  return {
    telegram: manualTelegramMessageOptionsSchema.parse(props.telegram),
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
