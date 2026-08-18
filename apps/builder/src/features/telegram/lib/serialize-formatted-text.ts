export const TELEGRAM_FORMATTED_TEXT_LIMITS = Object.freeze({
  maxDepth: 32,
  maxNodes: 4096,
  maxTextCodeUnits: 65_536,
})

export type SerializedTelegramFormattedText = Readonly<{
  html: string
  plainText: string
}>

type SerializedFragment = {
  html: string
  plainText: string
}

type SerializationState = {
  nodeCount: number
  ownKeyCount: number
  pendingNodeCount: number
  seenObjects: WeakSet<object>
  textCodeUnits: number
}

type DataProperties = ReadonlyMap<string, unknown>

type ParsedMark = Readonly<{
  closeTag: string
  kind: "anchor" | "code" | "other"
  openTag: string
}>

type SerializationContext =
  | "block"
  | "blockquote"
  | "code"
  | "document"
  | "inline"

type FragmentAssembly = Readonly<{
  childCount: number
  kind: "blockquote" | "codeBlock" | "container"
  option?: boolean | string
  separator: string
}>

type SerializationWork =
  | Readonly<{
      context: SerializationContext
      depth: number
      kind: "node"
      value: unknown
    }>
  | Readonly<{
      assembly: FragmentAssembly
      kind: "assemble"
    }>

const MAX_SIGNED_64_BIT_INTEGER = 9_223_372_036_854_775_807n
const MAX_SIGNED_64_BIT_INTEGER_DIGITS = 19
const MAX_MARKS_PER_TEXT_NODE = 32
const MAX_ARRAY_INDEX_DIGITS = 10
const MAX_PROPERTY_NAME_CODE_UNITS = 64
const MAX_URL_CODE_UNITS = 2048
const MAX_OWN_KEY_WORK =
  TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes * (MAX_MARKS_PER_TEXT_NODE * 6 + 32)
