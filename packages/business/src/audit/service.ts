import { DefaultJobAction, defaultQueue } from "@chatbotx.io/worker-config"
import { logger } from "../logger"
import { getAuditActor } from "./context"

export type AuditRecordInput = {
  action: string
  detail: string
  userId?: string
  workspaceId?: string
  ipAddress?: string
  userAgent?: string
  source?: string
}

class AuditService {
  async record(input: AuditRecordInput) {
    const actor = getAuditActor()
    const userId = input.userId ?? actor?.userId
    const workspaceId = input.workspaceId ?? actor?.workspaceId

    if (!(userId && workspaceId)) {
      return
    }

    try {
      await defaultQueue.add(DefaultJobAction.sendAuditLog, {
        type: DefaultJobAction.sendAuditLog,
        data: {
          userId,
          workspaceId,
          action: input.action,
          detail: input.detail,
          ipAddress: input.ipAddress ?? actor?.ipAddress,
          userAgent: input.userAgent ?? actor?.userAgent,
          source: input.source,
        },
      })
    } catch (err) {
      logger.warn({ err }, "audit log enqueue failed")
    }
  }
}

export const auditService = new AuditService()

const globalForAudit = globalThis as typeof globalThis & {
  __chatbotxAuditRecord?: typeof auditService.record
}

globalForAudit.__chatbotxAuditRecord = (input) => auditService.record(input)
