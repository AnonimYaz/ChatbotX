import type { AuditLogModel } from "@chatbotx.io/database/types"
import { getSortingStateParser } from "@chatbotx.io/ui/lib/parsers"
import {
  createSearchParamsCache,
  parseAsInteger,
  parseAsString,
} from "nuqs/server"

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/

const toDateKey = (date: Date): string => date.toISOString().slice(0, 10)

export function getDefaultAuditLogsRange(now = new Date()) {
  const to = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  )
  const from = new Date(to)
  from.setUTCDate(from.getUTCDate() - 89)

  return {
    from: toDateKey(from),
    to: toDateKey(to),
  }
}

const defaultRange = getDefaultAuditLogsRange()

export const listAuditLogsSearchParamsCache = createSearchParamsCache({
  page: parseAsInteger.withDefault(1),
  perPage: parseAsInteger.withDefault(10),
  from: parseAsString.withDefault(defaultRange.from),
  to: parseAsString.withDefault(defaultRange.to),
  keyword: parseAsString.withDefault(""),
  sort: getSortingStateParser<AuditLogModel>().withDefault([
    { id: "createdAt", desc: true },
  ]),
  userId: parseAsString.withDefault(""),
})

export type ListAuditLogsRequest = Awaited<
  ReturnType<typeof listAuditLogsSearchParamsCache.parse>
> & {
  workspaceId: string
}

export function parseAuditLogsDateRange(input: { from: string; to: string }): {
  from: string
  to: string
  start: Date
  end: Date
} {
  const fallback = getDefaultAuditLogsRange()
  const from = DATE_KEY_RE.test(input.from) ? input.from : fallback.from
  const to = DATE_KEY_RE.test(input.to) ? input.to : fallback.to

  if (from > to) {
    return parseAuditLogsDateRange(fallback)
  }

  return {
    from,
    to,
    start: new Date(`${from}T00:00:00.000Z`),
    end: new Date(`${to}T23:59:59.999Z`),
  }
}