const MAX_ARRAY_INDEX = 4_294_967_294
const ARRAY_INDEX = /^(?:0|[1-9][0-9]{0,9})$/u
const PERCENT_ENCODED_CONTROL_CHARACTER = /%(?:0[0-9a-f]|1[0-9a-f]|7f)/iu
const TELEGRAM_TIME_FORMAT = /^(?:r|w?D?T?)$/u
const PREFORMATTED_LANGUAGE = /^[A-Za-z0-9][A-Za-z0-9_+#.-]{0,31}$/u
const CANONICAL_POSITIVE_INTEGER = /^[1-9][0-9]*$/u
const TELEGRAM_USER_LINK = /^tg:\/\/user\?id=([1-9][0-9]*)$/u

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

const failUnsafeInspection = (label: string): never => {
  throw new TypeError(`${label} could not be inspected as safe data`)
}

const readArrayBrand = (value: object, label: string): boolean => {
  try {
    return Array.isArray(value)
  } catch {
    return failUnsafeInspection(label)
  }
}

const claimSourceObject = (value: object, state: SerializationState): void => {
  if (state.seenObjects.has(value)) {
    throw new TypeError(
      "Formatted text contains a circular or repeated object identity",
    )
  }
  state.seenObjects.add(value)
}

const readOwnKeys = (
  value: object,
  label: string,
  maxKeys: number,
  state: SerializationState,
): readonly (string | symbol)[] => {
  claimSourceObject(value, state)

  let keys: readonly (string | symbol)[]
  try {
    keys = Reflect.ownKeys(value)
  } catch {
    return failUnsafeInspection(label)
  }

  if (keys.length > maxKeys) {
    throw new RangeError(`${label} own-property work exceeds the allowed limit`)
  }
  if (state.ownKeyCount > MAX_OWN_KEY_WORK - keys.length) {
    throw new RangeError(
      "Formatted text own-property work exceeds the allowed limit",
    )
  }
  state.ownKeyCount += keys.length
  return keys
}

const readPrototype = (value: object, label: string): object | null => {
  try {
    return Object.getPrototypeOf(value)
  } catch {
    return failUnsafeInspection(label)
  }
}

const readOwnDescriptor = (
  value: object,
  key: PropertyKey,
  label: string,
): PropertyDescriptor => {
  let descriptor: PropertyDescriptor | undefined
  try {
    descriptor = Object.getOwnPropertyDescriptor(value, key)
  } catch {
    return failUnsafeInspection(label)
  }
  if (!descriptor) {
    return failUnsafeInspection(label)
  }
  return descriptor
}

const canonicalObjectKeys = (
  keys: readonly (string | symbol)[],
  label: string,
): readonly string[] => {
  const result: string[] = []
  for (const key of keys) {
    if (typeof key === "symbol") {
      throw new TypeError(`${label} must not contain symbol properties`)
    }
    if (key.length > MAX_PROPERTY_NAME_CODE_UNITS) {
      throw new TypeError(`${label} contains an invalid property name`)
    }
    result.push(key)
  }
  return result
}

const readDataProperties = (
  value: unknown,
  label: string,
  state: SerializationState,
): DataProperties => {
  if (typeof value !== "object" || value === null) {
    throw new TypeError(`${label} must be a plain data object`)
  }

  const keys = readOwnKeys(
    value,
    label,
    TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes,
    state,
  )
  if (
    readArrayBrand(value, label) ||
    readPrototype(value, label) !== Object.prototype
  ) {
    throw new TypeError(`${label} must be a plain data object`)
  }
  const canonicalKeys = canonicalObjectKeys(keys, label)

  const properties = new Map<string, unknown>()
  for (const key of canonicalKeys) {
    const descriptor = readOwnDescriptor(value, key, label)
    if (!("value" in descriptor && descriptor.enumerable)) {
      throw new TypeError(
        `${label} properties must be enumerable data properties`,
      )
    }
    properties.set(key, descriptor.value)
  }
  return properties
}

const assertExactProperties = (
  properties: DataProperties,
  allowed: readonly string[],
  required: readonly string[],
  label: string,
): void => {
  const allowedSet = new Set(allowed)
  for (const key of properties.keys()) {
    if (!allowedSet.has(key)) {
      throw new TypeError(`${label} contains an unsupported property`)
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
  maxLength: number,
  state: SerializationState,
  remainingLengthAllowance = maxLength,
  allowanceErrorMessage = `${label} exceeds the allowed work limit`,
): readonly unknown[] => {
  if (typeof value !== "object" || value === null) {
    throw new TypeError(`${label} must be a dense array`)
  }

  const keys = readOwnKeys(value, label, maxLength + 1, state)
  if (!readArrayBrand(value, label)) {
    throw new TypeError(`${label} must be a dense array`)
  }

  if (keys.length > remainingLengthAllowance + 1) {
    throw new RangeError(allowanceErrorMessage)
  }
  if (readPrototype(value, label) !== Array.prototype) {
    throw new TypeError(`${label} must be a dense array`)
  }

  const lengthDescriptor = readOwnDescriptor(value, "length", label)
  if (
    !("value" in lengthDescriptor) ||
    lengthDescriptor.enumerable ||
    typeof lengthDescriptor.value !== "number" ||
    !Number.isSafeInteger(lengthDescriptor.value) ||
    lengthDescriptor.value < 0
  ) {
    throw new TypeError(`${label} must contain a canonical length property`)
  }
  const length = lengthDescriptor.value
  if (length > maxLength) {
    throw new RangeError(`${label} exceeds the allowed work limit`)
  }
  if (length > remainingLengthAllowance) {
    throw new RangeError(allowanceErrorMessage)
  }
  if (keys.length !== length + 1) {
    throw new TypeError(`${label} must only contain dense array entries`)
  }

  const result = new Array<unknown>(length)
  for (const key of keys) {
    if (typeof key === "symbol") {
      throw new TypeError(`${label} must not contain symbol properties`)
    }
    if (key === "length") {
      continue
    }
    if (
      key.length > MAX_ARRAY_INDEX_DIGITS ||
      !ARRAY_INDEX.test(key) ||
      Number(key) > MAX_ARRAY_INDEX
    ) {
      throw new TypeError(`${label} must only contain dense array entries`)
    }

    const index = Number(key)
    if (index >= length) {
      throw new TypeError(`${label} must be a dense array of data values`)
    }
    const descriptor = readOwnDescriptor(value, key, label)
    if (!("value" in descriptor && descriptor.enumerable)) {
      throw new TypeError(`${label} must be a dense array of data values`)
    }
    result[index] = descriptor.value
  }
  return Object.freeze(result)
}

const requiredString = (
  properties: DataProperties,
  key: string,
  label: string,
): string => {
  const value = properties.get(key)
  if (typeof value !== "string") {
    throw new TypeError(`${label} ${key} must be a string`)
  }
  return value
}

const optionalContent = (
  properties: DataProperties,
  label: string,
  state: SerializationState,
): readonly unknown[] => {
  if (!properties.has("content")) {
    return []
  }
  return readDenseArray(
    properties.get("content"),
    `${label} content`,
    TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes,
    state,
    TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes -
      state.nodeCount -
      state.pendingNodeCount,
    "Formatted text node work exceeds the allowed limit",
  )
}

const addTextWork = (text: string, state: SerializationState): void => {
  state.textCodeUnits += text.length
  if (state.textCodeUnits > TELEGRAM_FORMATTED_TEXT_LIMITS.maxTextCodeUnits) {
    throw new RangeError(
      "Formatted text length exceeds the cumulative text work limit",
    )
  }
}

const assertCanonicalSigned64BitId = (
  value: unknown,
  label: string,
): string => {
  if (
    typeof value !== "string" ||
    value.length > MAX_SIGNED_64_BIT_INTEGER_DIGITS ||
    !CANONICAL_POSITIVE_INTEGER.test(value)
  ) {
    throw new TypeError(`${label} must be a canonical positive 64-bit ID`)
  }

  let parsed: bigint
  try {
    parsed = BigInt(value)
  } catch {
    throw new TypeError(`${label} must be a canonical positive 64-bit ID`)
  }
  if (parsed > MAX_SIGNED_64_BIT_INTEGER) {
    throw new TypeError(`${label} must be a canonical positive 64-bit ID`)
  }
  return value
}

const assertSafeLinkTarget = (value: unknown): string => {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_URL_CODE_UNITS ||
    containsHtmlControlCharacter(value) ||
    PERCENT_ENCODED_CONTROL_CHARACTER.test(value)
  ) {
    throw new TypeError("Link target must be a safe URL")
  }

  if (value.startsWith("tg:")) {
    const match = TELEGRAM_USER_LINK.exec(value)
    if (!match) {
      throw new TypeError("Unsupported Telegram link target")
    }
    assertCanonicalSigned64BitId(match[1], "Telegram user ID")
    return value
  }

  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new TypeError("Link target must be a valid URL")
  }
  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    parsed.hostname.length === 0 ||
    parsed.username.length > 0 ||
    parsed.password.length > 0
  ) {
    throw new TypeError("Link target uses an unsupported or unsafe URL")
  }
  return value
}

