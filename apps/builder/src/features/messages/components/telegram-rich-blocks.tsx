"use client"

import {
  TELEGRAM_RICH_MESSAGE_MAX_BLOCKS,
  TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH,
  TELEGRAM_RICH_MESSAGE_MAX_TABLE_COLUMNS,
  TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS,
  type TelegramInputRichBlock,
  telegramInputRichBlockSchema,
} from "@chatbotx.io/flow-config"
import { useTranslations } from "next-intl"
import { Fragment, type ReactNode } from "react"
import { getSafeTelegramHref, TelegramSpoiler } from "./telegram-entity-text"

type TelegramRichBlocksProps = {
  blocks: readonly unknown[]
}

type RichBlock = TelegramInputRichBlock
type RichObject = Record<string, unknown>

const isPlainObject = (value: unknown): value is RichObject =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype

const countCodePointsUpToLimit = (value: string, remaining: number): number => {
  let count = 0
  for (const _character of value) {
    count += 1
    if (count > remaining) {
      return count
    }
  }
  return count
}

const validateRenderBudget = (blocks: readonly unknown[]): boolean => {
  let blockCount = 0
  let textCodePoints = 0
  const blockEntries = blocks.map((block) => ({ block, depth: 1 }))
  const textEntries: {
    value: unknown
    baseDepth: number
    richDepth: number
  }[] = []

  while (blockEntries.length > 0) {
    const entry = blockEntries.pop()
    if (
      !(entry && isPlainObject(entry.block)) ||
      typeof entry.block.type !== "string"
    ) {
      return false
    }
    blockCount += 1
    if (
      blockCount > TELEGRAM_RICH_MESSAGE_MAX_BLOCKS ||
      entry.depth > TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH
    ) {
      return false
    }

    for (const key of ["text", "summary", "credit"] as const) {
      if (entry.block[key] !== undefined) {
        textEntries.push({
          value: entry.block[key],
          baseDepth: entry.depth,
          richDepth: 0,
        })
      }
    }
    if (
      entry.block.type === "mathematical_expression" &&
      typeof entry.block.expression === "string"
    ) {
      textEntries.push({
        value: entry.block.expression,
        baseDepth: entry.depth,
        richDepth: 0,
      })
    }

    const caption = entry.block.caption
    if (isPlainObject(caption)) {
      for (const key of ["text", "credit"] as const) {
        if (caption[key] !== undefined) {
          textEntries.push({
            value: caption[key],
            baseDepth: entry.depth,
            richDepth: 0,
          })
        }
      }
    }

    if (
      ["blockquote", "collage", "details", "slideshow"].includes(
        entry.block.type,
      ) &&
      Array.isArray(entry.block.blocks)
    ) {
      if (
        blockCount + entry.block.blocks.length >
        TELEGRAM_RICH_MESSAGE_MAX_BLOCKS
      ) {
        return false
      }
      for (const block of entry.block.blocks) {
        blockEntries.push({ block, depth: entry.depth + 1 })
      }
    }

    if (entry.block.type === "list" && Array.isArray(entry.block.items)) {
      blockCount += entry.block.items.length
      if (blockCount > TELEGRAM_RICH_MESSAGE_MAX_BLOCKS) {
        return false
      }
      for (const item of entry.block.items) {
        if (!isPlainObject(item)) {
          return false
        }
        if (item.label !== undefined) {
          textEntries.push({
            value: item.label,
            baseDepth: entry.depth,
            richDepth: 0,
          })
        }
        if (Array.isArray(item.blocks)) {
          if (
            blockCount + item.blocks.length >
            TELEGRAM_RICH_MESSAGE_MAX_BLOCKS
          ) {
            return false
          }
          for (const block of item.blocks) {
            blockEntries.push({ block, depth: entry.depth + 1 })
          }
        }
      }
    }

    if (entry.block.type === "table" && Array.isArray(entry.block.cells)) {
      blockCount += entry.block.cells.length
      if (blockCount > TELEGRAM_RICH_MESSAGE_MAX_BLOCKS) {
        return false
      }
      for (const row of entry.block.cells) {
        if (
          !Array.isArray(row) ||
          row.length > TELEGRAM_RICH_MESSAGE_MAX_TABLE_COLUMNS
        ) {
          return false
        }
        for (const cell of row) {
          if (!isPlainObject(cell)) {
            return false
          }
          if (cell.text !== undefined) {
            textEntries.push({
              value: cell.text,
              baseDepth: entry.depth,
              richDepth: 0,
            })
          }
        }
      }
    }
  }

  while (textEntries.length > 0) {
    const entry = textEntries.pop()
    if (!entry) {
      return false
    }
    if (typeof entry.value === "string") {
      textCodePoints += countCodePointsUpToLimit(
        entry.value,
        TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS - textCodePoints,
      )
      if (textCodePoints > TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS) {
        return false
      }
      continue
    }
    if (Array.isArray(entry.value)) {
      for (const value of entry.value) {
        textEntries.push({ ...entry, value })
      }
      continue
    }
    if (!isPlainObject(entry.value) || typeof entry.value.type !== "string") {
      return false
    }
    const richDepth = entry.richDepth + 1
    if (entry.baseDepth + richDepth > TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH) {
      return false
    }
    if (entry.value.text !== undefined) {
      textEntries.push({ ...entry, value: entry.value.text, richDepth })
    }
    for (const key of ["alternative_text", "expression"] as const) {
      if (entry.value[key] !== undefined) {
        if (typeof entry.value[key] !== "string") {
          return false
        }
        textEntries.push({ ...entry, value: entry.value[key], richDepth })
      }
    }
  }

  return true
}

