const REDACTED_BOT_TOKEN = "bot[REDACTED]"
const TELEGRAM_BOT_URL_TOKEN =
  /((?:https?:\/\/)?api\.telegram\.org\/(?:file\/)?)(bot[^/\s?#]+)/giu
const BARE_TELEGRAM_BOT_TOKEN =
  /(?<!\d)(?:bot)?\d{5,20}:[A-Za-z0-9_-]{8,}(?![A-Za-z0-9_-])/giu
const TELEGRAM_ENDPOINT = /^[a-z][a-z0-9_]*$/iu
const HTTP_METHOD = /^[a-z]+$/iu

const MAX_METADATA_DEPTH = 100
const MAX_METADATA_OBJECT_NODES = 50_000
const MAX_METADATA_PROPERTIES = 100_000
const CIRCULAR_METADATA_MARKER = "[Circular]"
const TRUNCATED_METADATA_MARKER = "[Truncated]"
const UNSUPPORTED_METADATA_MARKER = "[Unsupported]"

const BUILTIN_ERROR_NAMES = new Map<object, string>([
  [Error.prototype, "Error"],
  [EvalError.prototype, "EvalError"],
  [RangeError.prototype, "RangeError"],
  [ReferenceError.prototype, "ReferenceError"],
  [SyntaxError.prototype, "SyntaxError"],
  [TypeError.prototype, "TypeError"],
  [URIError.prototype, "URIError"],
])

const ERROR_DATA_PROPERTIES = new Set(["cause", "message", "name", "stack"])

type MetadataRoot = { value: unknown }

type MetadataDestination =
  | { kind: "array"; key: number; target: unknown[] }
  | { kind: "object"; key: string; target: Record<string, unknown> }
  | { kind: "root"; target: MetadataRoot }

type MetadataTask = {
  depth: number
  destination: MetadataDestination
  value: unknown
}

type MetadataContainerInspection =
  | {
      children: { key: number; value: unknown }[]
      kind: "array"
      output: unknown[]
      propertyCount: number
    }
  | {
      children: { key: string; value: unknown }[]
      kind: "object"
      output: Record<string, unknown>
      propertyCount: number
    }
  | { kind: "truncated" }
  | { kind: "unsupported" }

export type TelegramRequestMetadata = {
  method: string
  endpoint: string
}

export const getOwnDataProperty = (
  value: unknown,
  property: PropertyKey,
): unknown => {
  if (typeof value !== "object" || value === null) {
    return
  }

  try {
    const descriptor = Reflect.getOwnPropertyDescriptor(value, property)
    return descriptor && "value" in descriptor ? descriptor.value : undefined
  } catch {
    return
  }
}

const getNativeRequestProperty = (
  value: unknown,
  property: "method" | "url",
): unknown => {
  try {
    if (typeof Request !== "function" || !(value instanceof Request)) {
      return
    }
    const descriptor = Reflect.getOwnPropertyDescriptor(
      Request.prototype,
      property,
    )
    return descriptor?.get
      ? Reflect.apply(descriptor.get, value, [])
      : undefined
  } catch {
    return
  }
}

export const getSafeRequestProperty = (
  value: unknown,
  property: "endpoint" | "method" | "url",
): unknown =>
  getOwnDataProperty(value, property) ??
  (property === "endpoint"
    ? undefined
    : getNativeRequestProperty(value, property))

export const getSafeResponseProperty = (
  value: unknown,
  property: "status" | "statusText",
): unknown => {
  const ownValue = getOwnDataProperty(value, property)
  if (ownValue !== undefined) {
    return ownValue
  }

  try {
    if (typeof Response !== "function" || !(value instanceof Response)) {
      return
    }
    const descriptor = Reflect.getOwnPropertyDescriptor(
      Response.prototype,
      property,
    )
    return descriptor?.get
      ? Reflect.apply(descriptor.get, value, [])
      : undefined
  } catch {
    return
  }
}

export const redactTelegramBotTokens = (value: string): string =>
  value
    .replace(TELEGRAM_BOT_URL_TOKEN, `$1${REDACTED_BOT_TOKEN}`)
    .replace(BARE_TELEGRAM_BOT_TOKEN, REDACTED_BOT_TOKEN)

const defineMetadataProperty = (
  target: Record<string, unknown>,
  key: string,
  value: unknown,
): void => {
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  })
}