const assertLocalizedTime = (
  properties: DataProperties,
  label: string,
): { format: string; unix: number } => {
  assertExactProperties(
    properties,
    ["format", "unix"],
    ["format", "unix"],
    label,
  )
  const format = properties.get("format")
  const unix = properties.get("unix")
  if (
    typeof format !== "string" ||
    format.length === 0 ||
    format.length > 3 ||
    !TELEGRAM_TIME_FORMAT.test(format)
  ) {
    throw new TypeError("Localized time format is invalid")
  }
  if (typeof unix !== "number" || !Number.isSafeInteger(unix) || unix < 0) {
    throw new TypeError(
      "Localized time Unix value must be a non-negative safe integer",
    )
  }
  return { format, unix }
}

const parseMark = (value: unknown, state: SerializationState): ParsedMark => {
  const properties = readDataProperties(
    value,
    "Telegram formatting mark",
    state,
  )
  const type = requiredString(properties, "type", "Telegram formatting mark")

  switch (type) {
    case "bold":
      assertExactProperties(properties, ["type"], ["type"], "Bold mark")
      return { closeTag: "</b>", kind: "other", openTag: "<b>" }
    case "italic":
      assertExactProperties(properties, ["type"], ["type"], "Italic mark")
      return { closeTag: "</i>", kind: "other", openTag: "<i>" }
    case "underline":
      assertExactProperties(properties, ["type"], ["type"], "Underline mark")
      return { closeTag: "</u>", kind: "other", openTag: "<u>" }
    case "strike":
      assertExactProperties(properties, ["type"], ["type"], "Strike mark")
      return { closeTag: "</s>", kind: "other", openTag: "<s>" }
    case "spoiler":
      assertExactProperties(properties, ["type"], ["type"], "Spoiler mark")
      return {
        closeTag: "</tg-spoiler>",
        kind: "other",
        openTag: "<tg-spoiler>",
      }
    case "code":
      assertExactProperties(properties, ["type"], ["type"], "Code mark")
      return { closeTag: "</code>", kind: "code", openTag: "<code>" }
    case "link": {
      assertExactProperties(
        properties,
        ["attrs", "type"],
        ["attrs", "type"],
        "Link mark",
      )
      const attrs = readDataProperties(
        properties.get("attrs"),
        "Link mark attrs",
        state,
      )
      assertExactProperties(attrs, ["href"], ["href"], "Link mark attrs")
      const href = assertSafeLinkTarget(attrs.get("href"))
      return {
        closeTag: "</a>",
        kind: "anchor",
        openTag: `<a href="${escapeHtmlAttribute(href)}">`,
      }
    }
    case "textMention": {
      assertExactProperties(
        properties,
        ["attrs", "type"],
        ["attrs", "type"],
        "Text mention mark",
      )
      const attrs = readDataProperties(
        properties.get("attrs"),
        "Text mention attrs",
        state,
      )
      assertExactProperties(attrs, ["userId"], ["userId"], "Text mention attrs")
      const userId = assertCanonicalSigned64BitId(
        attrs.get("userId"),
        "Telegram user ID",
      )
      return {
        closeTag: "</a>",
        kind: "anchor",
        openTag: `<a href="tg://user?id=${userId}">`,
      }
    }
    case "customEmoji": {
      assertExactProperties(
        properties,
        ["attrs", "type"],
        ["attrs", "type"],
        "Custom emoji mark",
      )
      const attrs = readDataProperties(
        properties.get("attrs"),
        "Custom emoji attrs",
        state,
      )
      assertExactProperties(
        attrs,
        ["emojiId"],
        ["emojiId"],
        "Custom emoji attrs",
      )
      const emojiId = assertCanonicalSigned64BitId(
        attrs.get("emojiId"),
        "Custom emoji ID",
      )
      return {
        closeTag: "</tg-emoji>",
        kind: "other",
        openTag: `<tg-emoji emoji-id="${emojiId}">`,
      }
    }
    case "localizedTime": {
      assertExactProperties(
        properties,
        ["attrs", "type"],
        ["attrs", "type"],
        "Localized time mark",
      )
      const attrs = readDataProperties(
        properties.get("attrs"),
        "Localized time attrs",
        state,
      )
      const { format, unix } = assertLocalizedTime(
        attrs,
        "Localized time attrs",
      )
      return {
        closeTag: "</tg-time>",
        kind: "other",
        openTag: `<tg-time unix="${unix}" format="${format}">`,
      }
    }
    default:
      throw new TypeError("Unsupported Telegram formatting mark")
  }
}