export const parseTelegramRichBlocks = (
  blocks: readonly unknown[],
): RichBlock[] | undefined => {
  try {
    if (
      !Array.isArray(blocks) ||
      Object.getPrototypeOf(blocks) !== Array.prototype ||
      blocks.length === 0 ||
      blocks.length > TELEGRAM_RICH_MESSAGE_MAX_BLOCKS ||
      Reflect.ownKeys(blocks).length !== blocks.length + 1
    ) {
      return
    }

    const parsedBlocks: unknown[] = []
    for (let index = 0; index < blocks.length; index += 1) {
      const descriptor = Object.getOwnPropertyDescriptor(blocks, String(index))
      if (!(descriptor?.enumerable && "value" in descriptor)) {
        return
      }
      const parsed = telegramInputRichBlockSchema.safeParse({
        type: "paragraph",
        rendererBlock: descriptor.value,
      })
      if (!parsed.success) {
        return
      }
      parsedBlocks.push(parsed.data.rendererBlock)
    }

    if (!validateRenderBudget(parsedBlocks)) {
      return
    }
    return parsedBlocks as RichBlock[]
  } catch {
    return
  }
}

const renderTime = (unixTime: unknown, children: ReactNode) => {
  if (typeof unixTime !== "number" || !Number.isSafeInteger(unixTime)) {
    return children
  }
  const date = new Date(unixTime * 1000)
  if (Number.isNaN(date.getTime())) {
    return children
  }
  return <time dateTime={date.toISOString()}>{children}</time>
}

const RichLink = (props: {
  children: ReactNode
  href: unknown
  metadata?: Record<string, string>
}) => {
  const { children, href, metadata } = props
  const safeHref = getSafeTelegramHref(href)
  if (!safeHref) {
    return <span {...metadata}>{children}</span>
  }
  const isWeb =
    safeHref.startsWith("http://") || safeHref.startsWith("https://")
  return (
    <a
      {...metadata}
      className="underline underline-offset-2"
      href={safeHref}
      rel={isWeb ? "noopener noreferrer" : undefined}
      target={isWeb ? "_blank" : undefined}
    >
      {children}
    </a>
  )
}

