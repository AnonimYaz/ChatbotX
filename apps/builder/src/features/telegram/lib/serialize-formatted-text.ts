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
  activeObjects: WeakSet<object>
  nodeCount: number
  textCodeUnits: number
}

type DataProperties = ReadonlyMap<string, unknown>

const MAX_SIGNED_64_BIT_INTEGER = 9_223_372_036_854_775_807n
const MAX_MARKS_PER_TEXT_NODE = 32
const MAX_URL_CODE_UNITS = 2048
const ARRAY_INDEX = /^(?:0|[1-9][0-9]*)$/u
const PERCENT_ENCODED_CONTROL_CHARACTER = /%(?:0[0-9a-f]|1[0-9a-f]|7f)/iu
const TELEGRAM_TIME_FORMAT = /^(?:r|w?D?T?)$/u
const PREFORMATTED_LANGUAGE = /^[A-Za-z0-9][A-Za-z0-9_+#.-]{0,31}$/u
const CANONICAL_POSITIVE_INTEGER = /^[1-9][0-9]*$/u
const TELEGRAM_USER_LINK = /^tg:\/\/user\?id=([1-9][0-9]*)$/u
const MAILBOX =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/u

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

const assertExactProperties = (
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
  maxLength: number,
): readonly unknown[] => {
  if (
    !Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Array.prototype
  ) {
    throw new TypeError(`${label} must be a dense array`)
  }
  if (value.length > maxLength) {
    throw new RangeError(`${label} exceeds the allowed work limit`)
  }

  const result: unknown[] = []
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === "symbol") {
      throw new TypeError(`${label} must not contain symbol properties`)
    }
    if (key === "length") {
      continue
    }
    if (!ARRAY_INDEX.test(key)) {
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
): readonly unknown[] => {
  if (!properties.has("content")) {
    return []
  }
  return readDenseArray(
    properties.get("content"),
    `${label} content`,
    TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes,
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
    !CANONICAL_POSITIVE_INTEGER.test(value) ||
    BigInt(value) > MAX_SIGNED_64_BIT_INTEGER
  ) {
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

  if (value.startsWith("mailto:")) {
    const mailbox = value.slice("mailto:".length)
    if (!MAILBOX.test(mailbox)) {
      throw new TypeError("Mail link target must contain a valid address")
    }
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

const serializeMark = (value: unknown, innerHtml: string): string => {
  const properties = readDataProperties(value, "Telegram formatting mark")
  const type = requiredString(properties, "type", "Telegram formatting mark")

  switch (type) {
    case "bold":
      assertExactProperties(properties, ["type"], ["type"], "Bold mark")
      return `<b>${innerHtml}</b>`
    case "italic":
      assertExactProperties(properties, ["type"], ["type"], "Italic mark")
      return `<i>${innerHtml}</i>`
    case "underline":
      assertExactProperties(properties, ["type"], ["type"], "Underline mark")
      return `<u>${innerHtml}</u>`
    case "strike":
      assertExactProperties(properties, ["type"], ["type"], "Strike mark")
      return `<s>${innerHtml}</s>`
    case "spoiler":
      assertExactProperties(properties, ["type"], ["type"], "Spoiler mark")
      return `<tg-spoiler>${innerHtml}</tg-spoiler>`
    case "code":
      assertExactProperties(properties, ["type"], ["type"], "Code mark")
      return `<code>${innerHtml}</code>`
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
      )
      assertExactProperties(attrs, ["href"], ["href"], "Link mark attrs")
      const href = assertSafeLinkTarget(attrs.get("href"))
      return `<a href="${escapeHtmlAttribute(href)}">${innerHtml}</a>`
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
      )
      assertExactProperties(attrs, ["userId"], ["userId"], "Text mention attrs")
      const userId = assertCanonicalSigned64BitId(
        attrs.get("userId"),
        "Telegram user ID",
      )
      return `<a href="tg://user?id=${userId}">${innerHtml}</a>`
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
      return `<tg-emoji emoji-id="${emojiId}">${innerHtml}</tg-emoji>`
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
      )
      const { format, unix } = assertLocalizedTime(
        attrs,
        "Localized time attrs",
      )
      return `<tg-time unix="${unix}" format="${format}">${innerHtml}</tg-time>`
    }
    default:
      throw new TypeError(`Unsupported Telegram formatting mark: ${type}`)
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
    )
    for (let index = marks.length - 1; index >= 0; index -= 1) {
      html = serializeMark(marks[index], html)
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

const serializeNode = (
  value: unknown,
  depth: number,
  state: SerializationState,
  context: "block" | "document" | "inline",
): SerializedFragment => {
  if (depth > TELEGRAM_FORMATTED_TEXT_LIMITS.maxDepth) {
    throw new RangeError(
      "Formatted text nesting depth exceeds the allowed limit",
    )
  }
  if (typeof value !== "object" || value === null) {
    throw new TypeError("Formatted text node must be a plain object")
  }
  if (state.activeObjects.has(value)) {
    throw new TypeError("Formatted text contains a circular value")
  }

  state.nodeCount += 1
  if (state.nodeCount > TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes) {
    throw new RangeError("Formatted text node work exceeds the allowed limit")
  }

  state.activeObjects.add(value)
  try {
    const properties = readDataProperties(value, "Formatted text node")
    const type = requiredString(properties, "type", "Formatted text node")

    if (type === "doc") {
      if (context !== "document") {
        throw new TypeError("Document node is only allowed at the root")
      }
      assertExactProperties(
        properties,
        ["content", "type"],
        ["type"],
        "Document node",
      )
      const children = optionalContent(properties, "Document node").map(
        (child) => serializeNode(child, depth + 1, state, "block"),
      )
      return {
        html: children.map(({ html }) => html).join("\n"),
        plainText: children.map(({ plainText }) => plainText).join("\n"),
      }
    }

    if (type === "paragraph") {
      if (context !== "block") {
        throw new TypeError("Paragraph node is only allowed in block content")
      }
      assertExactProperties(
        properties,
        ["content", "type"],
        ["type"],
        "Paragraph node",
      )
      const children = optionalContent(properties, "Paragraph node").map(
        (child) => serializeNode(child, depth + 1, state, "inline"),
      )
      return {
        html: children.map(({ html }) => html).join(""),
        plainText: children.map(({ plainText }) => plainText).join(""),
      }
    }

    if (type === "text") {
      if (context !== "inline") {
        throw new TypeError("Text node is only allowed in inline content")
      }
      return serializeTextNode(properties, state)
    }

    if (type === "hardBreak") {
      if (context !== "inline") {
        throw new TypeError("Hard break node is only allowed in inline content")
      }
      assertExactProperties(properties, ["type"], ["type"], "Hard break node")
      return { html: "\n", plainText: "\n" }
    }

    if (type === "customEmoji") {
      if (context !== "inline") {
        throw new TypeError(
          "Custom emoji node is only allowed in inline content",
        )
      }
      return serializeCustomEmojiNode(properties, state)
    }

    if (type === "localizedTime") {
      if (context !== "inline") {
        throw new TypeError(
          "Localized time node is only allowed in inline content",
        )
      }
      return serializeLocalizedTimeNode(properties, state)
    }

    if (type === "codeBlock") {
      if (context !== "block") {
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
        )
        assertExactProperties(attrs, ["language"], [], "Code block attrs")
        if (attrs.has("language")) {
          const candidate = requiredString(
            attrs,
            "language",
            "Code block attrs",
          )
          if (!PREFORMATTED_LANGUAGE.test(candidate)) {
            throw new TypeError("Preformatted language is invalid")
          }
          language = candidate
        }
      }
      const content = optionalContent(properties, "Code block node")
      let plainText = ""
      for (const child of content) {
        const childProperties = readDataProperties(
          child,
          "Code block text node",
        )
        assertExactProperties(
          childProperties,
          ["text", "type"],
          ["text", "type"],
          "Code block text node",
        )
        if (
          requiredString(childProperties, "type", "Code block text node") !==
          "text"
        ) {
          throw new TypeError("Code block content must contain text nodes")
        }
        const text = requiredString(
          childProperties,
          "text",
          "Code block text node",
        )
        state.nodeCount += 1
        if (state.nodeCount > TELEGRAM_FORMATTED_TEXT_LIMITS.maxNodes) {
          throw new RangeError(
            "Formatted text node work exceeds the allowed limit",
          )
        }
        addTextWork(text, state)
        plainText += text
      }
      const escaped = escapeHtmlText(plainText)
      return {
        html: language
          ? `<pre><code class="language-${language}">${escaped}</code></pre>`
          : `<pre>${escaped}</pre>`,
        plainText,
      }
    }

    if (type === "blockquote") {
      if (context !== "block") {
        throw new TypeError("Blockquote node is only allowed in block content")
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
        )
        assertExactProperties(attrs, ["expandable"], [], "Blockquote attrs")
        if (attrs.has("expandable")) {
          if (typeof attrs.get("expandable") !== "boolean") {
            throw new TypeError("Blockquote expandable attr must be boolean")
          }
          expandable = attrs.get("expandable") === true
        }
      }
      const children = optionalContent(properties, "Blockquote node").map(
        (child) => serializeNode(child, depth + 1, state, "block"),
      )
      const html = children.map((child) => child.html).join("\n")
      const plainText = children.map((child) => child.plainText).join("\n")
      return {
        html: expandable
          ? `<blockquote expandable>${html}</blockquote>`
          : `<blockquote>${html}</blockquote>`,
        plainText,
      }
    }

    throw new TypeError(`Unsupported formatted text node: ${type}`)
  } finally {
    state.activeObjects.delete(value)
  }
}

export const serializeFormattedText = (
  document: unknown,
): SerializedTelegramFormattedText => {
  const state: SerializationState = {
    activeObjects: new WeakSet<object>(),
    nodeCount: 0,
    textCodeUnits: 0,
  }
  const serialized = serializeNode(document, 0, state, "document")
  return Object.freeze(serialized)
}
