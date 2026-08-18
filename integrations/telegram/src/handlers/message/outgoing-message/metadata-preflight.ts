import { isProxy } from "node:util/types"
import type { TelegramButtonAppearance } from "./send-button"
import { inspectTelegramButtonAppearance } from "./send-button"
import {
  inspectTelegramOptions,
  type TelegramOutgoingOptions,
} from "./telegram-options"

type Carrier = object

const MAX_OUTBOUND_METADATA_CARRIERS = 2048

export type TelegramOutboundMetadataPlan = {
  appearances: WeakMap<Carrier, TelegramButtonAppearance>
  options: WeakMap<Carrier, TelegramOutgoingOptions>
}

type MutablePlan = TelegramOutboundMetadataPlan & {
  carriers: number
  valid: boolean
}

const createPlan = (): MutablePlan => ({
  appearances: new WeakMap(),
  carriers: 0,
  options: new WeakMap(),
  valid: true,
})

const readOwnDataProperty = (
  value: unknown,
  key: string,
): { present: boolean; value?: unknown } | undefined => {
  if (typeof value !== "object" || value === null || isProxy(value)) {
    return
  }
  const descriptor = Object.getOwnPropertyDescriptor(value, key)
  if (!descriptor) {
    return { present: false }
  }
  if (!(descriptor.enumerable && "value" in descriptor)) {
    return
  }
  return { present: true, value: descriptor.value }
}

const visitCarrier = (plan: MutablePlan): boolean => {
  plan.carriers += 1
  if (plan.carriers > MAX_OUTBOUND_METADATA_CARRIERS) {
    plan.valid = false
  }
  return plan.valid
}

const preflightOptions = (
  plan: MutablePlan,
  carrier: unknown,
  text?: string,
): void => {
  if (!(plan.valid && visitCarrier(plan))) {
    return
  }
  if (carrier === undefined || carrier === null) {
    return
  }
  const result = inspectTelegramOptions(carrier, text)
  if (result.state === "invalid") {
    plan.valid = false
  } else if (result.state === "valid") {
    plan.options.set(carrier as Carrier, result.value)
  }
}

const preflightButton = (plan: MutablePlan, button: unknown): void => {
  if (!(plan.valid && visitCarrier(plan))) {
    return
  }
  const result = inspectTelegramButtonAppearance(button)
  if (result.state === "invalid") {
    plan.valid = false
  } else if (result.state === "valid") {
    plan.appearances.set(button as Carrier, result.value)
  }
}

const visitArray = (
  value: unknown,
  visit: (entry: unknown) => void,
): boolean => {
  if (!Array.isArray(value) || isProxy(value)) {
    return false
  }
  if (value.length > MAX_OUTBOUND_METADATA_CARRIERS) {
    return false
  }
  for (let index = 0; index < value.length; index += 1) {
    const entry = readOwnDataProperty(value, String(index))
    if (!entry?.present) {
      return false
    }
    visit(entry.value)
  }
  return true
}

const ownString = (carrier: unknown, key: string): string | undefined => {
  const property = readOwnDataProperty(carrier, key)
  return property?.present && typeof property.value === "string"
    ? property.value
    : undefined
}

const preflightButtonsProperty = (
  plan: MutablePlan,
  carrier: unknown,
): void => {
  const property = readOwnDataProperty(carrier, "buttons")
  if (!property) {
    plan.valid = false
    return
  }
  if (!property.present || property.value === undefined) {
    return
  }
  if (!visitArray(property.value, (button) => preflightButton(plan, button))) {
    plan.valid = false
  }
}

export const preflightManualTelegramMetadata = (input: {
  contentAttributes: unknown
  quickReplies?: readonly unknown[]
  text: string
}): TelegramOutboundMetadataPlan | null => {
  const plan = createPlan()
  try {
    preflightOptions(plan, input.contentAttributes, input.text)
    if (
      input.quickReplies !== undefined &&
      !visitArray(input.quickReplies, (button) => preflightButton(plan, button))
    ) {
      plan.valid = false
    }
  } catch {
    plan.valid = false
  }
  return plan.valid ? plan : null
}

export const preflightFlowTelegramMetadata = (input: {
  quickReplies?: readonly unknown[]
  step: unknown
}): TelegramOutboundMetadataPlan | null => {
  const plan = createPlan()
  try {
    const step = input.step
    if (typeof step !== "object" || step === null || isProxy(step)) {
      return null
    }
    const text = ownString(step, "text") ?? ownString(step, "message")
    preflightOptions(plan, step, text)
    preflightButtonsProperty(plan, step)
    if (
      input.quickReplies !== undefined &&
      !visitArray(input.quickReplies, (button) => preflightButton(plan, button))
    ) {
      plan.valid = false
    }

    const cards = readOwnDataProperty(step, "cards")
    if (!cards) {
      plan.valid = false
    } else if (
      cards.present &&
      cards.value !== undefined &&
      !visitArray(cards.value, (card) => {
        if (typeof card !== "object" || card === null || isProxy(card)) {
          plan.valid = false
          return
        }
        const cardText = [ownString(card, "title"), ownString(card, "subtitle")]
          .filter((value): value is string => Boolean(value))
          .join("\n")
        preflightOptions(plan, card, cardText)
        preflightButtonsProperty(plan, card)
      })
    ) {
      plan.valid = false
    }
  } catch {
    plan.valid = false
  }
  return plan.valid ? plan : null
}
