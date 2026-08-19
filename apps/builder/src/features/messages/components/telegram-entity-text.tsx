"use client"

import {
  type TelegramMessageEntity,
  telegramMessageBlockSchema,
} from "@chatbotx.io/flow-config"
import { useTranslations } from "next-intl"
import { Fragment, type ReactNode, useState } from "react"

type TelegramEntityTextProps = {
  entities: readonly unknown[]
  text: string
}

type EntityNode = {
  children: EntityNode[]
  end: number
  entity: TelegramMessageEntity
  index: number
  start: number
}

const SAFE_LINK_PROTOCOLS = new Set(["http:", "https:", "tg:"])

export const getSafeTelegramHref = (value: unknown): string | undefined => {
  if (typeof value !== "string" || value.length > 2048) {
    return
  }

  try {
    const url = new URL(value)
    if (
      !SAFE_LINK_PROTOCOLS.has(url.protocol) ||
      url.username !== "" ||
      url.password !== ""
    ) {
      return
    }
    return url.href
  } catch {
    return
  }
}

export const parseTelegramEntityText = (
  text: string,
  entities: readonly unknown[],
): TelegramMessageEntity[] | undefined => {
  const result = telegramMessageBlockSchema.safeParse({ entities, text })
  return result.success ? result.data.entities : undefined
}

const createEntityTree = (
  entities: readonly TelegramMessageEntity[],
): EntityNode[] | undefined => {
  const sorted = entities
    .map((entity, index) => ({
      children: [],
      end: entity.offset + entity.length,
      entity,
      index,
      start: entity.offset,
    }))
    .sort(
      (left, right) =>
        left.start - right.start ||
        right.end - left.end ||
        left.index - right.index,
    )
  const roots: EntityNode[] = []
  const stack: EntityNode[] = []

  for (const node of sorted) {
    while (stack.length > 0) {
      const parent = stack.at(-1)
      if (parent && node.start < parent.end) {
        break
      }
      stack.pop()
    }

    const parent = stack.at(-1)
    if (parent) {
      if (node.end > parent.end) {
        return
      }
      parent.children.push(node)
    } else {
      roots.push(node)
    }
    stack.push(node)
  }

  return roots
}

export const TelegramSpoiler = (props: { children: ReactNode }) => {
  const { children } = props
  const t = useTranslations("messages")
  const [revealed, setRevealed] = useState(false)

  return (
    <button
      aria-expanded={revealed}
      aria-label={t(
        revealed ? "telegram.hideSpoiler" : "telegram.revealSpoiler",
      )}
      className={
        revealed
          ? "rounded-sm bg-muted px-0.5 text-inherit"
          : "rounded-sm bg-foreground px-0.5 text-transparent focus-visible:text-inherit"
      }
      onClick={() => setRevealed((current) => !current)}
      type="button"
    >
      {children}
    </button>
  )
}

const ExternalOrTelegramLink = (props: {
  children: ReactNode
  href: string
  metadata?: Record<string, string>
}) => {
  const { children, href, metadata } = props
  const safeHref = getSafeTelegramHref(href)
  if (!safeHref) {
    return <span {...metadata}>{children}</span>
  }

  if (safeHref.startsWith("http://") || safeHref.startsWith("https://")) {
    return (
      <a
        {...metadata}
        className="underline underline-offset-2"
        href={safeHref}
        rel="noopener noreferrer"
        target="_blank"
      >
        {children}
      </a>
    )
  }

  return (
    <a {...metadata} className="underline underline-offset-2" href={safeHref}>
      {children}
    </a>
  )
}

const formatUnixTime = (unixTime: number): string | undefined => {
  const date = new Date(unixTime * 1000)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

const wrapEntity = (
  entity: TelegramMessageEntity,
  children: ReactNode,
): ReactNode => {
  switch (entity.type) {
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
    case "blockquote":
      return (
        <blockquote className="border-s-2 ps-2 text-muted-foreground">
          {children}
        </blockquote>
      )
    case "expandable_blockquote":
      return (
        <details>
          <summary className="cursor-pointer">{children}</summary>
        </details>
      )
    case "code":
      return <code className="rounded bg-muted px-1 font-mono">{children}</code>
    case "pre":
      return (
        <pre className="overflow-x-auto rounded bg-muted p-2">
          <code data-language={entity.language}>{children}</code>
        </pre>
      )
    case "text_link":
      return (
        <ExternalOrTelegramLink href={entity.url}>
          {children}
        </ExternalOrTelegramLink>
      )
    case "url":
      return (
        <ExternalOrTelegramLink href={String(children)}>
          {children}
        </ExternalOrTelegramLink>
      )
    case "text_mention":
      return (
        <ExternalOrTelegramLink
          href={`tg://user?id=${entity.user.id}`}
          metadata={{ "data-telegram-user-id": String(entity.user.id) }}
        >
          {children}
        </ExternalOrTelegramLink>
      )
    case "custom_emoji":
      return (
        <span data-telegram-custom-emoji-id={entity.customEmojiId}>
          {children}
        </span>
      )
    case "date_time": {
      const dateTime = formatUnixTime(entity.unixTime)
      if (!dateTime) {
        return (
          <span data-telegram-unix-time={String(entity.unixTime)}>
            {children}
          </span>
        )
      }
      return (
        <time
          data-telegram-date-time-format={entity.dateTimeFormat}
          dateTime={dateTime}
        >
          {children}
        </time>
      )
    }
    default:
      return children
  }
}

const renderRange = (
  text: string,
  start: number,
  end: number,
  children: readonly EntityNode[],
  keyPrefix: string,
): ReactNode[] => {
  const nodes: ReactNode[] = []
  let cursor = start

  for (const child of children) {
    if (cursor < child.start) {
      nodes.push(text.slice(cursor, child.start))
    }
    const content = renderRange(
      text,
      child.start,
      child.end,
      child.children,
      `${keyPrefix}-${child.index}`,
    )
    nodes.push(
      <Fragment key={`${keyPrefix}-${child.index}`}>
        {wrapEntity(child.entity, content)}
      </Fragment>,
    )
    cursor = child.end
  }

  if (cursor < end) {
    nodes.push(text.slice(cursor, end))
  }

  return nodes
}

export const TelegramEntityText = (props: TelegramEntityTextProps) => {
  const { entities, text } = props
  const parsedEntities = parseTelegramEntityText(text, entities)
  if (!parsedEntities) {
    return text
  }

  const tree = createEntityTree(parsedEntities)
  if (!tree) {
    return text
  }

  return <>{renderRange(text, 0, text.length, tree, "telegram-entity")}</>
}