const assignMetadataValue = (
  destination: MetadataDestination,
  value: unknown,
): void => {
  if (destination.kind === "root") {
    destination.target.value = value
    return
  }
  if (destination.kind === "array") {
    destination.target[destination.key] = value
    return
  }
  defineMetadataProperty(destination.target, destination.key, value)
}

const inspectMetadataArray = (
  value: object,
  remainingProperties: number,
): MetadataContainerInspection => {
  const keys = Reflect.ownKeys(value)
  const lengthDescriptor = Reflect.getOwnPropertyDescriptor(value, "length")
  if (
    !(lengthDescriptor && "value" in lengthDescriptor) ||
    typeof lengthDescriptor.value !== "number" ||
    !Number.isSafeInteger(lengthDescriptor.value) ||
    lengthDescriptor.value < 0
  ) {
    return { kind: "unsupported" }
  }

  const length = lengthDescriptor.value
  const propertyCount = Math.max(length, Math.max(0, keys.length - 1))
  if (propertyCount > remainingProperties) {
    return { kind: "truncated" }
  }

  const children: { key: number; value: unknown }[] = []
  for (const key of keys) {
    if (typeof key !== "string" || key === "length") {
      continue
    }
    const index = Number(key)
    if (
      !Number.isSafeInteger(index) ||
      index < 0 ||
      index >= length ||
      String(index) !== key
    ) {
      continue
    }

    const descriptor = Reflect.getOwnPropertyDescriptor(value, key)
    if (descriptor?.enumerable && "value" in descriptor) {
      children.push({ key: index, value: descriptor.value })
    }
  }

  return {
    children,
    kind: "array",
    output: new Array<unknown>(length),
    propertyCount,
  }
}

const inspectMetadataObject = (
  value: object,
  remainingProperties: number,
): MetadataContainerInspection => {
  const keys = Reflect.ownKeys(value)
  if (keys.length > remainingProperties) {
    return { kind: "truncated" }
  }

  const children: { key: string; value: unknown }[] = []
  for (const key of keys) {
    if (typeof key !== "string") {
      continue
    }
    const descriptor = Reflect.getOwnPropertyDescriptor(value, key)
    if (descriptor?.enumerable && "value" in descriptor) {
      children.push({
        key: redactTelegramBotTokens(key),
        value: descriptor.value,
      })
    }
  }

  return {
    children,
    kind: "object",
    output: {},
    propertyCount: keys.length,
  }
}

const inspectMetadataError = (
  value: object,
  errorName: string,
  remainingProperties: number,
): MetadataContainerInspection => {
  const keys = Reflect.ownKeys(value)
  const hasOwnName = keys.includes("name")
  const propertyCount = keys.length + (hasOwnName ? 0 : 1)
  if (propertyCount > remainingProperties) {
    return { kind: "truncated" }
  }

  const output: Record<string, unknown> = {}
  defineMetadataProperty(output, "name", errorName)
  const children: { key: string; value: unknown }[] = []
  for (const key of keys) {
    if (typeof key !== "string") {
      continue
    }
    const descriptor = Reflect.getOwnPropertyDescriptor(value, key)
    if (
      descriptor &&
      "value" in descriptor &&
      (descriptor.enumerable || ERROR_DATA_PROPERTIES.has(key))
    ) {
      children.push({
        key: redactTelegramBotTokens(key),
        value: descriptor.value,
      })
    }
  }

  return {
    children,
    kind: "object",
    output,
    propertyCount,
  }
}

const inspectMetadataContainer = (
  value: object,
  remainingProperties: number,
): MetadataContainerInspection => {
  const prototype = Reflect.getPrototypeOf(value)

  if (Array.isArray(value)) {
    return prototype === Array.prototype
      ? inspectMetadataArray(value, remainingProperties)
      : { kind: "unsupported" }
  }

  const errorName = prototype && BUILTIN_ERROR_NAMES.get(prototype)
  if (errorName) {
    return inspectMetadataError(value, errorName, remainingProperties)
  }

  if (prototype !== Object.prototype && prototype !== null) {
    return { kind: "unsupported" }
  }
  return inspectMetadataObject(value, remainingProperties)
}