const serializeTextNode = (
  properties: DataProperties,
  state: SerializationState,
): SerializedFragment => {
  assertExactProperties(
    properties,
    ["marks", "text", "type"],
    ["text", "type"],
    "Text node",
  )
  const text = requiredString(properties, "text", "Text node")
  addTextWork(text, state)
  let html = escapeHtmlText(text)

  if (properties.has("marks")) {
    const marks = readDenseArray(
      properties.get("marks"),
      "Text node marks",
      MAX_MARKS_PER_TEXT_NODE,
      state,
    )
    const parsedMarks: ParsedMark[] = []
    for (const mark of marks) {
      parsedMarks.push(parseMark(mark, state))
    }
    let anchorCount = 0
    let hasCode = false
    for (const mark of parsedMarks) {
      if (mark.kind === "anchor") {
        anchorCount += 1
      } else if (mark.kind === "code") {
        hasCode = true
      }
    }
    if (anchorCount > 1) {
      throw new TypeError("Anchor-producing Telegram marks cannot be nested")
    }
    if (hasCode && parsedMarks.length > 1) {
      throw new TypeError(
        "The code mark is not compatible with nested formatting",
      )
    }

    for (let index = parsedMarks.length - 1; index >= 0; index -= 1) {
      const mark = parsedMarks[index]
      html = `${mark.openTag}${html}${mark.closeTag}`
    }
  }

  return { html, plainText: text }
}

