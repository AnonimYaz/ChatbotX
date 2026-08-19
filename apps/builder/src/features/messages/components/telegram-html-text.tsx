"use client"

import { Fragment, type ReactNode } from "react"
import { getSafeTelegramHref, TelegramSpoiler } from "./telegram-entity-text"

type TelegramHtmlTag =
  | "blockquote"
  | "code"
  | "customEmoji"
  | "details"
  | "italic"
  | "link"
  | "pre"
  | "spoiler"
  | "strike"
  | "strong"
  | "time"
  | "underline"

type TelegramHtmlElement = {
  children: TelegramHtmlNode[]
  customEmojiId?: string
  dateTimeFormat?: string
  href?: string
  language?: string
  tag: TelegramHtmlTag
  unixTime?: number
}

export type TelegramHtmlNode = string | TelegramHtmlElement

type ParsedAttribute = string | true

const MAX_TELEGRAM_HTML_CODE_UNITS = 100_000
const MAX_TELEGRAM_HTML_DEPTH = 64
const MAX_TELEGRAM_HTML_NODES = 10_000
const CUSTOM_EMOJI_ID_PATTERN = /^\d{1,64}$/
const LANGUAGE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_+.-]{0,63}$/
const DATE_TIME_FORMAT_PATTERN = /^[A-Za-z0-9_:+,./ -]{1,64}$/
const UNIX_TIME_PATTERN = /^\d{1,16}$/
const CLOSING_TAG_PATTERN = /^\/([a-z-]+)$/
const OPENING_TAG_PATTERN = /^([a-z-]+)(?:\s+([\s\S]+))?$/
const HTML_ENTITY_PATTERN = /&(#\d+|#x[\dA-Fa-f]+|amp|gt|lt|quot);/g
const ATTRIBUTE_PATTERN = /^([a-z-]+)(?:=(['"])([\s\S]*?)\2)?(?:\s+|$)/

const decodeHtmlText = (value: string): string | undefined => {
  let invalid = false
  const decoded = value.replace(
    HTML_ENTITY_PATTERN,
    (match, entity: string) => {
      switch (entity) {
        case "amp":
          return "&"

        case "gt":
          return ">"
        case "lt":
          return "<"
        case "quot":
          return '"'
        default: {
          const hexadecimal = entity.startsWith("#x")
          const codePoint = Number.parseInt(
            entity.slice(hexadecimal ? 2 : 1),
            hexadecimal ? 16 : 10,
          )
          if (
            !Number.isInteger(codePoint) ||
            codePoint < 0 ||
            codePoint > 0x10_ff_ff ||
            (codePoint >= 0xd8_00 && codePoint <= 0xdf_ff)
          ) {
            invalid = true
            return match
          }
          return String.fromCodePoint(codePoint)
        }
      }
    },
  )
  if (invalid) {
    return
  }
  const withoutEncodedEntities = value.replace(HTML_ENTITY_PATTERN, "")
  return withoutEncodedEntities.includes("&") || value.includes(">")
    ? undefined
    : decoded
}

const parseAttributes = (
  source: string,
): Map<string, ParsedAttribute> | undefined => {
  const attributes = new Map<string, ParsedAttribute>()
  let remaining = source.trim()
  while (remaining.length > 0) {
    const match = ATTRIBUTE_PATTERN.exec(remaining)
    if (!match?.[1] || attributes.has(match[1])) {
      return
    }
    const value = match[3] === undefined ? true : decodeHtmlText(match[3])
    if (value === undefined) {
      return
    }
    attributes.set(match[1], value)
    remaining = remaining.slice(match[0].length)
  }
  return attributes
}

const hasOnlyAttributes = (
  attributes: ReadonlyMap<string, ParsedAttribute>,
  names: readonly string[],
): boolean =>
  attributes.size === names.length &&
  names.every((name) => attributes.has(name))

const parseOpeningElement = (
  rawTag: string,
  rawAttributes: string,
): TelegramHtmlElement | undefined => {
  const attributes = parseAttributes(rawAttributes)
  if (!attributes) {
    return
  }
  const noAttributes = attributes.size === 0
  switch (rawTag) {
    case "b":
    case "strong":
      return noAttributes ? { children: [], tag: "strong" } : undefined
    case "i":
    case "em":
      return noAttributes ? { children: [], tag: "italic" } : undefined
    case "u":
    case "ins":
      return noAttributes ? { children: [], tag: "underline" } : undefined
    case "s":
    case "strike":
    case "del":
      return noAttributes ? { children: [], tag: "strike" } : undefined
    case "tg-spoiler":
      return noAttributes ? { children: [], tag: "spoiler" } : undefined
    case "span":
      return hasOnlyAttributes(attributes, ["class"]) &&
        attributes.get("class") === "tg-spoiler"
        ? { children: [], tag: "spoiler" }
        : undefined
    case "a": {
      if (!hasOnlyAttributes(attributes, ["href"])) {
        return
      }
      const href = getSafeTelegramHref(attributes.get("href"))
      return href ? { children: [], href, tag: "link" } : undefined
    }
    case "code": {
      if (noAttributes) {
        return { children: [], tag: "code" }
      }
      const className = attributes.get("class")
      const language =
        typeof className === "string" && className.startsWith("language-")
          ? className.slice("language-".length)
          : undefined
      return hasOnlyAttributes(attributes, ["class"]) &&
        language &&
        LANGUAGE_PATTERN.test(language)
        ? { children: [], language, tag: "code" }
        : undefined
    }
    case "pre":
      return noAttributes ? { children: [], tag: "pre" } : undefined
    case "blockquote":
      if (noAttributes) {
        return { children: [], tag: "blockquote" }
      }
      return hasOnlyAttributes(attributes, ["expandable"]) &&
        attributes.get("expandable") === true
        ? { children: [], tag: "details" }
        : undefined
    case "tg-emoji": {
      const emojiId = attributes.get("emoji-id")
      return hasOnlyAttributes(attributes, ["emoji-id"]) &&
        typeof emojiId === "string" &&
        CUSTOM_EMOJI_ID_PATTERN.test(emojiId)
        ? { children: [], customEmojiId: emojiId, tag: "customEmoji" }
        : undefined
    }
    case "tg-time": {
      const rawUnixTime = attributes.get("unix")
      const dateTimeFormat = attributes.get("format")
      const unixTime =
        typeof rawUnixTime === "string" && UNIX_TIME_PATTERN.test(rawUnixTime)
          ? Number(rawUnixTime)
          : Number.NaN
      const instant = new Date(unixTime * 1000)
      const hasValidAttributes =
        attributes.has("unix") &&
        (attributes.size === 1 ||
          (attributes.size === 2 && attributes.has("format")))
      return hasValidAttributes &&
        Number.isSafeInteger(unixTime) &&
        !Number.isNaN(instant.getTime()) &&
        (dateTimeFormat === undefined ||
          (typeof dateTimeFormat === "string" &&
            DATE_TIME_FORMAT_PATTERN.test(dateTimeFormat)))
        ? { children: [], dateTimeFormat, tag: "time", unixTime }
        : undefined
    }
    default:
      return
  }
}

const closingMatches = (rawTag: string, tag: TelegramHtmlTag): boolean => {
  switch (rawTag) {
    case "b":
    case "strong":
      return tag === "strong"
    case "i":
    case "em":
      return tag === "italic"
    case "u":
    case "ins":
      return tag === "underline"
    case "s":
    case "strike":
    case "del":
      return tag === "strike"
    case "tg-spoiler":
    case "span":
      return tag === "spoiler"
    case "a":
      return tag === "link"
    case "code":
      return tag === "code"
    case "pre":
      return tag === "pre"
    case "blockquote":
      return tag === "blockquote" || tag === "details"
    case "tg-emoji":
      return tag === "customEmoji"
    case "tg-time":
      return tag === "time"
    default:
      return false
  }
}

export const parseTelegramHtml = (
  source: unknown,
): TelegramHtmlNode[] | undefined => {
  if (
    typeof source !== "string" ||
    source.length === 0 ||
    source.length > MAX_TELEGRAM_HTML_CODE_UNITS
  ) {
    return
  }

  const roots: TelegramHtmlNode[] = []
  const stack: TelegramHtmlElement[] = []
  const append = (node: TelegramHtmlNode): void => {
    const parent = stack.at(-1)
    const destination = parent ? parent.children : roots
    destination.push(node)
  }
  let cursor = 0
  let nodes = 0

  while (cursor < source.length) {
    if (source[cursor] !== "<") {
      const nextTag = source.indexOf("<", cursor)
      const end = nextTag === -1 ? source.length : nextTag
      const text = decodeHtmlText(source.slice(cursor, end))
      if (text === undefined) {
        return
      }
      if (text.length > 0) {
        append(text)
        nodes += 1
      }
      cursor = end
      continue
    }

    const close = source.indexOf(">", cursor + 1)
    if (close === -1) {
      return
    }
    const token = source.slice(cursor + 1, close)
    const closing = CLOSING_TAG_PATTERN.exec(token)
    if (closing?.[1]) {
      const current = stack.pop()
      if (!(current && closingMatches(closing[1], current.tag))) {
        return
      }
      cursor = close + 1
      continue
    }

    const opening = OPENING_TAG_PATTERN.exec(token)
    if (!opening?.[1]) {
      return
    }
    const element = parseOpeningElement(opening[1], opening[2] ?? "")
    if (
      !element ||
      (element.tag === "code" &&
        element.language !== undefined &&
        stack.at(-1)?.tag !== "pre") ||
      stack.length >= MAX_TELEGRAM_HTML_DEPTH ||
      nodes >= MAX_TELEGRAM_HTML_NODES
    ) {
      return
    }
    append(element)
    stack.push(element)
    nodes += 1
    cursor = close + 1
  }

  return stack.length === 0 ? roots : undefined
}

const renderNodes = (
  nodes: readonly TelegramHtmlNode[],
  prefix: string,
): ReactNode =>
  nodes.map((node, index) => {
    const key = `${prefix}-${index}`
    if (typeof node === "string") {
      return <Fragment key={key}>{node}</Fragment>
    }
    const children = renderNodes(node.children, key)
    switch (node.tag) {
      case "strong":
        return <strong key={key}>{children}</strong>
      case "italic":
        return <em key={key}>{children}</em>
      case "underline":
        return <u key={key}>{children}</u>
      case "strike":
        return <s key={key}>{children}</s>
      case "spoiler":
        return <TelegramSpoiler key={key}>{children}</TelegramSpoiler>
      case "link": {
        const isWeb =
          node.href?.startsWith("http://") || node.href?.startsWith("https://")
        return (
          <a
            className="underline underline-offset-2"
            href={node.href}
            key={key}
            rel={isWeb ? "noopener noreferrer" : undefined}
            target={isWeb ? "_blank" : undefined}
          >
            {children}
          </a>
        )
      }
      case "code":
        return (
          <code data-language={node.language} key={key}>
            {children}
          </code>
        )
      case "pre":
        return (
          <pre className="overflow-x-auto rounded bg-muted p-2" key={key}>
            {children}
          </pre>
        )
      case "blockquote":
        return (
          <blockquote className="border-s-2 ps-2" key={key}>
            {children}
          </blockquote>
        )
      case "details":
        return (
          <details key={key}>
            <summary>{children}</summary>
          </details>
        )
      case "customEmoji":
        return (
          <span data-telegram-custom-emoji-id={node.customEmojiId} key={key}>
            {children}
          </span>
        )
      case "time": {
        const date = new Date((node.unixTime ?? Number.NaN) * 1000)
        return (
          <time
            data-telegram-date-time-format={node.dateTimeFormat}
            dateTime={date.toISOString()}
            key={key}
          >
            {children}
          </time>
        )
      }
      default:
        return null
    }
  })

export const TelegramHtmlText = (props: {
  nodes: readonly TelegramHtmlNode[]
}) => <>{renderNodes(props.nodes, "telegram-html")}</>
