export type TelegramRichMessageTarget = "draft" | "final"

type MediaValues = {
  readonly caption?: string
  readonly spoiler?: boolean
  readonly url: string
}

type MediaItem = {
  readonly spoiler?: boolean
  readonly type: "image" | "video"
  readonly url: string
}

type ListItem =
  | string
  | {
      readonly children?: readonly ListItem[]
      readonly text: string
    }

type ChecklistItem = {
  readonly checked: boolean
  readonly children?: readonly ChecklistItem[]
  readonly text: string
}

export type TelegramRichMessageTemplateValues = {
  readonly heading: {
    readonly level: 1 | 2 | 3 | 4 | 5 | 6
    readonly text: string
  }
  readonly paragraph: { readonly text: string }
  readonly "unordered-list": { readonly items: readonly ListItem[] }
  readonly "ordered-list": {
    readonly items: readonly ListItem[]
    readonly reversed?: boolean
    readonly start?: number
    readonly type?: "1" | "A" | "I" | "a" | "i"
  }
  readonly checklist: {
    readonly items: readonly ChecklistItem[]
  }
  readonly divider: Record<string, never>
  readonly footer: { readonly text: string }
  readonly blockquote: { readonly credit?: string; readonly text: string }
  readonly pullquote: { readonly credit?: string; readonly text: string }
  readonly details: {
    readonly body: string
    readonly open?: boolean
    readonly summary: string
  }
  readonly table: {
    readonly alignments?: readonly ("center" | "left" | "right")[]
    readonly bordered?: boolean
    readonly caption?: string
    readonly headers: readonly string[]
    readonly rows: readonly (readonly string[])[]
    readonly striped?: boolean
  }
  readonly marked: { readonly text: string }
  readonly subscript: { readonly text: string }
  readonly superscript: { readonly text: string }
  readonly anchor: { readonly name: string }
  readonly reference: {
    readonly linkText: string
    readonly name: string
    readonly text: string
  }
  readonly "inline-math": { readonly expression: string }
  readonly "block-math": { readonly expression: string }
  readonly map: {
    readonly caption?: string
    readonly credit?: string
    readonly latitude: number
    readonly longitude: number
    readonly zoom: number
  }
  readonly image: MediaValues & { readonly credit?: string }
  readonly video: MediaValues
  readonly audio: Omit<MediaValues, "spoiler">
  readonly "voice-note": Omit<MediaValues, "spoiler">
  readonly animation: MediaValues
  readonly spoiler: { readonly text: string }
  readonly collage: {
    readonly caption?: string
    readonly items: readonly MediaItem[]
  }
  readonly slideshow: {
    readonly caption?: string
    readonly items: readonly MediaItem[]
  }
  readonly rtl: { readonly text: string }
  readonly thinking: { readonly text: string }
}

export type TelegramRichMessageTemplateId =
  keyof TelegramRichMessageTemplateValues

export type TelegramRichMessageTemplateInsertionValues = {
  readonly [Id in TelegramRichMessageTemplateId]: Id extends "anchor"
    ? { readonly name?: string }
    : Id extends "reference"
      ? Omit<TelegramRichMessageTemplateValues[Id], "name"> & {
          readonly name?: string
        }
      : TelegramRichMessageTemplateValues[Id]
}

export type TelegramRichMessageFeature =
  | "alignment"
  | "anchor"
  | "animation"
  | "audio"
  | "block-math"
  | "blockquote"
  | "borders"
  | "checklist"
  | "collage"
  | "details"
  | "divider"
  | "footer"
  | "heading"
  | "image"
  | "inline-math"
  | "map"
  | "marked"
  | "ordered-list"
  | "paragraph"
  | "pullquote"
  | "reference"
  | "rtl"
  | "slideshow"
  | "spoiler"
  | "striping"
  | "subscript"
  | "superscript"
  | "table"
  | "thinking"
  | "unordered-list"
  | "video"
  | "voice-note"

type TemplateAvailability = "draft-only" | "final-and-draft"

type TelegramRichMessageTemplate<Id extends TelegramRichMessageTemplateId> =
  Readonly<{
    availability: TemplateAvailability
    features: readonly TelegramRichMessageFeature[]
    id: Id
    supports: Readonly<{ draft: true; final: boolean }>
  }>

const createTemplate = <Id extends TelegramRichMessageTemplateId>(
  id: Id,
  features: readonly TelegramRichMessageFeature[],
  availability: TemplateAvailability = "final-and-draft",
): TelegramRichMessageTemplate<Id> =>
  Object.freeze({
    availability,
    features: Object.freeze([...features]),
    id,
    supports: Object.freeze({
      draft: true as const,
      final: availability === "final-and-draft",
    }),
  })

export const TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG = Object.freeze([
  createTemplate("heading", ["heading"]),
  createTemplate("paragraph", ["paragraph"]),
  createTemplate("unordered-list", ["unordered-list"]),
  createTemplate("ordered-list", ["ordered-list"]),
  createTemplate("checklist", ["checklist"]),
  createTemplate("divider", ["divider"]),
  createTemplate("footer", ["footer"]),
  createTemplate("blockquote", ["blockquote"]),
  createTemplate("pullquote", ["pullquote"]),
  createTemplate("details", ["details"]),
  createTemplate("table", ["table", "alignment", "borders", "striping"]),
  createTemplate("marked", ["marked"]),
  createTemplate("subscript", ["subscript"]),
  createTemplate("superscript", ["superscript"]),
  createTemplate("anchor", ["anchor"]),
  createTemplate("reference", ["reference"]),
  createTemplate("inline-math", ["inline-math"]),
  createTemplate("block-math", ["block-math"]),
  createTemplate("map", ["map"]),
  createTemplate("image", ["image"]),
  createTemplate("video", ["video"]),
  createTemplate("audio", ["audio"]),
  createTemplate("voice-note", ["voice-note"]),
  createTemplate("animation", ["animation"]),
  createTemplate("spoiler", ["spoiler"]),
  createTemplate("collage", ["collage"]),
  createTemplate("slideshow", ["slideshow"]),
  createTemplate("rtl", ["rtl"]),
  createTemplate("thinking", ["thinking"], "draft-only"),
] as const)

type TelegramRichMessageTemplateCatalogEntry =
  (typeof TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG)[number]
type TelegramRichMessageTemplateById = {
  readonly [Id in TelegramRichMessageTemplateId]: Extract<
    TelegramRichMessageTemplateCatalogEntry,
    { readonly id: Id }
  >
}

export const TELEGRAM_RICH_MESSAGE_TEMPLATE_BY_ID = (() => {
  const byId = Object.create(null) as Record<
    string,
    TelegramRichMessageTemplateCatalogEntry
  >
  for (const template of TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG) {
    if (Object.hasOwn(byId, template.id)) {
      throw new TypeError(
        `Duplicate Telegram rich message template: ${template.id}`,
      )
    }
    byId[template.id] = template
  }
  return Object.freeze(byId) as TelegramRichMessageTemplateById
})()

export const TELEGRAM_RICH_MESSAGE_LIMITS = Object.freeze({
  maxDepth: 32,
  maxHtmlTokens: 4096,
  maxIds: 100,
  maxItems: 100,
  maxObjects: 1024,
  maxOwnKeys: 128,
  maxSourceCodeUnits: 32_768,
  maxTextCodeUnits: 32_768,
  maxUrlCodeUnits: 2048,
  maxWorkItems: 4096,
})

type DataProperties = ReadonlyMap<string, unknown>
type ValidationState = {
  collectionEntries: number
  objectCount: number
  seenObjects: WeakSet<object>
}
type SnapshotState = {
  collectionEntries: number
  keyCount: number
  objectCount: number
  seenObjects: WeakSet<object>
  textCodeUnits: number
}
type RenderState = ValidationState & {
  listItemCount: number
  textCodeUnits: number
}

type RenderOptions = Readonly<{ target?: TelegramRichMessageTarget }>
type InsertOptions = Readonly<{
  from?: number
  target?: TelegramRichMessageTarget
  to?: number
}>

export type RenderedTelegramRichMessageTemplate = Readonly<{
  html: string
  isRtl: boolean
  target: TelegramRichMessageTarget
}>

export type InsertedTelegramRichMessageTemplate = Readonly<{
  cursor: number
  html: string
  isRtl: boolean
  snippet: string
  target: TelegramRichMessageTarget
}>

const ARRAY_INDEX = /^(?:0|[1-9][0-9]*)$/u
const MAX_ARRAY_INDEX = 4_294_967_294
const PERCENT_ENCODED_CONTROL_CHARACTER = /%(?:0[0-9a-f]|1[0-9a-f]|7f)/iu
const ANCHOR_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/u
const DANGEROUS_PROPERTY_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
])

const createSnapshotState = (): SnapshotState => ({
  collectionEntries: 0,
  keyCount: 0,
  objectCount: 0,
  seenObjects: new WeakSet<object>(),
  textCodeUnits: 0,
})

