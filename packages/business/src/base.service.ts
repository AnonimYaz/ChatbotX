import { invalidateCacheByTags } from "@chatbotx.io/redis"

type AuditDispatcher = (input: {
  action: string
  detail: string
}) => Promise<void> | void

const globalForAudit = globalThis as typeof globalThis & {
  __chatbotxAuditRecord?: AuditDispatcher
}

export class BaseService {
  protected invalidateCacheTags(tags: string | string[]) {
    return invalidateCacheByTags(Array.isArray(tags) ? tags : [tags])
  }

  protected audit(action: string, detail: string) {
    return globalForAudit.__chatbotxAuditRecord?.({ action, detail })
  }
}