const renderRichText = (value: unknown, keyPrefix: string): ReactNode => {
  if (typeof value === "string") {
    return value
  }
  if (Array.isArray(value)) {
    return value.map((item, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: persisted rich-text items have no stable identifiers
      <Fragment key={`${keyPrefix}-${index}`}>
        {renderRichText(item, `${keyPrefix}-${index}`)}
      </Fragment>
    ))
  }
  if (!isPlainObject(value) || typeof value.type !== "string") {
    return null
  }

  const children = renderRichText(value.text, `${keyPrefix}-text`)
  switch (value.type) {
    case "bold":
      return <strong>{children}</strong>
    case "italic":
      return <em>{children}</em>
    case "underline":
      return <span className="underline">{children}</span>
    case "strikethrough":
      return <s>{children}</s>
    case "spoiler":
      return <TelegramSpoiler>{children}</TelegramSpoiler>
    case "subscript":
      return <sub>{children}</sub>
    case "superscript":
      return <sup>{children}</sup>
    case "marked":
      return <mark>{children}</mark>
    case "code":
      return <code className="rounded bg-muted px-1 font-mono">{children}</code>
    case "custom_emoji":
      return (
        <span
          data-telegram-custom-emoji-id={String(value.custom_emoji_id ?? "")}
        >
          {typeof value.alternative_text === "string"
            ? value.alternative_text
            : null}
        </span>
      )
    case "mathematical_expression":
      return typeof value.expression === "string" ? (
        <span data-telegram-math={value.expression}>{value.expression}</span>
      ) : null
    case "url":
      return <RichLink href={value.url}>{children}</RichLink>
    case "date_time":
      return renderTime(value.unix_time, children)
    case "text_mention": {
      const user = isPlainObject(value.user) ? value.user : undefined
      const id = user?.id
      return typeof id === "number" && Number.isSafeInteger(id) ? (
        <RichLink
          href={`tg://user?id=${id}`}
          metadata={{ "data-telegram-user-id": String(id) }}
        >
          {children}
        </RichLink>
      ) : (
        children
      )
    }
    case "anchor":
      return typeof value.name === "string" ? (
        <span data-telegram-anchor={value.name} />
      ) : null
    case "anchor_link":
      return (
        <span data-telegram-anchor-link={String(value.anchor_name ?? "")}>
          {children}
        </span>
      )
    case "email_address":
    case "phone_number":
    case "bank_card_number":
    case "mention":
    case "hashtag":
    case "cashtag":
    case "bot_command":
      return children
    case "reference":
    case "reference_link":
      return <cite>{children}</cite>
    default:
      return children
  }
}

const Caption = (props: { caption: unknown; keyPrefix: string }) => {
  const { caption, keyPrefix } = props
  if (!isPlainObject(caption)) {
    return null
  }
  return (
    <div className="text-muted-foreground text-xs">
      {renderRichText(caption.text, `${keyPrefix}-text`)}
      {caption.credit !== undefined && (
        <cite className="ms-1">
          {renderRichText(caption.credit, `${keyPrefix}-credit`)}
        </cite>
      )}
    </div>
  )
}

const renderHeading = (size: unknown, children: ReactNode) => {
  switch (size) {
    case 1:
      return <h1>{children}</h1>
    case 2:
      return <h2>{children}</h2>
    case 3:
      return <h3>{children}</h3>
    case 4:
      return <h4>{children}</h4>
    case 5:
      return <h5>{children}</h5>
    default:
      return <h6>{children}</h6>
  }
}

const getMediaHref = (value: unknown): string | undefined => {
  const candidates = Array.isArray(value) ? value : [value]
  for (const candidate of candidates) {
    if (typeof candidate === "string") {
      const safe = getSafeTelegramHref(candidate)
      if (safe) {
        return safe
      }
      continue
    }
    if (!isPlainObject(candidate)) {
      continue
    }
    for (const key of ["media", "url"] as const) {
      const safe = getSafeTelegramHref(candidate[key])
      if (safe) {
        return safe
      }
    }
  }
  return
}