const snapshotCanonicalData = (
  value: unknown,
  label: string,
  state: SnapshotState = createSnapshotState(),
): unknown => {
  if (typeof value === "string") {
    state.textCodeUnits += value.length
    if (state.textCodeUnits > TELEGRAM_RICH_MESSAGE_LIMITS.maxTextCodeUnits) {
      throw new RangeError(`${label} exceeds the cumulative text length limit`)
    }
    return value
  }
  if (typeof value !== "object" || value === null) {
    return value
  }
  if (state.seenObjects.has(value)) {
    throw new TypeError(
      `${label} contains a circular or repeated object identity`,
    )
  }
  state.seenObjects.add(value)
  state.objectCount += 1
  if (state.objectCount > TELEGRAM_RICH_MESSAGE_LIMITS.maxObjects) {
    throw new RangeError(`${label} exceeds the allowed object work limit`)
  }

  let descriptors: PropertyDescriptorMap
  let isArray: boolean
  let prototype: object | null
  try {
    isArray = Array.isArray(value)
    prototype = Object.getPrototypeOf(value)
    descriptors = Object.getOwnPropertyDescriptors(value)
  } catch {
    throw new TypeError(
      `${label} must be a canonical plain data object; proxy traps must be transparent`,
    )
  }
  if (
    (isArray && prototype !== Array.prototype) ||
    (!isArray && prototype !== Object.prototype)
  ) {
    throw new TypeError(`${label} must be a canonical plain data object`)
  }

  const keys = Reflect.ownKeys(descriptors)
  if (keys.length > TELEGRAM_RICH_MESSAGE_LIMITS.maxOwnKeys) {
    throw new RangeError(`${label} exceeds the allowed own-key limit`)
  }
  state.keyCount += keys.length
  if (state.keyCount > TELEGRAM_RICH_MESSAGE_LIMITS.maxWorkItems) {
    throw new RangeError(`${label} exceeds the cumulative key work limit`)
  }

  for (const key of keys) {
    if (typeof key === "symbol") {
      throw new TypeError(`${label} must not contain symbol properties`)
    }
    if (DANGEROUS_PROPERTY_KEYS.has(key)) {
      throw new TypeError(`${label} contains a dangerous property ${key}`)
    }
    const descriptor = descriptors[key]
    if (!(descriptor && "value" in descriptor)) {
      throw new TypeError(`${label} properties must be data properties`)
    }
  }

  let arrayLength = 0
  if (isArray) {
    const lengthDescriptor = descriptors.length
    const length = lengthDescriptor?.value
    if (
      !(lengthDescriptor && "value" in lengthDescriptor) ||
      typeof length !== "number" ||
      !Number.isInteger(length) ||
      length < 0 ||
      length > MAX_ARRAY_INDEX + 1 ||
      lengthDescriptor.enumerable ||
      lengthDescriptor.configurable
    ) {
      throw new TypeError(`${label} must have a canonical array length`)
    }
    arrayLength = length
  }

  for (const key of keys as string[]) {
    const descriptor = descriptors[key]
    if (!(descriptor && "value" in descriptor)) {
      throw new TypeError(`${label} properties must be data properties`)
    }
    if (isArray && key === "length") {
      continue
    }
    if (!descriptor.enumerable) {
      throw new TypeError(
        `${label} properties must be enumerable data properties`,
      )
    }
    if (
      isArray &&
      (!ARRAY_INDEX.test(key) ||
        Number(key) > MAX_ARRAY_INDEX ||
        Number(key) >= arrayLength)
    ) {
      throw new TypeError(`${label} must only contain dense array entries`)
    }
  }

  if (isArray) {
    if (arrayLength > TELEGRAM_RICH_MESSAGE_LIMITS.maxItems) {
      throw new RangeError(`${label} exceeds the allowed item limit`)
    }
    state.collectionEntries += arrayLength
    if (state.collectionEntries > TELEGRAM_RICH_MESSAGE_LIMITS.maxWorkItems) {
      throw new RangeError(`${label} exceeds the cumulative item work limit`)
    }
    if (keys.length !== arrayLength + 1) {
      throw new TypeError(`${label} must contain every dense array entry`)
    }
    const snapshot: unknown[] = []
    for (let index = 0; index < arrayLength; index += 1) {
      const descriptor = descriptors[String(index)]
      if (!(descriptor && "value" in descriptor)) {
        throw new TypeError(`${label} must contain every dense array entry`)
      }
      snapshot.push(
        snapshotCanonicalData(descriptor.value, `${label}[${index}]`, state),
      )
    }
    return Object.freeze(snapshot)
  }

  const snapshot: Record<string, unknown> = {}
  for (const key of keys as string[]) {
    const descriptor = descriptors[key]
    if (!(descriptor && "value" in descriptor)) {
      throw new TypeError(`${label} properties must be data properties`)
    }
    Object.defineProperty(snapshot, key, {
      configurable: true,
      enumerable: true,
      value: snapshotCanonicalData(descriptor.value, `${label}.${key}`, state),
      writable: true,
    })
  }
  return Object.freeze(snapshot)
}
const TEXT_TAG_BY_TEMPLATE = Object.freeze({
  marked: "mark",
  subscript: "sub",
  superscript: "sup",
} as const)

const containsHtmlControlCharacter = (value: string): boolean => {
  for (let index = 0; index < value.length; index += 1) {
    const codeUnit = value.charCodeAt(index)
    if (codeUnit <= 0x1f || codeUnit === 0x7f) {
      return true
    }
  }
  return false
}

const escapeHtmlText = (value: string): string =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")

const escapeHtmlAttribute = (value: string): string =>
  escapeHtmlText(value).replaceAll('"', "&quot;")

const createValidationState = (): ValidationState => ({
  collectionEntries: 0,
  objectCount: 0,
  seenObjects: new WeakSet<object>(),
})

const createRenderState = (): RenderState => ({
  ...createValidationState(),
  listItemCount: 0,
  textCodeUnits: 0,
})

const registerCanonicalObject = (
  value: object,
  state: ValidationState,
  label: string,
): void => {
  if (state.seenObjects.has(value)) {
    throw new TypeError(
      `${label} contains a circular or repeated object identity`,
    )
  }
  state.seenObjects.add(value)
  state.objectCount += 1
  if (state.objectCount > TELEGRAM_RICH_MESSAGE_LIMITS.maxObjects) {
    throw new RangeError(`${label} exceeds the allowed object work limit`)
  }
}

const snapshotDescriptors = (
  value: object,
  label: string,
): PropertyDescriptorMap => {
  try {
    return Object.getOwnPropertyDescriptors(value)
  } catch {
    throw new TypeError(
      `${label} must be canonical plain data; proxies are not supported`,
    )
  }
}

const readDataProperties = (
  value: unknown,
  label: string,
  state: ValidationState,
): DataProperties => {
  if (typeof value !== "object" || value === null) {
    throw new TypeError(`${label} must be a plain data object`)
  }
  registerCanonicalObject(value, state, label)

  let prototype: object | null
  try {
    prototype = Object.getPrototypeOf(value)
  } catch {
    throw new TypeError(
      `${label} must be a plain data object; proxies are not supported`,
    )
  }
  if (prototype !== Object.prototype || Array.isArray(value)) {
    throw new TypeError(`${label} must be a plain data object`)
  }

  const descriptors = snapshotDescriptors(value, label)
  const keys = Reflect.ownKeys(descriptors)
  if (keys.length > TELEGRAM_RICH_MESSAGE_LIMITS.maxOwnKeys) {
    throw new RangeError(`${label} exceeds the allowed own-key limit`)
  }

  const properties = new Map<string, unknown>()
  for (const key of keys) {
    if (typeof key === "symbol") {
      throw new TypeError(`${label} must not contain symbol properties`)
    }
    if (DANGEROUS_PROPERTY_KEYS.has(key)) {
      throw new TypeError(`${label} contains a dangerous property ${key}`)
    }
    const descriptor = descriptors[key]
    if (!(descriptor && "value" in descriptor && descriptor.enumerable)) {
      throw new TypeError(
        `${label} properties must be enumerable data properties`,
      )
    }
    properties.set(key, descriptor.value)
  }
  return properties
}

const assertShape = (
  properties: DataProperties,
  allowed: readonly string[],
  required: readonly string[],
  label: string,
): void => {
  const allowedSet = new Set(allowed)
  for (const key of properties.keys()) {
    if (!allowedSet.has(key)) {
      throw new TypeError(`${label} contains unsupported property ${key}`)
    }
  }
  for (const key of required) {
    if (!properties.has(key)) {
      throw new TypeError(`${label} is missing required property ${key}`)
    }
  }
}