const sanitizeMetadataIteratively = (value: unknown): unknown => {
  const root: MetadataRoot = { value: UNSUPPORTED_METADATA_MARKER }
  const seen = new WeakSet<object>()
  const tasks: MetadataTask[] = [
    {
      depth: 0,
      destination: { kind: "root", target: root },
      value,
    },
  ]
  let objectNodeCount = 0
  let propertyCount = 0

  while (tasks.length > 0) {
    const task = tasks.pop()
    if (!task) {
      break
    }

    if (task.depth > MAX_METADATA_DEPTH) {
      assignMetadataValue(task.destination, TRUNCATED_METADATA_MARKER)
      continue
    }

    if (typeof task.value === "string") {
      assignMetadataValue(task.destination, redactTelegramBotTokens(task.value))
      continue
    }
    if (
      task.value === null ||
      task.value === undefined ||
      typeof task.value === "boolean" ||
      typeof task.value === "number"
    ) {
      assignMetadataValue(task.destination, task.value)
      continue
    }
    if (typeof task.value !== "object") {
      assignMetadataValue(task.destination, UNSUPPORTED_METADATA_MARKER)
      continue
    }

    if (seen.has(task.value)) {
      assignMetadataValue(task.destination, CIRCULAR_METADATA_MARKER)
      continue
    }
    if (objectNodeCount >= MAX_METADATA_OBJECT_NODES) {
      assignMetadataValue(task.destination, TRUNCATED_METADATA_MARKER)
      continue
    }

    let inspection: MetadataContainerInspection
    try {
      inspection = inspectMetadataContainer(
        task.value,
        MAX_METADATA_PROPERTIES - propertyCount,
      )
    } catch {
      assignMetadataValue(task.destination, UNSUPPORTED_METADATA_MARKER)
      continue
    }

    if (inspection.kind === "truncated") {
      assignMetadataValue(task.destination, TRUNCATED_METADATA_MARKER)
      continue
    }
    if (inspection.kind === "unsupported") {
      assignMetadataValue(task.destination, UNSUPPORTED_METADATA_MARKER)
      continue
    }

    seen.add(task.value)
    objectNodeCount += 1
    propertyCount += inspection.propertyCount
    assignMetadataValue(task.destination, inspection.output)

    for (let index = inspection.children.length - 1; index >= 0; index -= 1) {
      const child = inspection.children[index]
      if (!child) {
        continue
      }
      const destination: MetadataDestination =
        inspection.kind === "array"
          ? {
              kind: "array",
              key: child.key as number,
              target: inspection.output,
            }
          : {
              kind: "object",
              key: child.key as string,
              target: inspection.output,
            }
      tasks.push({
        depth: task.depth + 1,
        destination,
        value: child.value,
      })
    }
  }

  return root.value
}

export const sanitizeTelegramStructuredMetadata = (value: unknown): unknown => {
  try {
    return sanitizeMetadataIteratively(value)
  } catch {
    return UNSUPPORTED_METADATA_MARKER
  }
}

export const sanitizeTelegramEndpoint = (endpoint: unknown): string => {
  if (typeof endpoint !== "string") {
    return "unknown"
  }

  const redacted = redactTelegramBotTokens(endpoint)
  return TELEGRAM_ENDPOINT.test(redacted) ? redacted : "unknown"
}

const sanitizeHttpMethod = (method: unknown): string =>
  typeof method === "string" && HTTP_METHOD.test(method)
    ? method.toUpperCase()
    : "UNKNOWN"

export const getTelegramRequestMetadata = (
  request: unknown,
): TelegramRequestMetadata => {
  const method = sanitizeHttpMethod(getSafeRequestProperty(request, "method"))
  const requestUrl = getSafeRequestProperty(request, "url")

  if (typeof requestUrl !== "string") {
    return { method, endpoint: "unknown" }
  }

  try {
    const url = new URL(requestUrl)
    if (url.protocol !== "https:" || url.hostname !== "api.telegram.org") {
      return { method, endpoint: "unknown" }
    }

    const segments = url.pathname.split("/").filter(Boolean)
    const botSegment = segments.findIndex((segment) =>
      segment.toLowerCase().startsWith("bot"),
    )
    const endpoint = sanitizeTelegramEndpoint(segments[botSegment + 1])
    return { method, endpoint }
  } catch {
    return { method, endpoint: "unknown" }
  }
}

export const sanitizeTelegramRequestMetadata = (
  request: unknown,
): TelegramRequestMetadata => {
  if (typeof getSafeRequestProperty(request, "url") === "string") {
    return getTelegramRequestMetadata(request)
  }

  return {
    method: sanitizeHttpMethod(getSafeRequestProperty(request, "method")),
    endpoint: sanitizeTelegramEndpoint(
      getSafeRequestProperty(request, "endpoint"),
    ),
  }
}