const MediaBlock = (props: {
  block: RichObject
  media: unknown
  type: string
  keyPrefix: string
}) => {
  const { block, media, type, keyPrefix } = props
  const href = getMediaHref(media)
  return (
    <section data-telegram-rich-block={type}>
      {href && (
        <RichLink href={href}>
          <span>{type.replaceAll("_", " ")}</span>
        </RichLink>
      )}
      <Caption caption={block.caption} keyPrefix={`${keyPrefix}-caption`} />
    </section>
  )
}

const renderBlocks = (
  blocks: readonly unknown[],
  keyPrefix: string,
  depth: number,
): ReactNode => {
  if (depth > TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH) {
    return null
  }
  return blocks.map((block, index) => {
    if (!isPlainObject(block) || typeof block.type !== "string") {
      return null
    }
    return (
      // biome-ignore lint/suspicious/noArrayIndexKey: persisted block order is immutable and blocks have no IDs
      <Fragment key={`${keyPrefix}-${index}`}>
        {renderBlock(block, `${keyPrefix}-${index}`, depth)}
      </Fragment>
    )
  })
}

const renderBlock = (
  block: RichObject,
  keyPrefix: string,
  depth: number,
): ReactNode => {
  switch (block.type) {
    case "paragraph":
      return <p>{renderRichText(block.text, `${keyPrefix}-text`)}</p>
    case "heading":
      return renderHeading(
        block.size,
        renderRichText(block.text, `${keyPrefix}-text`),
      )
    case "pre":
      return (
        <pre className="overflow-x-auto rounded bg-muted p-2">
          <code
            data-language={
              typeof block.language === "string" ? block.language : undefined
            }
          >
            {renderRichText(block.text, `${keyPrefix}-text`)}
          </code>
        </pre>
      )
    case "footer":
      return <footer>{renderRichText(block.text, `${keyPrefix}-text`)}</footer>
    case "divider":
      return <hr />
    case "mathematical_expression":
      return typeof block.expression === "string" ? (
        <div data-telegram-math={block.expression}>{block.expression}</div>
      ) : null
    case "anchor":
      return typeof block.name === "string" ? (
        <span data-telegram-anchor={block.name} />
      ) : null
    case "list": {
      const items = Array.isArray(block.items) ? block.items : []
      return (
        <ul className="list-inside list-disc">
          {items.map((item, index) => {
            if (!isPlainObject(item)) {
              return null
            }
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: Telegram list items have no stable identifiers
              <li key={`${keyPrefix}-item-${index}`}>
                {item.has_checkbox === true && (
                  <input
                    aria-label={
                      typeof item.label === "string" ? item.label : undefined
                    }
                    checked={item.is_checked === true}
                    className="me-1"
                    disabled
                    readOnly
                    type="checkbox"
                  />
                )}
                {renderRichText(item.label, `${keyPrefix}-item-${index}-label`)}
                {Array.isArray(item.blocks) &&
                  renderBlocks(
                    item.blocks,
                    `${keyPrefix}-item-${index}`,
                    depth + 1,
                  )}
              </li>
            )
          })}
        </ul>
      )
    }
    case "blockquote":
      return (
        <blockquote className="border-s-2 ps-2">
          {Array.isArray(block.blocks) &&
            renderBlocks(block.blocks, `${keyPrefix}-blocks`, depth + 1)}
          {block.credit !== undefined && (
            <cite>{renderRichText(block.credit, `${keyPrefix}-credit`)}</cite>
          )}
        </blockquote>
      )
    case "pullquote":
      return (
        <aside className="border-s-2 ps-2" data-telegram-rich-block="pullquote">
          <q>{renderRichText(block.text, `${keyPrefix}-text`)}</q>
          {block.credit !== undefined && (
            <cite>{renderRichText(block.credit, `${keyPrefix}-credit`)}</cite>
          )}
        </aside>
      )
    case "collage":
    case "slideshow":
      return (
        <figure data-telegram-rich-block={block.type}>
          {Array.isArray(block.blocks) &&
            renderBlocks(block.blocks, `${keyPrefix}-blocks`, depth + 1)}
          <figcaption>
            <Caption
              caption={block.caption}
              keyPrefix={`${keyPrefix}-caption`}
            />
          </figcaption>
        </figure>
      )
    case "table": {
      const rows = Array.isArray(block.cells) ? block.cells : []
      return (
        <div className="overflow-x-auto">
          <table>
            {block.caption !== undefined && (
              <caption>
                {renderRichText(block.caption, `${keyPrefix}-caption`)}
              </caption>
            )}
            <tbody>
              {rows.map((row, rowIndex) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: Telegram table rows have no stable identifiers
                <tr key={`${keyPrefix}-row-${rowIndex}`}>
                  {(Array.isArray(row) ? row : []).map((cell, cellIndex) => {
                    if (!isPlainObject(cell)) {
                      return null
                    }
                    const content = renderRichText(
                      cell.text,
                      `${keyPrefix}-cell-${rowIndex}-${cellIndex}`,
                    )
                    return cell.is_header === true ? (
                      // biome-ignore lint/suspicious/noArrayIndexKey: Telegram cells have no stable IDs
                      <th key={`${keyPrefix}-cell-${cellIndex}`} scope="col">
                        {content}
                      </th>
                    ) : (
                      // biome-ignore lint/suspicious/noArrayIndexKey: Telegram cells have no stable IDs
                      <td key={`${keyPrefix}-cell-${cellIndex}`}>{content}</td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
    case "details":
      return (
        <details open={block.is_open === true}>
          <summary>
            {renderRichText(block.summary, `${keyPrefix}-summary`)}
          </summary>
          {Array.isArray(block.blocks) &&
            renderBlocks(block.blocks, `${keyPrefix}-blocks`, depth + 1)}
        </details>
      )
    case "map": {
      const location = isPlainObject(block.location)
        ? block.location
        : undefined
      const latitude = location?.latitude
      const longitude = location?.longitude
      const href =
        typeof latitude === "number" &&
        Number.isFinite(latitude) &&
        typeof longitude === "number" &&
        Number.isFinite(longitude)
          ? `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=${
              typeof block.zoom === "number" && Number.isFinite(block.zoom)
                ? Math.min(19, Math.max(0, Math.trunc(block.zoom)))
                : 15
            }/${latitude}/${longitude}`
          : undefined
      return (
        <section data-telegram-rich-block="map">
          {href && (
            <RichLink href={href}>{`${latitude}, ${longitude}`}</RichLink>
          )}
          <Caption caption={block.caption} keyPrefix={`${keyPrefix}-caption`} />
        </section>
      )
    }
    case "animation":
    case "audio":
    case "photo":
    case "video":
    case "voice_note":
      return (
        <MediaBlock
          block={block}
          keyPrefix={keyPrefix}
          media={block[block.type]}
          type={block.type}
        />
      )
    case "thinking":
      return (
        <aside aria-live="polite" data-telegram-rich-block="thinking">
          {renderRichText(block.text, `${keyPrefix}-text`)}
        </aside>
      )
    default:
      return (
        <div data-telegram-rich-block="unknown">
          {typeof block.text === "string" ? block.text : String(block.type)}
        </div>
      )
  }
}

export const TelegramRichBlocks = (props: TelegramRichBlocksProps) => {
  const { blocks } = props
  const t = useTranslations("messages")
  const parsedBlocks = parseTelegramRichBlocks(blocks)
  if (!parsedBlocks) {
    return <span>{t("telegram.unsupportedRichContent")}</span>
  }
  return (
    <div className="space-y-2">
      {renderBlocks(parsedBlocks, "telegram-block", 1)}
    </div>
  )
}