const readDenseArray = (
  value: unknown,
  label: string,
  state: ValidationState,
  maxLength = TELEGRAM_RICH_MESSAGE_LIMITS.maxItems,
): readonly unknown[] => {
  if (typeof value !== "object" || value === null) {
    throw new TypeError(`${label} must be a dense array`)
  }
  registerCanonicalObject(value, state, label)

  let prototype: object | null
  try {
    prototype = Object.getPrototypeOf(value)
  } catch {
    throw new TypeError(
      `${label} must be a dense array; proxies are not supported`,
    )
  }
  if (!Array.isArray(value) || prototype !== Array.prototype) {
    throw new TypeError(`${label} must be a dense array`)
  }

  const descriptors = snapshotDescriptors(value, label)
  const keys = Reflect.ownKeys(descriptors)
  if (keys.length > TELEGRAM_RICH_MESSAGE_LIMITS.maxOwnKeys) {
    throw new RangeError(`${label} exceeds the allowed own-key limit`)
  }
  const lengthDescriptor = descriptors.length
  const length = lengthDescriptor?.value
  if (
    !(lengthDescriptor && "value" in lengthDescriptor) ||
    typeof length !== "number" ||
    !Number.isInteger(length) ||
    length < 0 ||
    length > MAX_ARRAY_INDEX + 1
  ) {
    throw new TypeError(`${label} must have a canonical array length`)
  }
  if (length > maxLength) {
    throw new RangeError(`${label} exceeds the allowed item limit`)
  }
  state.collectionEntries += length
  if (state.collectionEntries > TELEGRAM_RICH_MESSAGE_LIMITS.maxWorkItems) {
    throw new RangeError(`${label} exceeds the cumulative item work limit`)
  }

  const result: unknown[] = []
  for (const key of keys) {
    if (typeof key === "symbol") {
      throw new TypeError(`${label} must not contain symbol properties`)
    }
    if (key === "length") {
      continue
    }
    if (
      DANGEROUS_PROPERTY_KEYS.has(key) ||
      !ARRAY_INDEX.test(key) ||
      Number(key) > MAX_ARRAY_INDEX ||
      Number(key) >= length
    ) {
      throw new TypeError(`${label} must only contain dense array entries`)
    }
  }
  if (keys.length !== length + 1) {
    throw new TypeError(`${label} must contain every dense array entry`)
  }
  for (let index = 0; index < length; index += 1) {
    const descriptor = descriptors[String(index)]
    if (!(descriptor && "value" in descriptor && descriptor.enumerable)) {
      throw new TypeError(`${label} must be a dense array of data values`)
    }
    result.push(descriptor.value)
  }
  return result
}

const trackText = (
  value: string,
  state: RenderState,
  label: string,
): string => {
  state.textCodeUnits += value.length
  if (state.textCodeUnits > TELEGRAM_RICH_MESSAGE_LIMITS.maxTextCodeUnits) {
    throw new RangeError(`${label} exceeds the cumulative text length limit`)
  }
  return value
}

const readString = (
  properties: DataProperties,
  key: string,
  state: RenderState,
  label: string,
): string => {
  const value = properties.get(key)
  if (typeof value !== "string") {
    throw new TypeError(`${label} ${key} must be a string`)
  }
  return trackText(value, state, label)
}

const readNonWhitespaceString = (
  properties: DataProperties,
  key: string,
  state: RenderState,
  label: string,
): string => {
  const value = readString(properties, key, state, label)
  if (value.trim().length === 0) {
    throw new TypeError(`${label} ${key} must contain non-whitespace text`)
  }
  return value
}

const readOptionalString = (
  properties: DataProperties,
  key: string,
  state: RenderState,
  label: string,
): string | undefined => {
  if (!properties.has(key)) {
    return
  }
  return readString(properties, key, state, label)
}

const readOptionalBoolean = (
  properties: DataProperties,
  key: string,
  label: string,
): boolean | undefined => {
  if (!properties.has(key)) {
    return
  }
  const value = properties.get(key)
  if (typeof value !== "boolean") {
    throw new TypeError(`${label} ${key} must be boolean`)
  }
  return value
}

const readStringArray = (
  value: unknown,
  state: RenderState,
  label: string,
): readonly string[] =>
  readDenseArray(value, label, state).map((item) => {
    if (typeof item !== "string") {
      throw new TypeError(`${label} entries must be strings`)
    }
    return trackText(item, state, label)
  })

const assertSafeMediaUrl = (value: unknown): string => {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > TELEGRAM_RICH_MESSAGE_LIMITS.maxUrlCodeUnits ||
    containsHtmlControlCharacter(value) ||
    PERCENT_ENCODED_CONTROL_CHARACTER.test(value)
  ) {
    throw new TypeError("Media URL is invalid or unsafe")
  }

  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new TypeError("Media URL must be an absolute URL")
  }
  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    parsed.hostname.length === 0 ||
    parsed.username.length > 0 ||
    parsed.password.length > 0
  ) {
    throw new TypeError("Media URL uses an unsupported or unsafe target")
  }
  return value
}

const readOptionsProperties = (
  options: unknown,
  label: string,
  allowed: readonly string[],
): DataProperties => {
  if (options === undefined) {
    return new Map<string, unknown>()
  }
  const snapshot = snapshotCanonicalData(options, label)
  const properties = readDataProperties(
    snapshot,
    label,
    createValidationState(),
  )
  assertShape(properties, allowed, [], label)
  return properties
}

const readTarget = (
  properties: DataProperties,
  label: string,
): TelegramRichMessageTarget => {
  const target = properties.get("target") ?? "final"
  if (target !== "draft" && target !== "final") {
    throw new TypeError(`${label} target must be draft or final`)
  }
  return target
}

const renderFigcaption = (caption?: string, credit?: string): string => {
  if (caption === undefined && credit === undefined) {
    return ""
  }
  return `<figcaption>${caption === undefined ? "" : escapeHtmlText(caption)}${
    credit === undefined ? "" : `<cite>${escapeHtmlText(credit)}</cite>`
  }</figcaption>`
}

const renderMediaItem = (
  type: "image" | "video",
  url: string,
  spoiler: boolean,
): string => {
  const spoilerAttribute = spoiler ? " tg-spoiler" : ""
  const source = escapeHtmlAttribute(url)
  return type === "image"
    ? `<img src="${source}"${spoilerAttribute}/>`
    : `<video src="${source}"${spoilerAttribute}></video>`
}

const readMediaItems = (
  value: unknown,
  label: string,
  state: RenderState,
): readonly { spoiler: boolean; type: "image" | "video"; url: string }[] =>
  readDenseArray(value, `${label} items`, state).map((item) => {
    const properties = readDataProperties(item, `${label} item`, state)
    assertShape(
      properties,
      ["spoiler", "type", "url"],
      ["type", "url"],
      `${label} item`,
    )
    const type = properties.get("type")
    if (type !== "image" && type !== "video") {
      throw new TypeError(`${label} item type must be image or video`)
    }
    return {
      spoiler:
        readOptionalBoolean(properties, "spoiler", `${label} item`) ?? false,
      type,
      url: assertSafeMediaUrl(properties.get("url")),
    }
  })

const readAnchorName = (properties: DataProperties, label: string): string => {
  const name = properties.get("name")
  if (typeof name !== "string" || !ANCHOR_NAME.test(name)) {
    throw new TypeError(`${label} anchor name is invalid`)
  }
  return name
}

const renderListItems = (
  value: unknown,
  state: RenderState,
  label: string,
  listTag: "ol" | "ul",
  depth = 1,
): string => {
  if (depth > TELEGRAM_RICH_MESSAGE_LIMITS.maxDepth) {
    throw new RangeError(`${label} nesting depth exceeds the allowed limit`)
  }
  const items = readDenseArray(value, label, state)
  state.listItemCount += items.length
  if (state.listItemCount > TELEGRAM_RICH_MESSAGE_LIMITS.maxItems) {
    throw new RangeError(`${label} exceeds the cumulative item limit`)
  }

  const html = items
    .map((item) => {
      if (typeof item === "string") {
        return `<li>${escapeHtmlText(trackText(item, state, label))}</li>`
      }
      const itemProperties = readDataProperties(item, `${label} item`, state)
      assertShape(
        itemProperties,
        ["children", "text"],
        ["text"],
        `${label} item`,
      )
      const text = escapeHtmlText(
        readString(itemProperties, "text", state, `${label} item`),
      )
      const children = itemProperties.has("children")
        ? renderListItems(
            itemProperties.get("children"),
            state,
            `${label} children`,
            listTag,
            depth + 1,
          )
        : ""
      return `<li>${text}${children}</li>`
    })
    .join("")
  return `<${listTag}>${html}</${listTag}>`
}

const renderChecklistItems = (
  value: unknown,
  state: RenderState,
  depth = 1,
): string => {
  const label = "Checklist items"
  if (depth > TELEGRAM_RICH_MESSAGE_LIMITS.maxDepth) {
    throw new RangeError(`${label} nesting depth exceeds the allowed limit`)
  }
  const items = readDenseArray(value, label, state)
  if (items.length === 0) {
    throw new TypeError(`${label} must contain at least one checklist item`)
  }
  state.listItemCount += items.length
  if (state.listItemCount > TELEGRAM_RICH_MESSAGE_LIMITS.maxItems) {
    throw new RangeError(`${label} exceeds the cumulative item limit`)
  }

  const html = items
    .map((item) => {
      const itemProperties = readDataProperties(item, "Checklist item", state)
      assertShape(
        itemProperties,
        ["checked", "children", "text"],
        ["checked", "text"],
        "Checklist item",
      )
      const checked = itemProperties.get("checked")
      if (typeof checked !== "boolean") {
        throw new TypeError("Checklist item checked must be boolean")
      }
      const text = escapeHtmlText(
        readNonWhitespaceString(
          itemProperties,
          "text",
          state,
          "Checklist item",
        ),
      )
      const children = itemProperties.has("children")
        ? renderChecklistItems(itemProperties.get("children"), state, depth + 1)
        : ""
      return `<li><input type="checkbox"${checked ? " checked" : ""}>${text}${children}</li>`
    })
    .join("")
  return `<ul>${html}</ul>`
}

