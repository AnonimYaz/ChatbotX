import {
  type BaseStepSchema,
  type FlowNode,
  flowVersionSchema,
  isQuickReplyCarrierStep,
  telegramButtonAppearanceSchema,
  telegramMessageOptionsSchema,
} from "@chatbotx.io/flow-config"
import { z } from "zod"
import {
  and,
  type DatabaseClient,
  db,
  eq,
  getTableColumns,
  sql,
} from "../../client"
import { flowVersionModel } from "../../schema"
import type { FlowVersionModel } from "../../types"

export const MAX_FLOW_NODES_JSON_BYTES = 4 * 1024 * 1024
export const MAX_TELEGRAM_METADATA_ENVELOPE_BYTES = 64 * 1024

const flowNodesSchema = z.array(flowVersionSchema)

type TelegramMetadataCarrier<T> = {
  id: string
  telegram?: T
}

type TelegramCardMetadataCarrier = TelegramMetadataCarrier<
  z.infer<typeof telegramMessageOptionsSchema>
> & {
  buttons: TelegramMetadataCarrier<
    z.infer<typeof telegramButtonAppearanceSchema>
  >[]
}

type TelegramMetadataEnvelope = {
  root: TelegramMetadataCarrier<z.infer<typeof telegramMessageOptionsSchema>>
  buttons: TelegramMetadataCarrier<
    z.infer<typeof telegramButtonAppearanceSchema>
  >[]
  cards: TelegramCardMetadataCarrier[]
}

export type ParsedFlowNodesText = {
  nodes: FlowNode[]
}

export type FlowVersionForExecution = Omit<FlowVersionModel, "nodes"> & {
  nodes: FlowNode[]
}

type ReadonlyEnvelopeLookup = Readonly<{
  get: (step: object) => string | undefined
}>

const telegramMetadataByFlowVersion = new WeakMap<
  FlowVersionForExecution,
  ReadonlyEnvelopeLookup
>()

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const omitTelegramMetadata = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(omitTelegramMetadata)
  }
  if (!isRecord(value)) {
    return value
  }

  const output: Record<string, unknown> = {}
  for (const [key, child] of Object.entries(value)) {
    if (key !== "telegram") {
      output[key] = omitTelegramMetadata(child)
    }
  }
  return output
}

const parseMetadata = <T>(
  carrier: unknown,
  schema: z.ZodType<T>,
): { valid: true; value: TelegramMetadataCarrier<T> } | { valid: false } => {
  if (!isRecord(carrier) || typeof carrier.id !== "string") {
    return { valid: false }
  }
  if (!Object.hasOwn(carrier, "telegram")) {
    return { valid: true, value: { id: carrier.id } }
  }
  const result = schema.safeParse(carrier.telegram)
  return result.success
    ? { valid: true, value: { id: carrier.id, telegram: result.data } }
    : { valid: false }
}

const parseButtonMetadata = (
  value: unknown,
):
  | {
      valid: true
      value: TelegramMetadataCarrier<
        z.infer<typeof telegramButtonAppearanceSchema>
      >
    }
  | { valid: false } => parseMetadata(value, telegramButtonAppearanceSchema)

const parseButtonsMetadata = (
  value: unknown,
):
  | {
      valid: true
      value: TelegramMetadataCarrier<
        z.infer<typeof telegramButtonAppearanceSchema>
      >[]
    }
  | { valid: false } => {
  if (value === undefined) {
    return { valid: true, value: [] }
  }
  if (!Array.isArray(value)) {
    return { valid: false }
  }

  const output: TelegramMetadataCarrier<
    z.infer<typeof telegramButtonAppearanceSchema>
  >[] = []
  for (const button of value) {
    const parsed = parseButtonMetadata(button)
    if (!parsed.valid) {
      return { valid: false }
    }
    output.push(parsed.value)
  }
  return { valid: true, value: output }
}

const parseCardsMetadata = (
  value: unknown,
): { valid: true; value: TelegramCardMetadataCarrier[] } | { valid: false } => {
  if (value === undefined) {
    return { valid: true, value: [] }
  }
  if (!Array.isArray(value)) {
    return { valid: false }
  }

  const output: TelegramCardMetadataCarrier[] = []
  for (const card of value) {
    if (!isRecord(card)) {
      return { valid: false }
    }
    const root = parseMetadata(card, telegramMessageOptionsSchema)
    const buttons = parseButtonsMetadata(card.buttons)
    if (!(root.valid && buttons.valid)) {
      return { valid: false }
    }
    output.push({ ...root.value, buttons: buttons.value })
  }
  return { valid: true, value: output }
}

const buildTelegramMetadataEnvelope = (props: {
  quickReplies: unknown
  step: Record<string, unknown>
}): string | undefined => {
  const root = parseMetadata(props.step, telegramMessageOptionsSchema)
  const stepButtons = parseButtonsMetadata(props.step.buttons)
  const quickReplies = parseButtonsMetadata(props.quickReplies)
  const cards = parseCardsMetadata(props.step.cards)
  if (!(root.valid && stepButtons.valid && quickReplies.valid && cards.valid)) {
    return
  }

  const envelope: TelegramMetadataEnvelope = {
    root: root.value,
    buttons: [...stepButtons.value, ...quickReplies.value],
    cards: cards.value,
  }
  const serialized = JSON.stringify(envelope)
  if (
    Buffer.byteLength(serialized, "utf8") > MAX_TELEGRAM_METADATA_ENVELOPE_BYTES
  ) {
    return
  }
  return serialized
}