const serializeCustomEmojiNode = (
  properties: DataProperties,
  state: SerializationState,
): SerializedFragment => {
  assertExactProperties(
    properties,
    ["attrs", "type"],
    ["attrs", "type"],
    "Custom emoji node",
  )
  const attrs = readDataProperties(
    properties.get("attrs"),
    "Custom emoji node attrs",
    state,
  )
  assertExactProperties(
    attrs,
    ["emojiId", "fallback"],
    ["emojiId", "fallback"],
    "Custom emoji node attrs",
  )
  const emojiId = assertCanonicalSigned64BitId(
    attrs.get("emojiId"),
    "Custom emoji ID",
  )
  const fallback = requiredString(attrs, "fallback", "Custom emoji node attrs")
  addTextWork(fallback, state)
  return {
    html: `<tg-emoji emoji-id="${emojiId}">${escapeHtmlText(fallback)}</tg-emoji>`,
    plainText: fallback,
  }
}

const serializeLocalizedTimeNode = (
  properties: DataProperties,
  state: SerializationState,
): SerializedFragment => {
  assertExactProperties(
    properties,
    ["attrs", "type"],
    ["attrs", "type"],
    "Localized time node",
  )
  const attrs = readDataProperties(
    properties.get("attrs"),
    "Localized time node attrs",
    state,
  )
  assertExactProperties(
    attrs,
    ["fallback", "format", "unix"],
    ["fallback", "format", "unix"],
    "Localized time node attrs",
  )
  const fallback = requiredString(
    attrs,
    "fallback",
    "Localized time node attrs",
  )
  const timeProperties = new Map<string, unknown>([
    ["format", attrs.get("format")],
    ["unix", attrs.get("unix")],
  ])
  const { format, unix } = assertLocalizedTime(
    timeProperties,
    "Localized time node attrs",
  )
  addTextWork(fallback, state)
  return {
    html: `<tg-time unix="${unix}" format="${format}">${escapeHtmlText(fallback)}</tg-time>`,
    plainText: fallback,
  }
}