const renderTemplateHtml = (
  id: TelegramRichMessageTemplateId,
  values: unknown,
  state: RenderState,
): string => {
  const properties = readDataProperties(values, `${id} values`, state)

  switch (id) {
    case "heading": {
      assertShape(
        properties,
        ["level", "text"],
        ["level", "text"],
        "Heading values",
      )
      const level = properties.get("level")
      if (
        typeof level !== "number" ||
        !Number.isInteger(level) ||
        level < 1 ||
        level > 6
      ) {
        throw new TypeError("Heading level must be an integer from 1 to 6")
      }
      return `<h${level}>${escapeHtmlText(readString(properties, "text", state, "Heading"))}</h${level}>`
    }
    case "paragraph":
      assertShape(properties, ["text"], ["text"], "Paragraph values")
      return `<p>${escapeHtmlText(readString(properties, "text", state, "Paragraph"))}</p>`
    case "unordered-list": {
      assertShape(properties, ["items"], ["items"], "Unordered list values")
      return renderListItems(
        properties.get("items"),
        state,
        "Unordered list items",
        "ul",
      )
    }
    case "ordered-list": {
      assertShape(
        properties,
        ["items", "reversed", "start", "type"],
        ["items"],
        "Ordered list values",
      )

      const start = properties.get("start")
      if (
        start !== undefined &&
        (typeof start !== "number" || !Number.isSafeInteger(start) || start < 1)
      ) {
        throw new TypeError(
          "Ordered list start must be a positive safe integer",
        )
      }
      const type = properties.get("type")
      if (
        type !== undefined &&
        !["1", "A", "I", "a", "i"].includes(type as string)
      ) {
        throw new TypeError("Ordered list type is invalid")
      }
      const reversed =
        readOptionalBoolean(properties, "reversed", "Ordered list") ?? false
      const attributes = `${start === undefined ? "" : ` start="${start}"`}${
        type === undefined ? "" : ` type="${type}"`
      }${reversed ? " reversed" : ""}`
      const renderedItems = renderListItems(
        properties.get("items"),
        state,
        "Ordered list items",
        "ol",
      )
      return `<ol${attributes}>${renderedItems.slice(4, -5)}</ol>`
    }
    case "checklist": {
      assertShape(properties, ["items"], ["items"], "Checklist values")
      return renderChecklistItems(properties.get("items"), state)
    }
    case "divider":
      assertShape(properties, [], [], "Divider values")
      return "<hr/>"
    case "footer":
      assertShape(properties, ["text"], ["text"], "Footer values")
      return `<footer>${escapeHtmlText(readString(properties, "text", state, "Footer"))}</footer>`
    case "blockquote":
    case "pullquote": {
      const label = id === "blockquote" ? "Blockquote" : "Pullquote"
      assertShape(properties, ["credit", "text"], ["text"], `${label} values`)
      const text = escapeHtmlText(readString(properties, "text", state, label))
      const credit = readOptionalString(properties, "credit", state, label)
      const citation =
        credit === undefined ? "" : `<cite>${escapeHtmlText(credit)}</cite>`
      const tag = id === "blockquote" ? "blockquote" : "aside"
      return `<${tag}>${text}${citation}</${tag}>`
    }
    case "details": {
      assertShape(
        properties,
        ["body", "open", "summary"],
        ["body", "summary"],
        "Details values",
      )
      const summary = escapeHtmlText(
        readNonWhitespaceString(properties, "summary", state, "Details"),
      )
      const body = escapeHtmlText(
        readNonWhitespaceString(properties, "body", state, "Details"),
      )
      const open = readOptionalBoolean(properties, "open", "Details") ?? false
      return `<details${open ? " open" : ""}><summary>${summary}</summary><p>${body}</p></details>`
    }
    case "table": {
      assertShape(
        properties,
        ["alignments", "bordered", "caption", "headers", "rows", "striped"],
        ["headers", "rows"],
        "Table values",
      )
      const headers = readStringArray(
        properties.get("headers"),
        state,
        "Table headers",
      )
      if (headers.length === 0) {
        throw new TypeError("Table must contain at least one header")
      }
      const rows = readDenseArray(
        properties.get("rows"),
        "Table rows",
        state,
      ).map((row) => readStringArray(row, state, "Table row"))
      for (const row of rows) {
        if (row.length !== headers.length) {
          throw new TypeError("Table rows must match the header column count")
        }
      }
      let alignments: readonly ("center" | "left" | "right")[] = []
      if (properties.has("alignments")) {
        alignments = readDenseArray(
          properties.get("alignments"),
          "Table alignments",
          state,
        ).map((alignment) => {
          if (
            alignment !== "left" &&
            alignment !== "center" &&
            alignment !== "right"
          ) {
            throw new TypeError("Table alignment is invalid")
          }
          return alignment
        })
        if (alignments.length !== headers.length) {
          throw new TypeError(
            "Table alignments must match the header column count",
          )
        }
      }
      const bordered =
        readOptionalBoolean(properties, "bordered", "Table") ?? false
      const striped =
        readOptionalBoolean(properties, "striped", "Table") ?? false
      const caption = readOptionalString(properties, "caption", state, "Table")
      const tableAttributes = `${bordered ? " bordered" : ""}${striped ? " striped" : ""}`
      const cellAlignment = (index: number): string =>
        alignments[index] === undefined ? "" : ` align="${alignments[index]}"`
      const headerHtml = headers
        .map(
          (header, index) =>
            `<th${cellAlignment(index)}>${escapeHtmlText(header)}</th>`,
        )
        .join("")
      const rowHtml = rows
        .map(
          (row) =>
            `<tr>${row
              .map(
                (cell, index) =>
                  `<td${cellAlignment(index)}>${escapeHtmlText(cell)}</td>`,
              )
              .join("")}</tr>`,
        )
        .join("")
      return `<table${tableAttributes}>${
        caption === undefined
          ? ""
          : `<caption>${escapeHtmlText(caption)}</caption>`
      }<tr>${headerHtml}</tr>${rowHtml}</table>`
    }
    case "marked":
    case "subscript":
    case "superscript": {
      assertShape(properties, ["text"], ["text"], `${id} values`)
      const tag = TEXT_TAG_BY_TEMPLATE[id]
      return `<${tag}>${escapeHtmlText(readString(properties, "text", state, id))}</${tag}>`
    }
    case "anchor": {
      assertShape(properties, ["name"], ["name"], "Anchor values")
      return `<a name="${readAnchorName(properties, "Anchor")}"></a>`
    }
    case "reference": {
      assertShape(
        properties,
        ["linkText", "name", "text"],
        ["linkText", "name", "text"],
        "Reference values",
      )
      const name = readAnchorName(properties, "Reference")
      const linkText = escapeHtmlText(
        readString(properties, "linkText", state, "Reference"),
      )
      const text = escapeHtmlText(
        readString(properties, "text", state, "Reference"),
      )
      return `<a href="#${name}">${linkText}</a><tg-reference name="${name}">${text}</tg-reference>`
    }
    case "inline-math":
      assertShape(
        properties,
        ["expression"],
        ["expression"],
        "Inline math values",
      )
      return `<tg-math>${escapeHtmlText(readString(properties, "expression", state, "Inline math"))}</tg-math>`
    case "block-math":
      assertShape(
        properties,
        ["expression"],
        ["expression"],
        "Block math values",
      )
      return `<tg-math-block>${escapeHtmlText(readString(properties, "expression", state, "Block math"))}</tg-math-block>`
    case "map": {
      assertShape(
        properties,
        ["caption", "credit", "latitude", "longitude", "zoom"],
        ["latitude", "longitude", "zoom"],
        "Map values",
      )
      const latitude = properties.get("latitude")
      if (
        typeof latitude !== "number" ||
        !Number.isFinite(latitude) ||
        latitude < -90 ||
        latitude > 90
      ) {
        throw new TypeError("Map latitude must be between -90 and 90")
      }
      const longitude = properties.get("longitude")
      if (
        typeof longitude !== "number" ||
        !Number.isFinite(longitude) ||
        longitude < -180 ||
        longitude > 180
      ) {
        throw new TypeError("Map longitude must be between -180 and 180")
      }
      const zoom = properties.get("zoom")
      if (
        typeof zoom !== "number" ||
        !Number.isInteger(zoom) ||
        zoom < 0 ||
        zoom > 22
      ) {
        throw new TypeError("Map zoom must be an integer from 0 to 22")
      }
      const caption = readOptionalString(properties, "caption", state, "Map")
      const credit = readOptionalString(properties, "credit", state, "Map")
      return `<figure><tg-map lat="${latitude}" long="${longitude}" zoom="${zoom}"/>${renderFigcaption(
        caption,
        credit,
      )}</figure>`
    }
    case "image":
    case "video":
    case "audio":
    case "voice-note":
    case "animation": {
      const allowsCredit = id === "image"
      const allowsSpoiler =
        id === "image" || id === "video" || id === "animation"
      const allowed = ["caption", "url"]
      if (allowsCredit) {
        allowed.push("credit")
      }
      if (allowsSpoiler) {
        allowed.push("spoiler")
      }
      assertShape(properties, allowed, ["url"], `${id} values`)
      const url = assertSafeMediaUrl(properties.get("url"))
      const caption = readOptionalString(properties, "caption", state, id)
      const credit = allowsCredit
        ? readOptionalString(properties, "credit", state, id)
        : undefined
      const spoiler = allowsSpoiler
        ? (readOptionalBoolean(properties, "spoiler", id) ?? false)
        : false
      const type = id === "image" ? "image" : "video"
      const media =
        id === "audio" || id === "voice-note"
          ? `<audio src="${escapeHtmlAttribute(url)}"></audio>`
          : renderMediaItem(type, url, spoiler)
      return `<figure>${media}${renderFigcaption(caption, credit)}</figure>`
    }
    case "spoiler":
      assertShape(properties, ["text"], ["text"], "Spoiler values")
      return `<tg-spoiler>${escapeHtmlText(readString(properties, "text", state, "Spoiler"))}</tg-spoiler>`
    case "collage":
    case "slideshow": {
      assertShape(properties, ["caption", "items"], ["items"], `${id} values`)
      const items = readMediaItems(properties.get("items"), id, state)
      if (items.length === 0) {
        throw new TypeError(`${id} must contain at least one media item`)
      }
      const caption = readOptionalString(properties, "caption", state, id)
      const tag = id === "collage" ? "tg-collage" : "tg-slideshow"
      return `<${tag}>${items
        .map((item) => renderMediaItem(item.type, item.url, item.spoiler))
        .join("")}${renderFigcaption(caption)}</${tag}>`
    }
    case "rtl":
      assertShape(properties, ["text"], ["text"], "RTL values")
      return `<p>${escapeHtmlText(readString(properties, "text", state, "RTL"))}</p>`
    case "thinking":
      assertShape(properties, ["text"], ["text"], "Thinking values")
      return `<tg-thinking>${escapeHtmlText(readString(properties, "text", state, "Thinking"))}</tg-thinking>`
    default:
      throw new TypeError(`Unsupported Telegram rich message template: ${id}`)
  }
}

