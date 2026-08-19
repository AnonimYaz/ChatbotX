import { findOrFail } from "@chatbotx.io/database/client"
import {
  type FlowVersionForExecution,
  loadFlowVersionForExecution,
} from "@chatbotx.io/database/repositories"
import {
  contactInboxModel,
  conversationModel,
} from "@chatbotx.io/database/schema"
import type {
  ContactInboxModel,
  ConversationModel,
} from "@chatbotx.io/database/types"
import { SdkException } from "@chatbotx.io/sdk"

export async function detectConversationAndContactInbox(props: {
  conversationId: string | ConversationModel
  contactInboxId: string | ContactInboxModel
}): Promise<{
  conversation: ConversationModel
  contactInbox: ContactInboxModel
}> {
  const conversation =
    typeof props.conversationId === "string"
      ? await findOrFail({
          table: conversationModel,
          where: {
            id: props.conversationId,
          },
          message: "Conversation not found",
        })
      : props.conversationId

  const contactInbox =
    typeof props.contactInboxId === "string"
      ? await findOrFail({
          table: contactInboxModel,
          where: {
            id: props.contactInboxId,
            contactId: conversation.contactId,
          },
          message: "Contact inbox not found",
        })
      : props.contactInboxId

  return {
    conversation,
    contactInbox,
  }
}

export async function detectFlowVersion(props: {
  flowId: string
  flowVersionId?: string
  workspaceId: string
}): Promise<{
  flowVersion: FlowVersionForExecution
  useLatestFlowVersion: boolean
}> {
  const { flowVersion, useLatestFlowVersion } =
    await loadFlowVersionForExecution(props)

  if (!flowVersion) {
    throw new SdkException("FlowVersion not found")
  }

  return {
    flowVersion,
    useLatestFlowVersion,
  }
}
