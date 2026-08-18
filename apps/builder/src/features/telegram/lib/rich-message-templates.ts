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

export type TelegramRichMessageTemplateValues = {
  readonly heading: {
    readonly level: 1 | 2 | 3 | 4 | 5 | 6
    readonly text: string
  }
  readonly paragraph: { readonly text: string }
  readonly "unordered-list": { readonly items: readonly string[] }
  readonly "ordered-list": {
    readonly items: readonly string[]
    readonly reversed?: boolean
    readonly start?: number
    readonly type?: "1" | "A" | "I" | "a" | "i"
  }
  readonly checklist: {
    readonly items: readonly {
      readonly checked: boolean
      readonly text: string
    }[]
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
  readonly anchor: { readonly name?: string }
  readonly reference: {
    readonly linkText: string
    readonly name?: string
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
  createTemplate("map", []),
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

export const TELEGRAM_RICH_MESSAGE_LIMITS = Object.freeze({
  maxItems: 100,
  maxSourceCodeUnits: 32_768,
  maxTextCodeUnits: 32_768,
  maxUrlCodeUnits: 2048,
})

type DataProperties = ReadonlyMap<string, unknown>
type RenderState = { textCodeUnits: number }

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
const PERCENT_ENCODED_CONTROL_CHARACTER = /%(?:0[0-9a-f]|1[0-9a-f]|7f)/iu
const ANCHOR_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/u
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

const readDataProperties = (value: unknown, label: string): DataProperties => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError(`${label} must be a plain data object`)
  }
  if (Object.getPrototypeOf(value) !== Object.prototype) {
    throw new TypeError(`${label} must be a plain data object`)
  }

  const properties = new Map<string, unknown>()
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === "symbol") {
      throw new TypeError(`${label} must not contain symbol properties`)
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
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
  maxLength = TELEGRAM_RICH_MESSAGE_LIMITS.maxItems,
): readonly unknown[] => {
  if (
    !Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Array.prototype
  ) {
    throw new TypeError(`${label} must be a dense array`)
  }
  if (value.length > maxLength) {
    throw new RangeError(`${label} exceeds the allowed item limit`)
  }
  const result: unknown[] = []
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === "symbol") {
      throw new TypeError(`${label} must not contain symbol properties`)
    }
    if (key !== "length" && !ARRAY_INDEX.test(key)) {
      throw new TypeError(`${label} must only contain dense array entries`)
    }
  }
  for (let index = 0; index < value.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index))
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
  readDenseArray(value, label).map((item) => {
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

const readTarget = (
  options: unknown,
  label: string,
): TelegramRichMessageTarget => {
  if (options === undefined) {
    return "final"
  }
  const properties = readDataProperties(options, label)
  const allowed = label.startsWith("Insert")
    ? ["from", "target", "to"]
    : ["target"]
  assertShape(properties, allowed, [], label)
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
): readonly { spoiler: boolean; type: "image" | "video"; url: string }[] =>
  readDenseArray(value, `${label} items`).map((item) => {
    const properties = readDataProperties(item, `${label} item`)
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

const renderTemplateHtml = (
  id: TelegramRichMessageTemplateId,
  values: unknown,
  state: RenderState,
): string => {
  const properties = readDataProperties(values, `${id} values`)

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
      const items = readStringArray(
        properties.get("items"),
        state,
        "Unordered list items",
      )
      return `<ul>${items.map((item) => `<li>${escapeHtmlText(item)}</li>`).join("")}</ul>`
    }
    case "ordered-list": {
      assertShape(
        properties,
        ["items", "reversed", "start", "type"],
        ["items"],
        "Ordered list values",
      )
      const items = readStringArray(
        properties.get("items"),
        state,
        "Ordered list items",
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
      return `<ol${attributes}>${items
        .map((item) => `<li>${escapeHtmlText(item)}</li>`)
        .join("")}</ol>`
    }
    case "checklist": {
      assertShape(properties, ["items"], ["items"], "Checklist values")
      const items = readDenseArray(properties.get("items"), "Checklist items")
      return `<ul>${items
        .map((item) => {
          const itemProperties = readDataProperties(item, "Checklist item")
          assertShape(
            itemProperties,
            ["checked", "text"],
            ["checked", "text"],
            "Checklist item",
          )
          const checked = itemProperties.get("checked")
          if (typeof checked !== "boolean") {
            throw new TypeError("Checklist item checked must be boolean")
          }
          const text = readString(
            itemProperties,
            "text",
            state,
            "Checklist item",
          )
          return `<li><input type="checkbox"${checked ? " checked" : ""}>${escapeHtmlText(text)}</li>`
        })
        .join("")}</ul>`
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
        readString(properties, "summary", state, "Details"),
      )
      const body = escapeHtmlText(
        readString(properties, "body", state, "Details"),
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
      const rows = readDenseArray(properties.get("rows"), "Table rows").map(
        (row) => readStringArray(row, state, "Table row"),
      )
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
      const items = readMediaItems(properties.get("items"), id)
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

export const renderTelegramRichMessageTemplate = (
  id: TelegramRichMessageTemplateId,
  values: TelegramRichMessageTemplateValues[TelegramRichMessageTemplateId],
  options?: RenderOptions,
): RenderedTelegramRichMessageTemplate => {
  const target = readTarget(options, "Render options")
  if (id === "thinking" && target === "final") {
    throw new TypeError("Thinking templates are draft-only")
  }
  if (
    !TELEGRAM_RICH_MESSAGE_TEMPLATE_CATALOG.some(
      (template) => template.id === id,
    )
  ) {
    throw new TypeError(`Unknown Telegram rich message template: ${id}`)
  }
  const html = renderTemplateHtml(id, values, { textCodeUnits: 0 })
  return Object.freeze({ html, isRtl: id === "rtl", target })
}

const nextStableName = (
  source: string,
  prefix: "reference" | "section",
): string => {
  const used = new Set<number>()
  const pattern = new RegExp(
    `(?:name="${prefix}-([1-9][0-9]*)"|href="#${prefix}-([1-9][0-9]*)")`,
    "gu",
  )
  for (const match of source.matchAll(pattern)) {
    const index = Number(match[1] ?? match[2])
    if (Number.isSafeInteger(index)) {
      used.add(index)
    }
  }
  for (let index = 1; index <= used.size + 1; index += 1) {
    if (!used.has(index)) {
      return `${prefix}-${index}`
    }
  }
  throw new RangeError("Unable to allocate a stable anchor name")
}

const valuesWithStableName = (
  source: string,
  id: TelegramRichMessageTemplateId,
  values: TelegramRichMessageTemplateValues[TelegramRichMessageTemplateId],
): TelegramRichMessageTemplateValues[TelegramRichMessageTemplateId] => {
  if (id !== "anchor" && id !== "reference") {
    return values
  }
  const properties = readDataProperties(values, `${id} values`)
  if (id === "anchor") {
    assertShape(properties, ["name"], [], "Anchor values")
    if (properties.has("name")) {
      return values
    }
    return { name: nextStableName(source, "section") }
  }
  assertShape(
    properties,
    ["linkText", "name", "text"],
    ["linkText", "text"],
    "Reference values",
  )
  if (properties.has("name")) {
    return values
  }
  return {
    linkText: properties.get("linkText") as string,
    name: nextStableName(source, "reference"),
    text: properties.get("text") as string,
  }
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

export const insertTelegramRichMessageTemplate = (
  source: string,
  id: TelegramRichMessageTemplateId,
  values: TelegramRichMessageTemplateValues[TelegramRichMessageTemplateId],
  options?: InsertOptions,
): InsertedTelegramRichMessageTemplate => {
  if (typeof source !== "string") {
    throw new TypeError("Template insertion source must be a string")
  }
  if (source.length > TELEGRAM_RICH_MESSAGE_LIMITS.maxSourceCodeUnits) {
    throw new RangeError("Template insertion source length exceeds the limit")
  }

  const target = readTarget(options, "Insert options")
  const optionProperties =
    options === undefined
      ? new Map<string, unknown>()
      : readDataProperties(options, "Insert options")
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

  const resolvedValues = valuesWithStableName(source, id, values)
  const rendered = renderTelegramRichMessageTemplate(id, resolvedValues, {
    target,
  })
  const snippet = rendered.html
  return Object.freeze({
    cursor: from + snippet.length + 2,
    html: `${source.slice(0, from)}${snippet}${source.slice(to)}`,
    isRtl: rendered.isRtl,
    snippet,
    target,
  })
}
