import type {
  TelegramInputRichBlock,
  TelegramRichDraftMessage,
  TelegramRichMessage,
  TelegramRichText,
} from "@chatbotx.io/flow-config"
import {
  telegramRichDraftMessageSchema,
  telegramRichMessageSchema,
} from "@chatbotx.io/flow-config"
import type { ReactNode } from "react"

const BLOCK_HTML_TAGS = new Set([
  "aside",
  "blockquote",
  "br",
  "details",
  "div",
  "figcaption",
  "figure",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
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
])
const HTML_ENTITY = /&(?:amp|gt|lt|quot|#(?:[0-9]{1,7}|x[0-9a-f]{1,6}));/giu
const HTML_TAG_NAME = /^<\/?\s*([a-z][a-z0-9-]*)/iu
const MAX_PREVIEW_TEXT_CODE_UNITS = 65_536
const MAX_PREVIEW_ENTRIES = 2048

const decodeSafeHtmlEntity = (entity: string): string => {
  const normalized = entity.toLowerCase()
  if (normalized === "&amp;") {
    return "&"
  }
  if (normalized === "&gt;") {
    return ">"
  }
  if (normalized === "&lt;") {
    return "<"
  }
  if (normalized === "&quot;") {
    return '"'
  }

  const hexadecimal = normalized.startsWith("&#x")
  const digits = normalized.slice(hexadecimal ? 3 : 2, -1)
  const codePoint = Number.parseInt(digits, hexadecimal ? 16 : 10)
  if (
    !Number.isInteger(codePoint) ||
    codePoint < 1 ||
    codePoint > 0x10_ff_ff ||
    (codePoint >= 0xd8_00 && codePoint <= 0xdf_ff)
  ) {
    return entity
  }
  return String.fromCodePoint(codePoint)
}

const htmlToSafePreviewText = (source: string): string => {
  const bounded = source.slice(0, MAX_PREVIEW_TEXT_CODE_UNITS)
  let output = ""
  let offset = 0
  let entries = 0

  while (offset < bounded.length && entries < MAX_PREVIEW_ENTRIES) {
    entries += 1
    if (bounded[offset] !== "<") {
      const nextTag = bounded.indexOf("<", offset)
      const end = nextTag < 0 ? bounded.length : nextTag
      output += bounded.slice(offset, end)
      offset = end
      continue
    }

    const end = bounded.indexOf(">", offset + 1)
    if (end < 0) {
      output += bounded.slice(offset)
      break
    }
    const token = bounded.slice(offset, end + 1)
    const tag = HTML_TAG_NAME.exec(token)?.[1]?.toLowerCase()
    if (tag && BLOCK_HTML_TAGS.has(tag)) {
      output += "\n"
    }
    offset = end + 1
  }

  return output
    .replace(HTML_ENTITY, decodeSafeHtmlEntity)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX_PREVIEW_TEXT_CODE_UNITS)
}

const flattenRichText = (value: TelegramRichText | undefined): string => {
  if (value === undefined) {
    return ""
  }
  const entries: unknown[] = [value]
  const output: string[] = []
  let work = 0

  while (entries.length > 0 && work < MAX_PREVIEW_ENTRIES) {
    work += 1
    const entry = entries.pop()
    if (typeof entry === "string") {
      output.push(entry)
      continue
    }
    if (Array.isArray(entry)) {
      for (let index = entry.length - 1; index >= 0; index -= 1) {
        entries.push(entry[index])
      }
      continue
    }
    if (!(entry && typeof entry === "object")) {
      continue
    }

    const object = entry as Record<string, unknown>
    if (typeof object.alternative_text === "string") {
      output.push(object.alternative_text)
      continue
    }
    if (typeof object.expression === "string") {
      output.push(object.expression)
      continue
    }
    if (object.text !== undefined) {
      entries.push(object.text)
    }
  }

  return output.join("").slice(0, MAX_PREVIEW_TEXT_CODE_UNITS)
}

type BlockPreview = Readonly<{
  depth: number
  key: string
  text: string
  type: string
}>