const FINAL_TEMPLATES = Object.freeze(
  TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG.filter(
    ({ supports }) => supports.final,
  ),
)
const DRAFT_TEMPLATES = Object.freeze([
  ...TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG,
])

export const listTelegramRichMessageTemplates = (
  target: TelegramRichMessageTarget,
): readonly (typeof TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG)[number][] => {
  if (target === "final") {
    return FINAL_TEMPLATES
  }
  if (target === "draft") {
    return DRAFT_TEMPLATES
  }
  throw new TypeError("Template target must be draft or final")
}

const assertTemplateId = (id: unknown): TelegramRichMessageTemplateId => {
  if (
    typeof id !== "string" ||
    id.length > 64 ||
    !Object.hasOwn(TELEGRAM_RICH_MESSAGE_TEMPLATE_BY_ID, id)
  ) {
    throw new TypeError(`Unknown Telegram rich message template: ${String(id)}`)
  }
  return id as TelegramRichMessageTemplateId
}

const renderTelegramRichMessageTemplateSnapshot = (
  id: TelegramRichMessageTemplateId,
  values: unknown,
  target: TelegramRichMessageTarget,
): RenderedTelegramRichMessageTemplate => {
  if (
    target === "final" &&
    !TELEGRAM_RICH_MESSAGE_TEMPLATE_BY_ID[id].supports.final
  ) {
    throw new TypeError(`${id} templates are draft-only`)
  }
  const html = renderTemplateHtml(id, values, createRenderState())
  return Object.freeze({ html, isRtl: id === "rtl", target })
}

export const renderTelegramRichMessageTemplate = <
  Id extends TelegramRichMessageTemplateId,
>(
  id: Id,
  values: TelegramRichMessageTemplateValues[NoInfer<Id>],
  options?: RenderOptions,
): RenderedTelegramRichMessageTemplate => {
  const resolvedId = assertTemplateId(id)
  const optionProperties = readOptionsProperties(options, "Render options", [
    "target",
  ])
  const target = readTarget(optionProperties, "Render options")
  const snapshot = snapshotCanonicalData(values, `${resolvedId} values`)
  return renderTelegramRichMessageTemplateSnapshot(resolvedId, snapshot, target)
}

const nextStableName = (
  usedNames: ReadonlySet<string>,
  prefix: "reference" | "section",
): string => {
  for (let index = 1; index <= usedNames.size + 1; index += 1) {
    const candidate = `${prefix}-${index}`
    if (!usedNames.has(candidate)) {
      return candidate
    }
  }
  throw new RangeError("Unable to allocate a stable anchor name")
}

const deconflictStableName = (
  usedNames: ReadonlySet<string>,
  requested: string,
): string => {
  const familyPrefix = `${requested}-`
  const familyIsUsed = [...usedNames].some(
    (name) =>
      name.startsWith(familyPrefix) &&
      POSITIVE_DECIMAL.test(name.slice(familyPrefix.length)) &&
      name.slice(familyPrefix.length) !== "1",
  )
  if (!(usedNames.has(requested) || familyIsUsed)) {
    return requested
  }
  for (let suffix = 2; suffix <= usedNames.size + 2; suffix += 1) {
    const candidate = `${requested}-${suffix}`
    if (!usedNames.has(candidate)) {
      return candidate
    }
  }
  throw new RangeError("Unable to deconflict a stable anchor name")
}

const resolveInsertionName = (
  usedNames: ReadonlySet<string>,
  suppliedName: unknown,
  fallback: () => string,
): string => {
  if (suppliedName === undefined) {
    return fallback()
  }
  return typeof suppliedName === "string"
    ? deconflictStableName(usedNames, suppliedName)
    : (suppliedName as string)
}

const valuesWithStableName = (
  usedNames: ReadonlySet<string>,
  id: TelegramRichMessageTemplateId,
  values: TelegramRichMessageTemplateValues[TelegramRichMessageTemplateId],
): TelegramRichMessageTemplateValues[TelegramRichMessageTemplateId] => {
  if (id !== "anchor" && id !== "reference") {
    return values
  }
  const properties = readDataProperties(
    values,
    `${id} values`,
    createValidationState(),
  )
  if (id === "anchor") {
    assertShape(properties, ["name"], [], "Anchor values")
    const suppliedName = properties.get("name")
    return {
      name: resolveInsertionName(usedNames, suppliedName, () =>
        nextStableName(usedNames, "section"),
      ),
    }
  }
  assertShape(
    properties,
    ["linkText", "name", "text"],
    ["linkText", "text"],
    "Reference values",
  )
  const suppliedName = properties.get("name")
  return {
    linkText: properties.get("linkText") as string,
    name: resolveInsertionName(usedNames, suppliedName, () =>
      nextStableName(usedNames, "reference"),
    ),
    text: properties.get("text") as string,
  }
}

type ParsedTelegramHtml = Readonly<{
  forbiddenBoundaries: ReadonlySet<number>
  usedNames: ReadonlySet<string>
}>

type ClosedHtmlTag = Readonly<{
  childNames: readonly string[]
  hasContent: boolean
  isCanonicalChecklistItem: boolean
  name: string
}>

type OpenHtmlTag = {
  childNames: string[]
  checklistOwned: boolean
  closedChildren: ClosedHtmlTag[]
  hasBlockChild: boolean
  hasContent: boolean
  hasDirectText: boolean
  hasDirectTextContent: boolean
  hasLanguageClass: boolean
  hasTextBeforeFirstChild: boolean
  name: string
}

const HTML_ATTRIBUTE = /^\s+([a-z][a-z0-9-]*)(?:="([^"]*)")?/u
const HTML_TAG_TOKEN = /^<(\/)?([a-z][a-z0-9-]*)([^<>]*?)(\/?)>$/u
const HEADING_HTML_TAG = /^h[1-6]$/u
const POSITIVE_DECIMAL = /^[1-9][0-9]*$/u
const NON_NEGATIVE_DECIMAL = /^(?:0|[1-9][0-9]*)$/u
const DECIMAL_NUMERIC_ENTITY = /^&#([0-9]{1,7});$/u
const HEX_NUMERIC_ENTITY = /^&#x([0-9A-Fa-f]{1,6});$/u
const TELEGRAM_TIME_FORMAT = /^(?:r|w?D?T?)$/u
const PREFORMATTED_LANGUAGE = /^[A-Za-z0-9][A-Za-z0-9_+#.-]{0,31}$/u
const TG_USER_HREF = /^tg:\/\/user\?id=([1-9][0-9]*)$/u
const HTML_ENTITY_REPLACEMENTS: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&gt;": ">",
  "&lt;": "<",
  "&quot;": '"',
}
const VOID_HTML_TAGS = new Set(["hr", "img", "input", "tg-map"])
const INLINE_HTML_TAGS = new Set([
  "a",
  "b",
  "cite",
  "code",
  "del",
  "em",
  "i",
  "ins",
  "mark",
  "s",
  "strike",
  "strong",
  "sub",
  "sup",
  "tg-emoji",
  "tg-math",
  "tg-math-block",
  "tg-reference",
  "tg-spoiler",
  "tg-time",
  "u",
])
const ALLOWED_HTML_TAGS = new Set([
  ...INLINE_HTML_TAGS,
  ...VOID_HTML_TAGS,
  "aside",
  "audio",
  "blockquote",
  "caption",
  "details",
  "figcaption",
  "figure",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "li",
  "ol",
  "p",
  "pre",
  "summary",
  "table",
  "td",
  "tg-collage",
  "tg-slideshow",
  "tg-thinking",
  "th",
  "tr",
  "ul",
  "video",
])
const BLOCKQUOTE_CHILD_TAGS = new Set([
  "a",
  "b",
  "blockquote",
  "cite",
  "code",
  "i",
  "pre",
  "s",
  "tg-emoji",
  "tg-spoiler",
  "tg-time",
  "u",
])