const assembleFragment = (
  assembly: FragmentAssembly,
  fragments: SerializedFragment[],
): void => {
  const firstChildIndex = fragments.length - assembly.childCount
  if (firstChildIndex < 0) {
    throw new TypeError("Formatted text fragment assembly is invalid")
  }

  let html = ""
  let plainText = ""
  for (let index = firstChildIndex; index < fragments.length; index += 1) {
    if (index > firstChildIndex) {
      html += assembly.separator
      plainText += assembly.separator
    }
    html += fragments[index].html
    plainText += fragments[index].plainText
  }
  fragments.length = firstChildIndex

  if (assembly.kind === "codeBlock") {
    const escaped = escapeHtmlText(plainText)
    html =
      typeof assembly.option === "string"
        ? `<pre><code class="language-${assembly.option}">${escaped}</code></pre>`
        : `<pre>${escaped}</pre>`
  } else if (assembly.kind === "blockquote") {
    html =
      assembly.option === true
        ? `<blockquote expandable>${html}</blockquote>`
        : `<blockquote>${html}</blockquote>`
  }

  fragments.push({ html, plainText })
}

const scheduleChildren = (
  work: SerializationWork[],
  children: readonly unknown[],
  depth: number,
  context: SerializationContext,
  assembly: Omit<FragmentAssembly, "childCount">,
  state: SerializationState,
): void => {
  if (
    state.nodeCount + state.pendingNodeCount >
    TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes - children.length
  ) {
    throw new RangeError("Formatted text node work exceeds the allowed limit")
  }

  const nextWorkLength = work.length + children.length + 1
  if (nextWorkLength > TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes) {
    throw new RangeError(
      "Formatted text traversal work exceeds the allowed limit",
    )
  }

  state.pendingNodeCount += children.length
  work.push({
    assembly: { ...assembly, childCount: children.length },
    kind: "assemble",
  })
  for (let index = children.length - 1; index >= 0; index -= 1) {
    work.push({ context, depth, kind: "node", value: children[index] })
  }
}