const buildTelegramMetadataEnvelopes = (
  nodes: FlowNode[],
): ReadonlyEnvelopeLookup => {
  const values = new WeakMap<object, string>()

  for (const node of nodes) {
    const details: unknown = node.data.details
    if (!(isRecord(details) && Array.isArray(details.steps))) {
      continue
    }

    let quickReplyCarrier: Record<string, unknown> | undefined
    for (let index = details.steps.length - 1; index >= 0; index -= 1) {
      const candidate = details.steps[index]
      if (
        isRecord(candidate) &&
        isQuickReplyCarrierStep("telegram", candidate as BaseStepSchema)
      ) {
        quickReplyCarrier = candidate
        break
      }
    }

    for (const step of details.steps) {
      if (!isRecord(step)) {
        continue
      }
      const envelope = buildTelegramMetadataEnvelope({
        quickReplies:
          step === quickReplyCarrier ? details.quickReplies : undefined,
        step,
      })
      if (envelope !== undefined) {
        values.set(step, envelope)
      }
    }
  }

  return Object.freeze({ get: (step: object) => values.get(step) })
}

const parseFlowNodesTextForExecution = (
  nodesText: string,
): ParsedFlowNodesText & { telegramMetadataByStep: ReadonlyEnvelopeLookup } => {
  if (Buffer.byteLength(nodesText, "utf8") > MAX_FLOW_NODES_JSON_BYTES) {
    throw new Error("FlowVersion nodes JSON exceeds the byte limit")
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(nodesText)
  } catch {
    throw new Error("FlowVersion nodes must be valid JSON")
  }

  const validation = flowNodesSchema.safeParse(omitTelegramMetadata(parsed))
  if (!(validation.success && Array.isArray(parsed))) {
    throw new Error(
      `FlowVersion nodes must match the runtime flow schema: ${validation.success ? "not an array" : validation.error.message}`,
    )
  }

  const nodes = parsed as FlowNode[]
  return {
    nodes,
    telegramMetadataByStep: buildTelegramMetadataEnvelopes(nodes),
  }
}

export const parseFlowNodesText = (nodesText: string): ParsedFlowNodesText => ({
  nodes: parseFlowNodesTextForExecution(nodesText).nodes,
})

const flowVersionColumns = getTableColumns(flowVersionModel)
const { nodes: flowVersionNodesColumn, ...flowVersionColumnsWithoutNodes } =
  flowVersionColumns

const findFlowVersionRowForExecution = async (props: {
  client: DatabaseClient
  flowVersionId: string
  workspaceId: string
}) => {
  const [row] = await props.client
    .select({
      ...flowVersionColumnsWithoutNodes,
      nodesText: sql<string>`${flowVersionNodesColumn}::text`,
    })
    .from(flowVersionModel)
    .where(
      and(
        eq(flowVersionModel.id, props.flowVersionId),
        eq(flowVersionModel.workspaceId, props.workspaceId),
      ),
    )
    .limit(1)
  return row
}

export const loadFlowVersionForExecution = async (props: {
  client?: DatabaseClient
  flowId: string
  flowVersionId?: string
  workspaceId: string
}): Promise<{
  flowVersion: FlowVersionForExecution | null
  useLatestFlowVersion: boolean
}> => {
  const client = props.client ?? db
  let flowVersionId = props.flowVersionId

  if (!flowVersionId && props.flowId) {
    const flow = await client.query.flowModel.findFirst({
      columns: { currentVersionId: true },
      where: {
        id: props.flowId,
        workspaceId: props.workspaceId,
        active: true,
      },
    })
    flowVersionId = flow?.currentVersionId ?? undefined
  }

  if (!flowVersionId) {
    return {
      flowVersion: null,
      useLatestFlowVersion: !props.flowVersionId,
    }
  }

  const row = await findFlowVersionRowForExecution({
    client,
    flowVersionId,
    workspaceId: props.workspaceId,
  })
  if (!row) {
    return {
      flowVersion: null,
      useLatestFlowVersion: !props.flowVersionId,
    }
  }

  const parsed = parseFlowNodesTextForExecution(row.nodesText)
  const { nodesText: _nodesText, ...rowWithoutNodesText } = row
  const flowVersion: FlowVersionForExecution = {
    ...rowWithoutNodesText,
    nodes: parsed.nodes,
  }
  telegramMetadataByFlowVersion.set(flowVersion, parsed.telegramMetadataByStep)

  return {
    flowVersion,
    useLatestFlowVersion: !props.flowVersionId,
  }
}

export const getFlowStepTelegramMetadataEnvelope = (
  flowVersion: object,
  step: object,
): string | undefined =>
  telegramMetadataByFlowVersion
    .get(flowVersion as FlowVersionForExecution)
    ?.get(step)