const sourceHtmlError = (detail: string): TypeError =>
  new TypeError(`Telegram source HTML ${detail}`)

const parseCanonicalSourceNumber = (value: unknown): number | undefined => {
  if (typeof value !== "string" || value.length === 0) {
    return
  }
  const parsed = Number(value)
  return Number.isFinite(parsed) && String(parsed) === value
    ? parsed
    : undefined
}

const validateEntities = (
  value: string,
  absoluteOffset: number,
  forbiddenBoundaries?: Set<number>,
): string => {
  let decoded = ""
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] !== "&") {
      decoded += value[index]
      continue
    }
    const semicolon = value.indexOf(";", index + 1)
    if (semicolon < 0) {
      throw sourceHtmlError("contains an unescaped ampersand")
    }
    const entity = value.slice(index, semicolon + 1)
    let replacement = Object.hasOwn(HTML_ENTITY_REPLACEMENTS, entity)
      ? HTML_ENTITY_REPLACEMENTS[entity]
      : undefined
    if (replacement === undefined) {
      const decimal = DECIMAL_NUMERIC_ENTITY.exec(entity)
      const hexadecimal = HEX_NUMERIC_ENTITY.exec(entity)
      const digits = decimal?.[1] ?? hexadecimal?.[1]
      if (digits === undefined) {
        throw sourceHtmlError(`contains unknown escaped entity ${entity}`)
      }
      const codePoint = Number.parseInt(digits, decimal ? 10 : 16)
      if (
        codePoint < 1 ||
        codePoint > 0x10_ff_ff ||
        (codePoint >= 0xd8_00 && codePoint <= 0xdf_ff)
      ) {
        throw sourceHtmlError(`contains invalid numeric entity ${entity}`)
      }
      replacement = String.fromCodePoint(codePoint)
    }
    if (forbiddenBoundaries) {
      for (let boundary = index + 1; boundary <= semicolon; boundary += 1) {
        forbiddenBoundaries.add(absoluteOffset + boundary)
      }
    }
    decoded += replacement
    index = semicolon
  }
  return decoded
}

const validateSourceHref = (href: string): void => {
  if (href.startsWith("#")) {
    if (!ANCHOR_NAME.test(href.slice(1))) {
      throw sourceHtmlError("contains an unsafe href attribute")
    }
    return
  }
  const tgUser = TG_USER_HREF.exec(href)
  if (tgUser) {
    if (BigInt(tgUser[1]) <= 9_223_372_036_854_775_807n) {
      return
    }
    throw sourceHtmlError("contains an unsafe href attribute")
  }
  let parsed: URL
  try {
    parsed = new URL(href)
  } catch {
    throw sourceHtmlError("contains an unsafe href attribute")
  }
  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    parsed.hostname.length === 0 ||
    parsed.username.length > 0 ||
    parsed.password.length > 0 ||
    containsHtmlControlCharacter(href) ||
    PERCENT_ENCODED_CONTROL_CHARACTER.test(href)
  ) {
    throw sourceHtmlError("contains an unsafe href attribute")
  }
}

const validateTagAttributes = (
  tag: string,
  rawAttributes: string,
): ReadonlyMap<string, string | true> => {
  const attributes = new Map<string, string | true>()
  let offset = 0
  while (offset < rawAttributes.length) {
    const match = HTML_ATTRIBUTE.exec(rawAttributes.slice(offset))
    if (!match) {
      throw sourceHtmlError(`has malformed attributes on <${tag}>`)
    }
    const [, name, rawValue] = match
    if (attributes.has(name)) {
      throw sourceHtmlError(`has a duplicate ${name} attribute`)
    }
    const value = rawValue === undefined ? true : validateEntities(rawValue, 0)
    attributes.set(name, value)
    offset += match[0].length
  }

  const allowedByTag: Readonly<Record<string, readonly string[]>> = {
    a: ["href", "name"],
    blockquote: ["expandable"],
    code: ["class"],
    details: ["open"],
    img: ["src", "tg-spoiler"],
    input: ["checked", "type"],
    ol: ["reversed", "start", "type"],
    table: ["bordered", "striped"],
    td: ["align"],
    "tg-emoji": ["emoji-id"],
    "tg-map": ["lat", "long", "zoom"],
    "tg-reference": ["name"],
    "tg-time": ["format", "unix"],
    th: ["align"],
    video: ["src", "tg-spoiler"],
    audio: ["src"],
  }
  const allowed = new Set(allowedByTag[tag] ?? [])
  for (const name of attributes.keys()) {
    if (!allowed.has(name)) {
      throw sourceHtmlError(`contains unsafe attribute ${name} on <${tag}>`)
    }
  }
  const booleanAttributes = new Set([
    "bordered",
    "checked",
    "expandable",
    "open",
    "reversed",
    "striped",
    "tg-spoiler",
  ])
  for (const [name, value] of attributes) {
    if (booleanAttributes.has(name) !== (value === true)) {
      throw sourceHtmlError(`has malformed attribute ${name} on <${tag}>`)
    }
  }

  if (tag === "a") {
    if (attributes.size !== 1) {
      throw sourceHtmlError("requires exactly one safe anchor attribute")
    }
    const name = attributes.get("name")
    const href = attributes.get("href")
    if (typeof name === "string" && ANCHOR_NAME.test(name)) {
      return attributes
    }
    if (typeof href === "string") {
      validateSourceHref(href)
      return attributes
    }
    throw sourceHtmlError("contains an invalid anchor name or href")
  }
  if (tag === "tg-reference") {
    const name = attributes.get("name")
    if (
      attributes.size !== 1 ||
      typeof name !== "string" ||
      !ANCHOR_NAME.test(name)
    ) {
      throw sourceHtmlError("contains an invalid reference name")
    }
  }
  if (tag === "blockquote" && attributes.size > 1) {
    throw sourceHtmlError("contains invalid blockquote attributes")
  }
  if (tag === "code" && attributes.size > 0) {
    const className = attributes.get("class")
    if (
      attributes.size !== 1 ||
      typeof className !== "string" ||
      !className.startsWith("language-") ||
      !PREFORMATTED_LANGUAGE.test(className.slice("language-".length))
    ) {
      throw sourceHtmlError("contains an invalid code language class")
    }
  }
  if (tag === "tg-emoji") {
    const id = attributes.get("emoji-id")
    if (
      attributes.size !== 1 ||
      typeof id !== "string" ||
      !POSITIVE_DECIMAL.test(id) ||
      BigInt(id) > 9_223_372_036_854_775_807n
    ) {
      throw sourceHtmlError("contains a noncanonical tg-emoji attribute")
    }
  }
  if (tag === "tg-time") {
    const format = attributes.get("format")
    const unix = attributes.get("unix")
    if (
      attributes.size !== 2 ||
      typeof format !== "string" ||
      format.length === 0 ||
      !TELEGRAM_TIME_FORMAT.test(format) ||
      typeof unix !== "string" ||
      !NON_NEGATIVE_DECIMAL.test(unix) ||
      !Number.isSafeInteger(Number(unix))
    ) {
      throw sourceHtmlError("contains invalid tg-time attributes")
    }
  }
  if (tag === "input" && attributes.get("type") !== "checkbox") {
    throw sourceHtmlError("contains an unsafe input type attribute")
  }
  if (tag === "ol") {
    const start = attributes.get("start")
    const type = attributes.get("type")
    if (
      (start !== undefined &&
        (typeof start !== "string" ||
          !POSITIVE_DECIMAL.test(start) ||
          !Number.isSafeInteger(Number(start)))) ||
      (type !== undefined &&
        (typeof type !== "string" || !["1", "A", "I", "a", "i"].includes(type)))
    ) {
      throw sourceHtmlError("contains invalid ordered-list attributes")
    }
  }
  if (tag === "th" || tag === "td") {
    const align = attributes.get("align")
    if (
      align !== undefined &&
      (typeof align !== "string" ||
        !["left", "center", "right"].includes(align))
    ) {
      throw sourceHtmlError("contains an invalid table alignment attribute")
    }
  }
  if (tag === "img" || tag === "video" || tag === "audio") {
    const src = attributes.get("src")
    if (typeof src !== "string") {
      throw sourceHtmlError(`is missing a safe src attribute on <${tag}>`)
    }
    assertSafeMediaUrl(src)
  }
  if (tag === "tg-map") {
    const latitude = parseCanonicalSourceNumber(attributes.get("lat"))
    const longitude = parseCanonicalSourceNumber(attributes.get("long"))
    const zoom = parseCanonicalSourceNumber(attributes.get("zoom"))
    if (
      attributes.size !== 3 ||
      latitude === undefined ||
      latitude < -90 ||
      latitude > 90 ||
      longitude === undefined ||
      longitude < -180 ||
      longitude > 180 ||
      zoom === undefined ||
      !Number.isInteger(zoom) ||
      zoom < 0 ||
      zoom > 22
    ) {
      throw sourceHtmlError("contains invalid tg-map attributes")
    }
  }
  return attributes
}