const serializeWithWorkStack = (
  document: unknown,
  state: SerializationState,
): SerializedFragment => {
  const work: SerializationWork[] = [
    { context: "document", depth: 0, kind: "node", value: document },
  ]
  const fragments: SerializedFragment[] = []

  while (work.length > 0) {
    const item = work.pop()
    if (!item) {
      throw new TypeError("Formatted text traversal work is invalid")
    }
    if (item.kind === "assemble") {
      assembleFragment(item.assembly, fragments)
      continue
    }

    state.pendingNodeCount -= 1
    if (item.depth > TELEGRAM_FORMATTED_TEXT_LIMITS.maxDepth) {
      throw new RangeError(
        "Formatted text nesting depth exceeds the allowed limit",
      )
    }
    state.nodeCount += 1
    if (state.nodeCount > TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes) {
      throw new RangeError("Formatted text node work exceeds the allowed limit")
    }

    const properties = readDataProperties(
      item.value,
      "Formatted text node",
      state,
    )
    const type = requiredString(properties, "type", "Formatted text node")

    if (item.context === "code") {
      if (type !== "text") {
        throw new TypeError("Code block content must contain text nodes")
      }
      assertExactProperties(
        properties,
        ["text", "type"],
        ["text", "type"],
        "Code block text node",
      )
      const text = requiredString(properties, "text", "Code block text node")
      addTextWork(text, state)
      fragments.push({ html: escapeHtmlText(text), plainText: text })
      continue
    }

    if (type === "doc") {
      if (item.context !== "document") {
        throw new TypeError("Document node is only allowed at the root")
      }
      assertExactProperties(
        properties,
        ["content", "type"],
        ["type"],
        "Document node",
      )
      const children = optionalContent(properties, "Document node", state)
      scheduleChildren(
        work,
        children,
        item.depth + 1,
        "block",
        { kind: "container", separator: "\n" },
        state,
      )
      continue
    }

    if (type === "paragraph") {
      if (item.context !== "block" && item.context !== "blockquote") {
        throw new TypeError("Paragraph node is only allowed in block content")
      }
      assertExactProperties(
        properties,
        ["content", "type"],
        ["type"],
        "Paragraph node",
      )
      const children = optionalContent(properties, "Paragraph node", state)
      scheduleChildren(
        work,
        children,
        item.depth + 1,
        "inline",
        { kind: "container", separator: "" },
        state,
      )
      continue
    }

    if (type === "text") {
      if (item.context !== "inline") {
        throw new TypeError("Text node is only allowed in inline content")
      }
      fragments.push(serializeTextNode(properties, state))
      continue
    }

    if (type === "hardBreak") {
      if (item.context !== "inline") {
        throw new TypeError("Hard break node is only allowed in inline content")
      }
      assertExactProperties(properties, ["type"], ["type"], "Hard break node")
      fragments.push({ html: "\n", plainText: "\n" })
      continue
    }

    if (type === "customEmoji") {
      if (item.context !== "inline") {
        throw new TypeError(
          "Custom emoji node is only allowed in inline content",
        )
      }
      fragments.push(serializeCustomEmojiNode(properties, state))
      continue
    }

    if (type === "localizedTime") {
      if (item.context !== "inline") {
        throw new TypeError(
          "Localized time node is only allowed in inline content",
        )
      }
      fragments.push(serializeLocalizedTimeNode(properties, state))
      continue
    }

    if (type === "codeBlock") {
      if (item.context !== "block" && item.context !== "blockquote") {
        throw new TypeError("Code block node is only allowed in block content")
      }
      assertExactProperties(
        properties,
        ["attrs", "content", "type"],
        ["type"],
        "Code block node",
      )
      let language: string | undefined
      if (properties.has("attrs")) {
        const attrs = readDataProperties(
          properties.get("attrs"),
          "Code block attrs",
          state,
        )
        assertExactProperties(attrs, ["language"], [], "Code block attrs")
        if (attrs.has("language")) {
          const candidate = requiredString(
            attrs,
            "language",
            "Code block attrs",
          )
          if (candidate.length > 32 || !PREFORMATTED_LANGUAGE.test(candidate)) {
            throw new TypeError("Preformatted language is invalid")
          }
          language = candidate
        }
      }
      const children = optionalContent(properties, "Code block node", state)
      scheduleChildren(
        work,
        children,
        item.depth + 1,
        "code",
        { kind: "codeBlock", option: language, separator: "" },
        state,
      )
      continue
    }

    if (type === "blockquote") {
      if (item.context !== "block") {
        throw new TypeError("Blockquote nesting is not allowed")
      }
      assertExactProperties(
        properties,
        ["attrs", "content", "type"],
        ["type"],
        "Blockquote node",
      )
      let expandable = false
      if (properties.has("attrs")) {
        const attrs = readDataProperties(
          properties.get("attrs"),
          "Blockquote attrs",
          state,
        )
        assertExactProperties(attrs, ["expandable"], [], "Blockquote attrs")
        if (attrs.has("expandable")) {
          if (typeof attrs.get("expandable") !== "boolean") {
            throw new TypeError("Blockquote expandable attr must be boolean")
          }
          expandable = attrs.get("expandable") === true
        }
      }
      const children = optionalContent(properties, "Blockquote node", state)
      scheduleChildren(
        work,
        children,
        item.depth + 1,
        "blockquote",
        { kind: "blockquote", option: expandable, separator: "\n" },
        state,
      )
      continue
    }

    throw new TypeError("Unsupported formatted text node")
  }

  if (fragments.length !== 1) {
    throw new TypeError("Formatted text fragment assembly is invalid")
  }
  return fragments[0]
}

export const serializeFormattedText = (
  document: unknown,
): SerializedTelegramFormattedText => {
  const state: SerializationState = {
    nodeCount: 0,
    ownKeyCount: 0,
    pendingNodeCount: 1,
    seenObjects: new WeakSet<object>(),
    textCodeUnits: 0,
  }
  const serialized = serializeWithWorkStack(document, state)
  return Object.freeze(serialized)
}