const collectBlockPreviews = (
  blocks: readonly TelegramInputRichBlock[],
): readonly BlockPreview[] => {
  const pending = blocks.map((block, index) => ({
    block,
    depth: 0,
    key: String(index),
  }))
  const previews: BlockPreview[] = []

  while (pending.length > 0 && previews.length < MAX_PREVIEW_ENTRIES) {
    const entry = pending.shift()
    if (!entry) {
      break
    }
    const block = entry.block as Record<string, unknown>
    const textParts = ["text", "summary", "credit"]
      .map((key) => flattenRichText(block[key] as TelegramRichText | undefined))
      .filter(Boolean)
    if (typeof block.expression === "string") {
      textParts.push(block.expression)
    }
    previews.push({
      depth: entry.depth,
      key: entry.key,
      text: textParts.join(" — ").slice(0, MAX_PREVIEW_TEXT_CODE_UNITS),
      type: typeof block.type === "string" ? block.type : "unknown",
    })

    const nested = block.blocks
    if (Array.isArray(nested)) {
      nested.forEach((child, index) => {
        pending.push({
          block: child as TelegramInputRichBlock,
          depth: entry.depth + 1,
          key: `${entry.key}.blocks.${index}`,
        })
      })
    }
    const items = block.items
    if (Array.isArray(items)) {
      items.forEach((item, itemIndex) => {
        if (!(item && typeof item === "object")) {
          return
        }
        const itemBlocks = (item as Record<string, unknown>).blocks
        if (!Array.isArray(itemBlocks)) {
          return
        }
        itemBlocks.forEach((child, blockIndex) => {
          pending.push({
            block: child as TelegramInputRichBlock,
            depth: entry.depth + 1,
            key: `${entry.key}.items.${itemIndex}.${blockIndex}`,
          })
        })
      })
    }
  }

  return previews
}

const renderRepresentation = (
  message: TelegramRichMessage | TelegramRichDraftMessage,
  emptyLabel: string,
): ReactNode => {
  if (message.html !== undefined) {
    const text = htmlToSafePreviewText(message.html)
    return text.length > 0 ? (
      <p className="whitespace-pre-wrap break-words">{text}</p>
    ) : (
      <p className="text-muted-foreground">{emptyLabel}</p>
    )
  }
  if (message.markdown !== undefined) {
    return (
      <pre className="whitespace-pre-wrap break-words font-sans">
        {message.markdown}
      </pre>
    )
  }
  if (message.blocks !== undefined) {
    return (
      <div className="space-y-2">
        {collectBlockPreviews(message.blocks).map((block) => (
          <section
            className="rounded-md border p-2"
            key={block.key}
            style={{ marginInlineStart: `${Math.min(block.depth, 16)}rem` }}
          >
            <code className="text-muted-foreground text-xs">{block.type}</code>
            {block.text.length > 0 ? (
              <p className="whitespace-pre-wrap break-words">{block.text}</p>
            ) : null}
          </section>
        ))}
      </div>
    )
  }
  return <p className="text-muted-foreground">{emptyLabel}</p>
}

export type TelegramRichMessagePreviewProps = Readonly<{
  emptyLabel: string
  label: string
  message: TelegramRichDraftMessage | TelegramRichMessage
  target: "draft" | "final"
}>

export const TelegramRichMessagePreview = ({
  emptyLabel,
  label,
  message,
  target,
}: TelegramRichMessagePreviewProps) => {
  const parsed = (
    target === "draft"
      ? telegramRichDraftMessageSchema
      : telegramRichMessageSchema
  ).safeParse(message)

  if (!parsed.success) {
    return (
      <section
        aria-label={label}
        className="rounded-md border bg-muted/30 p-3"
        dir="auto"
      >
        <p className="text-muted-foreground">{emptyLabel}</p>
      </section>
    )
  }

  const canonical = parsed.data
  return (
    <section
      aria-label={label}
      className="space-y-3 rounded-md border bg-muted/30 p-3"
      dir={canonical.isRtl ? "rtl" : "auto"}
    >
      {renderRepresentation(canonical, emptyLabel)}
      {canonical.media && canonical.media.length > 0 ? (
        <ul className="space-y-1 border-t pt-2">
          {canonical.media.map((entry) => (
            <li className="flex flex-wrap gap-2 text-xs" key={entry.id}>
              <code>{entry.id}</code>
              <span>{entry.media.type}</span>
              <span className="break-all">{entry.media.media}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