const assertAllowedChild = (
  parent: OpenHtmlTag | undefined,
  child: string,
  childAttributes: ReadonlyMap<string, string | true>,
): void => {
  const parentName = parent?.name
  const requiredParentByChild: Readonly<Record<string, readonly string[]>> = {
    audio: ["figure"],
    caption: ["table"],
    cite: ["aside", "blockquote", "figcaption"],
    figcaption: ["figure", "tg-collage", "tg-slideshow"],
    img: ["figure", "tg-collage", "tg-slideshow"],
    input: ["li"],
    li: ["ol", "ul"],
    summary: ["details"],
    td: ["tr"],
    "tg-map": ["figure"],
    th: ["tr"],
    tr: ["table"],
    video: ["figure", "tg-collage", "tg-slideshow"],
  }
  const requiredParents = requiredParentByChild[child]
  if (requiredParents && !requiredParents.includes(parentName ?? "")) {
    throw sourceHtmlError(`has invalid ownership for <${child}>`)
  }
  if (!parent) {
    if (child === "code" && childAttributes.has("class")) {
      throw sourceHtmlError("has invalid ownership for language-class <code>")
    }
    return
  }
  const ownerName = parent.name
  if (ownerName === "th" || ownerName === "td") {
    throw sourceHtmlError(`has invalid <${child}> table cell child`)
  }
  if (child === "code" && childAttributes.has("class") && ownerName !== "pre") {
    throw sourceHtmlError("has invalid ownership for language-class <code>")
  }
  if (
    ownerName === "pre" &&
    (child !== "code" || !childAttributes.has("class"))
  ) {
    throw sourceHtmlError(`has invalid <${child}> preformatted child`)
  }
  if (ownerName === "code" && parent.hasLanguageClass) {
    throw sourceHtmlError(`has invalid <${child}> language-code child`)
  }
  if (ownerName === "footer") {
    throw sourceHtmlError(`has invalid <${child}> footer child`)
  }
  if (
    ownerName === "aside" &&
    (child !== "cite" || parent.childNames.length > 0)
  ) {
    throw sourceHtmlError(`has invalid <${child}> aside child`)
  }
  if (
    ownerName === "blockquote" &&
    (!BLOCKQUOTE_CHILD_TAGS.has(child) ||
      parent.childNames.at(-1) === "cite" ||
      (child === "cite" && parent.hasBlockChild))
  ) {
    throw sourceHtmlError(`has invalid <${child}> blockquote child`)
  }
  if (ownerName === "details") {
    const isFirstSummary = child === "summary" && parent.childNames.length === 0
    const isBody =
      child === "p" &&
      parent.childNames.length === 1 &&
      parent.childNames[0] === "summary"
    if (!(isFirstSummary || isBody)) {
      throw sourceHtmlError(`has invalid <${child}> details child`)
    }
  }
  if (child === "input" && parent.childNames.length > 0) {
    throw sourceHtmlError("has invalid checklist input position")
  }
  if ((ownerName === "ul" || ownerName === "ol") && child !== "li") {
    throw sourceHtmlError(`has invalid <${child}> list child`)
  }
  if (ownerName === "table" && child !== "caption" && child !== "tr") {
    throw sourceHtmlError(`has invalid <${child}> table child`)
  }
  if (ownerName === "tr" && child !== "th" && child !== "td") {
    throw sourceHtmlError(`has invalid <${child}> row child`)
  }
  if (
    (ownerName === "tg-collage" || ownerName === "tg-slideshow") &&
    child !== "img" &&
    child !== "video" &&
    child !== "figcaption"
  ) {
    throw sourceHtmlError(`has invalid <${child}> media-group child`)
  }
  if (
    ownerName === "figure" &&
    child !== "img" &&
    child !== "video" &&
    child !== "audio" &&
    child !== "tg-map" &&
    child !== "figcaption"
  ) {
    throw sourceHtmlError(`has invalid <${child}> figure child`)
  }
  if (
    (INLINE_HTML_TAGS.has(ownerName) ||
      ownerName === "p" ||
      HEADING_HTML_TAG.test(ownerName) ||
      ownerName === "summary" ||
      ownerName === "caption" ||
      ownerName === "figcaption") &&
    !INLINE_HTML_TAGS.has(child)
  ) {
    throw sourceHtmlError(
      `has incompatible <${child}> nesting in <${ownerName}>`,
    )
  }
  if (ownerName === "a" && child === "a") {
    throw sourceHtmlError("has incompatible nested anchor tags")
  }
}

const assertCanonicalOwnerClosure = (open: OpenHtmlTag): void => {
  const { childNames, closedChildren, name } = open
  if (
    name === "pre" &&
    (childNames.length > 1 ||
      (childNames.length === 1 &&
        (childNames[0] !== "code" || open.hasDirectText)))
  ) {
    throw sourceHtmlError("has incomplete preformatted structure")
  }
  if (name === "ul" && open.checklistOwned && childNames.length === 0) {
    throw sourceHtmlError("has incomplete checklist structure")
  }
  if (name === "details") {
    if (
      childNames.length !== 2 ||
      childNames[0] !== "summary" ||
      childNames[1] !== "p" ||
      !closedChildren[0]?.hasContent ||
      !closedChildren[1]?.hasContent
    ) {
      throw sourceHtmlError("has incomplete details structure")
    }
    return
  }
  if (name === "figure") {
    const media = childNames[0]
    if (
      !(media && ["audio", "img", "tg-map", "video"].includes(media)) ||
      (childNames.length === 2 && childNames[1] !== "figcaption") ||
      childNames.length > 2
    ) {
      throw sourceHtmlError("has incomplete figure structure")
    }
    return
  }
  if (name === "tg-collage" || name === "tg-slideshow") {
    const mediaCount =
      childNames.at(-1) === "figcaption"
        ? childNames.length - 1
        : childNames.length
    if (
      mediaCount < 1 ||
      childNames
        .slice(0, mediaCount)
        .some((child) => child !== "img" && child !== "video")
    ) {
      throw sourceHtmlError(`has incomplete ${name} structure`)
    }
    return
  }
  if (name === "tr") {
    const cell = childNames[0]
    if (
      !cell ||
      (cell !== "th" && cell !== "td") ||
      childNames.some((child) => child !== cell)
    ) {
      throw sourceHtmlError("has incomplete table row structure")
    }
    return
  }
  if (name === "table") {
    const rows = closedChildren.filter((child) => child.name === "tr")
    const firstRowIndex = childNames[0] === "caption" ? 1 : 0
    if (
      rows.length < 1 ||
      childNames.slice(firstRowIndex).some((child) => child !== "tr") ||
      rows[0]?.childNames[0] !== "th" ||
      rows.slice(1).some((row) => row.childNames[0] !== "td") ||
      rows
        .slice(1)
        .some((row) => row.childNames.length !== rows[0]?.childNames.length)
    ) {
      throw sourceHtmlError("has incomplete table structure")
    }
    return
  }
  if (
    name === "li" &&
    (open.checklistOwned || childNames.includes("input")) &&
    (childNames[0] !== "input" ||
      childNames.length > 2 ||
      (childNames.length === 2 && childNames[1] !== "ul") ||
      open.hasTextBeforeFirstChild ||
      !open.hasDirectTextContent)
  ) {
    throw sourceHtmlError("has incomplete checklist item structure")
  }
}

const isCanonicalChecklistItem = (open: OpenHtmlTag): boolean =>
  open.name === "li" &&
  open.childNames[0] === "input" &&
  open.childNames.length <= 2 &&
  (open.childNames.length === 1 || open.childNames[1] === "ul") &&
  !open.hasTextBeforeFirstChild &&
  open.hasDirectTextContent

const occupySourceId = (usedNames: Set<string>, name: string): void => {
  if (usedNames.has(name)) {
    return
  }
  if (usedNames.size >= TELEGRAM_RICH_MESSAGE_LIMITS.maxIds) {
    throw new RangeError("Telegram source HTML exceeds the occupied ID limit")
  }
  usedNames.add(name)
}

const validateTelegramSourceHtml = (
  source: string,
  target: TelegramRichMessageTarget,
  enforceLength = true,
): ParsedTelegramHtml => {
  if (
    enforceLength &&
    source.length > TELEGRAM_RICH_MESSAGE_LIMITS.maxSourceCodeUnits
  ) {
    throw new RangeError("Template insertion source length exceeds the limit")
  }
  const forbiddenBoundaries = new Set<number>()
  const usedNames = new Set<string>()
  const stack: OpenHtmlTag[] = []
  let tokenCount = 0
  let offset = 0
  while (offset < source.length) {
    if (source[offset] !== "<") {
      const nextTag = source.indexOf("<", offset)
      const end = nextTag < 0 ? source.length : nextTag
      const text = source.slice(offset, end)
      const decodedText = validateEntities(text, offset, forbiddenBoundaries)
      const parent = stack.at(-1)
      if (parent && text.length > 0) {
        parent.hasDirectText = true
      }
      if (
        parent &&
        text.length > 0 &&
        ((parent.name === "pre" && parent.childNames.length > 0) ||
          ((parent.name === "aside" || parent.name === "blockquote") &&
            parent.childNames.at(-1) === "cite"))
      ) {
        throw sourceHtmlError(`has invalid text inside <${parent.name}>`)
      }
      if (
        parent &&
        (parent.name === "ul" ||
          parent.name === "ol" ||
          parent.name === "table" ||
          parent.name === "tr") &&
        text.trim().length > 0
      ) {
        throw sourceHtmlError(`has invalid text inside <${parent.name}>`)
      }
      if (parent && decodedText.trim().length > 0) {
        parent.hasContent = true
        parent.hasDirectTextContent = true
        if (parent.childNames.length === 0) {
          parent.hasTextBeforeFirstChild = true
        }
      }
      offset = end
      continue
    }
    const end = source.indexOf(">", offset + 1)
    if (end < 0) {
      throw sourceHtmlError("contains an unterminated tag")
    }
    tokenCount += 1
    if (tokenCount > TELEGRAM_RICH_MESSAGE_LIMITS.maxHtmlTokens) {
      throw new RangeError("Telegram source HTML exceeds the token work limit")
    }
    for (let boundary = offset + 1; boundary <= end; boundary += 1) {
      forbiddenBoundaries.add(boundary)
    }
    const token = source.slice(offset, end + 1)
    const match = HTML_TAG_TOKEN.exec(token)
    if (!match) {
      throw sourceHtmlError("contains a malformed tag")
    }
    const [, closingMarker, name, rawAttributes, selfClosingMarker] = match
    if (!ALLOWED_HTML_TAGS.has(name)) {
      throw sourceHtmlError(`contains unsafe tag <${name}>`)
    }
    if (closingMarker) {
      if (rawAttributes.length > 0 || selfClosingMarker) {
        throw sourceHtmlError(`contains malformed closing tag </${name}>`)
      }
      const open = stack.pop()
      if (!open || open.name !== name) {
        throw sourceHtmlError(`contains crossed or unbalanced tag </${name}>`)
      }
      assertCanonicalOwnerClosure(open)
      const parent = stack.at(-1)
      if (parent) {
        if (open.name === "ul" && open.checklistOwned && parent.name === "li") {
          parent.checklistOwned = true
        }
        const canonicalChecklistItem = isCanonicalChecklistItem(open)
        if (
          open.name === "li" &&
          open.childNames.includes("input") &&
          parent.name === "ul"
        ) {
          parent.checklistOwned = true
          if (
            parent.closedChildren.some(
              (child) => child.name === "li" && !child.isCanonicalChecklistItem,
            )
          ) {
            throw sourceHtmlError("has incomplete checklist item structure")
          }
        }
        parent.closedChildren.push({
          childNames: [...open.childNames],
          hasContent: open.hasContent,
          isCanonicalChecklistItem: canonicalChecklistItem,
          name: open.name,
        })
        parent.hasContent ||= open.hasContent
      }
    } else {
      const attributes = validateTagAttributes(name, rawAttributes)
      const occupiedName = attributes.get("name")
      const occupiedHref = attributes.get("href")
      if (typeof occupiedName === "string") {
        occupySourceId(usedNames, occupiedName)
      }
      if (typeof occupiedHref === "string" && occupiedHref.startsWith("#")) {
        occupySourceId(usedNames, occupiedHref.slice(1))
      }
      const isVoid = VOID_HTML_TAGS.has(name)
      if (
        isVoid !== Boolean(selfClosingMarker) &&
        !(name === "input" && !selfClosingMarker)
      ) {
        throw sourceHtmlError(`uses a noncanonical void tag <${name}>`)
      }
      if (!isVoid && selfClosingMarker) {
        throw sourceHtmlError(`uses an invalid self-closing tag <${name}>`)
      }
      if (name === "tg-thinking" && target === "final") {
        throw new TypeError(
          "Telegram source HTML thinking tags are draft-only and invalid for final messages",
        )
      }
      const parent = stack.at(-1)
      assertAllowedChild(parent, name, attributes)
      if (
        parent?.name === "blockquote" &&
        (name === "blockquote" || name === "pre")
      ) {
        parent.hasBlockChild = true
      }
      parent?.childNames.push(name)
      if (isVoid && parent) {
        parent.closedChildren.push({
          childNames: [],
          hasContent: true,
          isCanonicalChecklistItem: false,
          name,
        })
        parent.hasContent = true
      }
      if (!isVoid) {
        if (stack.length >= TELEGRAM_RICH_MESSAGE_LIMITS.maxDepth) {
          throw new RangeError(
            "Telegram source HTML nesting depth exceeds the allowed limit",
          )
        }
        const checklistOwned =
          (name === "li" && parent?.name === "ul" && parent.checklistOwned) ||
          (name === "ul" &&
            parent?.name === "li" &&
            (parent.checklistOwned || parent.childNames[0] === "input"))
        stack.push({
          childNames: [],
          checklistOwned,
          closedChildren: [],
          hasBlockChild: false,
          hasContent: false,
          hasDirectText: false,
          hasDirectTextContent: false,
          hasLanguageClass: name === "code" && attributes.has("class"),
          hasTextBeforeFirstChild: false,
          name,
        })
      }
    }
    offset = end + 1
  }
  if (stack.length > 0) {
    throw sourceHtmlError(`contains unbalanced <${stack.at(-1)?.name}> tag`)
  }
  return { forbiddenBoundaries, usedNames }
}

const splitsSurrogatePair = (source: string, index: number): boolean => {
  if (index <= 0 || index >= source.length) {
    return false
  }
  const before = source.charCodeAt(index - 1)
  const after = source.charCodeAt(index)
  return (
    before >= 0xd8_00 &&
    before <= 0xdb_ff &&
    after >= 0xdc_00 &&
    after <= 0xdf_ff
  )
}

export const insertTelegramRichMessageTemplate = <
  Id extends TelegramRichMessageTemplateId,
>(
  source: string,
  id: Id,
  values: TelegramRichMessageTemplateInsertionValues[NoInfer<Id>],
  options?: InsertOptions,
): InsertedTelegramRichMessageTemplate => {
  if (typeof source !== "string") {
    throw new TypeError("Template insertion source must be a string")
  }
  if (source.length > TELEGRAM_RICH_MESSAGE_LIMITS.maxSourceCodeUnits) {
    throw new RangeError("Template insertion source length exceeds the limit")
  }

  const optionProperties = readOptionsProperties(options, "Insert options", [
    "from",
    "target",
    "to",
  ])
  const target = readTarget(optionProperties, "Insert options")
  const from = optionProperties.get("from") ?? source.length
  const to = optionProperties.get("to") ?? from
  if (
    typeof from !== "number" ||
    typeof to !== "number" ||
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(to) ||
    from < 0 ||
    to < from ||
    to > source.length
  ) {
    throw new RangeError("Template insertion range is invalid")
  }
  if (splitsSurrogatePair(source, from) || splitsSurrogatePair(source, to)) {
    throw new RangeError(
      "Template insertion boundary must not split a surrogate pair",
    )
  }

  const parsedSource = validateTelegramSourceHtml(source, target)
  if (
    parsedSource.forbiddenBoundaries.has(from) ||
    parsedSource.forbiddenBoundaries.has(to)
  ) {
    throw sourceHtmlError(
      "insertion range splits a tag, attribute, or escaped entity",
    )
  }

  const resolvedId = assertTemplateId(id)
  const valuesSnapshot = snapshotCanonicalData(values, `${resolvedId} values`)
  const resolvedValues = valuesWithStableName(
    parsedSource.usedNames,
    resolvedId,
    valuesSnapshot as TelegramRichMessageTemplateValues[TelegramRichMessageTemplateId],
  )
  const rendered = renderTelegramRichMessageTemplateSnapshot(
    resolvedId,
    resolvedValues,
    target,
  )
  const snippet = rendered.html
  const outputLength = source.length - (to - from) + snippet.length
  if (outputLength > TELEGRAM_RICH_MESSAGE_LIMITS.maxSourceCodeUnits) {
    throw new RangeError("Template insertion output length exceeds the limit")
  }
  const html = `${source.slice(0, from)}${snippet}${source.slice(to)}`
  validateTelegramSourceHtml(html, target)
  return Object.freeze({
    cursor: from + snippet.length,
    html,
    isRtl: rendered.isRtl,
    snippet,
    target,
  })
}
