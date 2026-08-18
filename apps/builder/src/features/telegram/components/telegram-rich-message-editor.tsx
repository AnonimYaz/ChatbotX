"use client"

import type {
  TelegramDraftSequence,
  TelegramRichDraftMessage,
  TelegramRichMessage,
} from "@chatbotx.io/flow-config"
import {
  telegramDraftSequenceSchema,
  telegramRichDraftMessageSchema,
  telegramRichMessageSchema,
} from "@chatbotx.io/flow-config"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Switch } from "@chatbotx.io/ui/components/ui/switch"
import { Textarea } from "@chatbotx.io/ui/components/ui/textarea"
import type { KeyboardEvent } from "react"
import { useId, useRef, useState } from "react"
import type {
  TelegramRichMessageTarget,
  TelegramRichMessageTemplateId,
  TelegramRichMessageTemplateInsertionValues,
} from "@/features/telegram/lib/rich-message-templates"
import {
  insertTelegramRichMessageTemplate,
  listTelegramRichMessageTemplates,
} from "@/features/telegram/lib/rich-message-templates"
import { TelegramRichMessagePreview } from "./telegram-rich-message-preview"

export const TELEGRAM_RICH_MESSAGE_EDITOR_MODES = [
  "html",
  "markdown",
  "blocks",
  "media",
] as const

export type TelegramRichMessageEditorMode =
  (typeof TELEGRAM_RICH_MESSAGE_EDITOR_MODES)[number]

export const MAX_TELEGRAM_RICH_MESSAGE_JSON_SOURCE_CODE_UNITS = 32_768
const MAX_EDITOR_ERROR_CODE_UNITS = 720
const MAX_DRAFT_UPDATES = 10
const EMPTY_TEXT = "\u200B"
const THINKING_HTML = /<\s*tg-thinking(?:\s|>)/iu

export type TelegramRichMessageEditorValue = Readonly<{
  draftSequence?: TelegramDraftSequence
  richMessage: TelegramRichMessage
}>

export type TelegramRichMessageEditorLabels = Readonly<{
  addDraft: string
  draft: (index: number) => string
  draftId: string
  emptyPreview: string
  finalMessage: string
  intervalMs: string
  modeGroup: string
  modes: Readonly<Record<TelegramRichMessageEditorMode, string>>
  preview: string
  removeDraft: string
  settingsGroup: string
  source: string
  template: (id: TelegramRichMessageTemplateId) => string
  templateGroup: string
  toggleRtl: string
  toggleSkipEntityDetection: string
}>

export type TelegramRichMessageEditorProps = Readonly<{
  labels: TelegramRichMessageEditorLabels
  onChange: (value: TelegramRichMessageEditorValue) => void
  value: TelegramRichMessageEditorValue
}>

type EditableRichMessage = TelegramRichDraftMessage | TelegramRichMessage

type ApplySourceResult =
  | Readonly<{ success: true; value: EditableRichMessage }>
  | Readonly<{ error: string; success: false }>

type ActiveTarget =
  | Readonly<{ kind: "final" }>
  | Readonly<{ index: number; kind: "draft" }>

type ApplyTelegramRichMessageEditorSourceOptions = Readonly<{
  current: EditableRichMessage
  mode: TelegramRichMessageEditorMode
  source: string
  target: TelegramRichMessageTarget
}>

const TEMPLATE_DEFAULTS = {
  heading: { level: 2, text: EMPTY_TEXT },
  paragraph: { text: EMPTY_TEXT },
  "unordered-list": { items: [EMPTY_TEXT] },
  "ordered-list": { items: [EMPTY_TEXT] },
  checklist: { items: [{ checked: false, text: EMPTY_TEXT }] },
  divider: {},
  footer: { text: EMPTY_TEXT },
  blockquote: { text: EMPTY_TEXT },
  pullquote: { text: EMPTY_TEXT },
  details: { body: EMPTY_TEXT, summary: EMPTY_TEXT },
  table: { headers: [EMPTY_TEXT], rows: [[EMPTY_TEXT]] },
  marked: { text: EMPTY_TEXT },
  subscript: { text: EMPTY_TEXT },
  superscript: { text: EMPTY_TEXT },
  anchor: {},
  reference: { linkText: EMPTY_TEXT, text: EMPTY_TEXT },
  "inline-math": { expression: EMPTY_TEXT },
  "block-math": { expression: EMPTY_TEXT },
  map: { latitude: 0, longitude: 0, zoom: 0 },
  image: { url: "https://example.com/media" },
  video: { url: "https://example.com/media" },
  audio: { url: "https://example.com/media" },
  "voice-note": { url: "https://example.com/media" },
  animation: { url: "https://example.com/media" },
  spoiler: { text: EMPTY_TEXT },
  collage: {
    items: [{ type: "image", url: "https://example.com/media" }],
  },
  slideshow: {
    items: [{ type: "image", url: "https://example.com/media" }],
  },
  rtl: { text: EMPTY_TEXT },
  thinking: { text: EMPTY_TEXT },
} as const satisfies TelegramRichMessageTemplateInsertionValues

const boundedError = (error: unknown): string => {
  let message = "Invalid Rich Message source"
  if (error instanceof Error && error.message.length > 0) {
    message = error.message
  } else if (typeof error === "string" && error.length > 0) {
    message = error
  }
  return message.slice(0, MAX_EDITOR_ERROR_CODE_UNITS)
}

const validationError = (
  issues: readonly { message: string; path: PropertyKey[] }[],
) =>
  issues
    .map(({ message, path }) =>
      path.length > 0 ? `${path.map(String).join(".")}: ${message}` : message,
    )
    .join("; ")
    .slice(0, MAX_EDITOR_ERROR_CODE_UNITS)

const commonSettings = (message: EditableRichMessage) => {
  const settings: {
    isRtl?: boolean
    media?: EditableRichMessage["media"]
    skipEntityDetection?: boolean
  } = {}
  if (message.isRtl !== undefined) {
    settings.isRtl = message.isRtl
  }
  if (message.skipEntityDetection !== undefined) {
    settings.skipEntityDetection = message.skipEntityDetection
  }
  if (message.media !== undefined) {
    settings.media = message.media
  }
  return settings
}

const parseJsonSource = (source: string): unknown => {
  if (source.length > MAX_TELEGRAM_RICH_MESSAGE_JSON_SOURCE_CODE_UNITS) {
    throw new RangeError("JSON source length exceeds the editor limit")
  }
  return JSON.parse(source) as unknown
}

const containsThinkingHtml = (source: string): boolean =>
  THINKING_HTML.test(source)

const containsThinkingBlock = (value: unknown): boolean => {
  const pending: unknown[] = [value]
  let visited = 0
  while (pending.length > 0 && visited < 2048) {
    visited += 1
    const entry = pending.pop()
    if (Array.isArray(entry)) {
      pending.push(...entry)
      continue
    }
    if (!(entry && typeof entry === "object")) {
      continue
    }
    const record = entry as Record<string, unknown>
    if (record.type === "thinking") {
      return true
    }
    if (Array.isArray(record.blocks)) {
      pending.push(...record.blocks)
    }
    if (Array.isArray(record.items)) {
      pending.push(...record.items)
    }
  }
  return false
}

export const applyTelegramRichMessageEditorSource = ({
  current,
  mode,
  source,
  target,
}: ApplyTelegramRichMessageEditorSourceOptions): ApplySourceResult => {
  try {
    let candidate: unknown
    if (mode === "media") {
      const media = parseJsonSource(source)
      if (Array.isArray(media) && media.length === 0) {
        const { media: _media, ...withoutMedia } = current
        candidate = withoutMedia
      } else {
        candidate = {
          ...current,
          media: media as EditableRichMessage["media"],
        }
      }
    } else {
      if (
        mode === "html" &&
        target === "final" &&
        containsThinkingHtml(source)
      ) {
        throw new TypeError(
          "Thinking HTML is allowed only in Rich Message drafts",
        )
      }
      const blocks = mode === "blocks" ? parseJsonSource(source) : undefined
      if (target === "final" && containsThinkingBlock(blocks)) {
        throw new TypeError(
          "Thinking blocks are allowed only in Rich Message drafts",
        )
      }
      const representation = mode === "blocks" ? { blocks } : { [mode]: source }
      candidate = { ...commonSettings(current), ...representation }
    }

    const schema =
      target === "draft"
        ? telegramRichDraftMessageSchema
        : telegramRichMessageSchema
    const parsed = schema.safeParse(candidate)
    if (!parsed.success) {
      let context = ""
      if (mode === "blocks") {
        context =
          "Blocks JSON contains an invalid official block type or shape: "
      } else if (mode === "media") {
        context = "Media JSON contains an invalid media ID or shape: "
      }
      return {
        error: `${context}${validationError(parsed.error.issues)}`.slice(
          0,
          MAX_EDITOR_ERROR_CODE_UNITS,
        ),
        success: false,
      }
    }
    return { success: true, value: parsed.data }
  } catch (error) {
    return { error: boundedError(error), success: false }
  }
}

const modeForMessage = (
  message: EditableRichMessage,
): TelegramRichMessageEditorMode => {
  if (message.html !== undefined) {
    return "html"
  }
  if (message.markdown !== undefined) {
    return "markdown"
  }
  return "blocks"
}

const sourceForMode = (
  message: EditableRichMessage,
  mode: TelegramRichMessageEditorMode,
): string => {
  if (mode === "media") {
    return JSON.stringify(message.media ?? [], null, 2)
  }
  if (mode === "blocks") {
    return JSON.stringify(message.blocks ?? [], null, 2)
  }
  return message[mode] ?? ""
}

const defaultSourceForMode = (mode: TelegramRichMessageEditorMode): string => {
  if (mode === "html") {
    return `<p>${EMPTY_TEXT}</p>`
  }
  if (mode === "markdown") {
    return EMPTY_TEXT
  }
  if (mode === "blocks") {
    return JSON.stringify([{ text: EMPTY_TEXT, type: "paragraph" }], null, 2)
  }
  return "[]"
}

const toDraftMessage = (
  message: TelegramRichMessage,
): TelegramRichDraftMessage => {
  const direct = telegramRichDraftMessageSchema.safeParse(message)
  if (direct.success) {
    return direct.data
  }
  const mode = modeForMessage(message)
  const { media: _media, ...withoutMedia } = message
  const result = applyTelegramRichMessageEditorSource({
    current: withoutMedia,
    mode,
    source: sourceForMode(withoutMedia, mode),
    target: "draft",
  })
  if (result.success) {
    return result.value
  }
  return { html: `<p>${EMPTY_TEXT}</p>` }
}

const insertDefaultTemplate = <Id extends TelegramRichMessageTemplateId>(
  source: string,
  id: Id,
  target: TelegramRichMessageTarget,
) =>
  insertTelegramRichMessageTemplate(source, id, TEMPLATE_DEFAULTS[id], {
    target,
  })

export const TelegramRichMessageEditor = ({
  labels,
  onChange,
  value,
}: TelegramRichMessageEditorProps) => {
  const [activeTarget, setActiveTarget] = useState<ActiveTarget>({
    kind: "final",
  })
  const activeDraft =
    activeTarget.kind === "draft"
      ? value.draftSequence?.updates[activeTarget.index]
      : undefined
  const activeMessage = activeDraft ?? value.richMessage
  const target: TelegramRichMessageTarget = activeDraft ? "draft" : "final"
  const [mode, setMode] = useState<TelegramRichMessageEditorMode>(() =>
    modeForMessage(activeMessage),
  )
  const [source, setSource] = useState(() => sourceForMode(activeMessage, mode))
  const [error, setError] = useState<string>()
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const draftKeys = useRef(new WeakMap<object, string>())
  const nextDraftKey = useRef(0)
  const draftIdInputId = useId()
  const intervalInputId = useId()

  const draftKey = (draft: TelegramRichDraftMessage): string => {
    const existing = draftKeys.current.get(draft)
    if (existing) {
      return existing
    }
    nextDraftKey.current += 1
    const created = `telegram-rich-draft-${nextDraftKey.current}`
    draftKeys.current.set(draft, created)
    return created
  }

  const emitMessage = (message: EditableRichMessage): void => {
    if (target === "final") {
      onChange({ ...value, richMessage: message as TelegramRichMessage })
      return
    }
    const sequence = value.draftSequence
    if (!sequence || activeTarget.kind !== "draft") {
      return
    }
    const updates = sequence.updates.map((update, index) =>
      index === activeTarget.index
        ? (message as TelegramRichDraftMessage)
        : update,
    )
    const parsed = telegramDraftSequenceSchema.safeParse({
      ...sequence,
      updates,
    })
    if (parsed.success) {
      onChange({ ...value, draftSequence: parsed.data })
    }
  }

  const applySource = (nextSource: string, nextMode = mode): boolean => {
    const result = applyTelegramRichMessageEditorSource({
      current: activeMessage,
      mode: nextMode,
      source: nextSource,
      target,
    })
    setSource(nextSource)
    if (!result.success) {
      setError(result.error)
      return false
    }
    setError(undefined)
    emitMessage(result.value)
    return true
  }

  const selectMode = (nextMode: TelegramRichMessageEditorMode): void => {
    if (nextMode === mode) {
      return
    }
    if (nextMode === "media") {
      setMode(nextMode)
      setSource(sourceForMode(activeMessage, nextMode))
      setError(undefined)
      return
    }
    const nextSource = defaultSourceForMode(nextMode)
    if (applySource(nextSource, nextMode)) {
      setMode(nextMode)
    }
  }

  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void => {
    let nextIndex: number | undefined
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % TELEGRAM_RICH_MESSAGE_EDITOR_MODES.length
    } else if (event.key === "ArrowLeft") {
      nextIndex =
        (index - 1 + TELEGRAM_RICH_MESSAGE_EDITOR_MODES.length) %
        TELEGRAM_RICH_MESSAGE_EDITOR_MODES.length
    } else if (event.key === "Home") {
      nextIndex = 0
    } else if (event.key === "End") {
      nextIndex = TELEGRAM_RICH_MESSAGE_EDITOR_MODES.length - 1
    }
    if (nextIndex !== undefined) {
      event.preventDefault()
      tabRefs.current[nextIndex]?.focus()
    }
  }

  const toggleSetting = (setting: "isRtl" | "skipEntityDetection"): void => {
    const candidate = { ...activeMessage }
    if (candidate[setting]) {
      delete candidate[setting]
    } else {
      candidate[setting] = true
    }
    const schema =
      target === "draft"
        ? telegramRichDraftMessageSchema
        : telegramRichMessageSchema
    const parsed = schema.safeParse(candidate)
    if (parsed.success) {
      emitMessage(parsed.data)
    }
  }

  const addDraft = (): void => {
    const updates = [
      ...(value.draftSequence?.updates ?? []),
      toDraftMessage(value.richMessage),
    ]
    const sequence = {
      ...value.draftSequence,
      updates,
    }
    const parsed = telegramDraftSequenceSchema.safeParse(sequence)
    if (!parsed.success) {
      return
    }
    const index = parsed.data.updates.length - 1
    const nextMessage = parsed.data.updates[index]
    onChange({ ...value, draftSequence: parsed.data })
    setActiveTarget({ index, kind: "draft" })
    const nextMode = modeForMessage(nextMessage)
    setMode(nextMode)
    setSource(sourceForMode(nextMessage, nextMode))
    setError(undefined)
  }

  const removeDraft = (): void => {
    if (activeTarget.kind !== "draft" || !value.draftSequence) {
      return
    }
    const updates = value.draftSequence.updates.filter(
      (_, index) => index !== activeTarget.index,
    )
    if (updates.length === 0) {
      const { draftSequence: _removed, ...withoutSequence } = value
      onChange(withoutSequence)
      setActiveTarget({ kind: "final" })
      const nextMode = modeForMessage(value.richMessage)
      setMode(nextMode)
      setSource(sourceForMode(value.richMessage, nextMode))
      setError(undefined)
      return
    }
    const parsed = telegramDraftSequenceSchema.safeParse({
      ...value.draftSequence,
      updates,
    })
    if (!parsed.success) {
      return
    }
    const index = Math.min(activeTarget.index, updates.length - 1)
    const nextMessage = parsed.data.updates[index]
    onChange({ ...value, draftSequence: parsed.data })
    setActiveTarget({ index, kind: "draft" })
    const nextMode = modeForMessage(nextMessage)
    setMode(nextMode)
    setSource(sourceForMode(nextMessage, nextMode))
    setError(undefined)
  }

  const updateSequenceNumber = (
    key: "draftId" | "intervalMs",
    rawValue: string,
  ): void => {
    const sequence = value.draftSequence
    if (!sequence) {
      return
    }
    const candidate: TelegramDraftSequence = { ...sequence }
    if (rawValue === "") {
      delete candidate[key]
    } else {
      candidate[key] = Number(rawValue)
    }
    const parsed = telegramDraftSequenceSchema.safeParse(candidate)
    if (parsed.success) {
      onChange({ ...value, draftSequence: parsed.data })
    }
  }

  const insertTemplate = (id: TelegramRichMessageTemplateId): void => {
    try {
      const htmlSource = mode === "html" ? source : ""
      const insertion = insertDefaultTemplate(htmlSource, id, target)
      if (applySource(insertion.html, "html")) {
        setMode("html")
      }
    } catch (insertionError) {
      setError(boundedError(insertionError))
    }
  }

  const templates = listTelegramRichMessageTemplates(target)
  const draftCount = value.draftSequence?.updates.length ?? 0

  return (
    <div className="space-y-4">
      <div
        aria-label={labels.modeGroup}
        className="flex flex-wrap gap-2"
        role="tablist"
      >
        {TELEGRAM_RICH_MESSAGE_EDITOR_MODES.map((editorMode, index) => (
          <Button
            aria-label={labels.modes[editorMode]}
            aria-selected={mode === editorMode}
            key={editorMode}
            onClick={() => selectMode(editorMode)}
            onKeyDown={(event) => handleTabKeyDown(event, index)}
            ref={(element) => {
              tabRefs.current[index] = element
            }}
            role="tab"
            tabIndex={mode === editorMode ? 0 : -1}
            type="button"
          >
            {labels.modes[editorMode]}
          </Button>
        ))}
      </div>

      <div className="space-y-2">
        <Textarea
          aria-invalid={error !== undefined}
          aria-label={labels.source}
          className="min-h-40 font-mono"
          onChange={(event) => applySource(event.target.value)}
          value={source}
        />
        {error ? <p role="alert">{error}</p> : null}
      </div>

      <fieldset
        aria-label={labels.templateGroup}
        className="flex flex-wrap gap-2"
      >
        {templates.map(({ id }) => (
          <Button
            aria-label={labels.template(id)}
            key={id}
            onClick={() => insertTemplate(id)}
            type="button"
          >
            {labels.template(id)}
          </Button>
        ))}
      </fieldset>

      <fieldset aria-label={labels.settingsGroup} className="space-y-2">
        <div className="flex items-center gap-2">
          <Switch
            aria-label={labels.toggleRtl}
            checked={activeMessage.isRtl === true}
            onCheckedChange={() => toggleSetting("isRtl")}
          />
          <span>{labels.toggleRtl}</span>
        </div>
        <div className="flex items-center gap-2">
          <Switch
            aria-label={labels.toggleSkipEntityDetection}
            checked={activeMessage.skipEntityDetection === true}
            onCheckedChange={() => toggleSetting("skipEntityDetection")}
          />
          <span>{labels.toggleSkipEntityDetection}</span>
        </div>
      </fieldset>

      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button
            aria-label={labels.finalMessage}
            onClick={() => {
              setActiveTarget({ kind: "final" })
              const nextMode = modeForMessage(value.richMessage)
              setMode(nextMode)
              setSource(sourceForMode(value.richMessage, nextMode))
              setError(undefined)
            }}
            type="button"
          >
            {labels.finalMessage}
          </Button>
          {value.draftSequence?.updates.map((draft, index) => (
            <Button
              aria-label={labels.draft(index)}
              key={draftKey(draft)}
              onClick={() => {
                setActiveTarget({ index, kind: "draft" })
                const nextMode = modeForMessage(draft)
                setMode(nextMode)
                setSource(sourceForMode(draft, nextMode))
                setError(undefined)
              }}
              type="button"
            >
              {labels.draft(index)}
            </Button>
          ))}
          <Button
            aria-label={labels.addDraft}
            disabled={draftCount >= MAX_DRAFT_UPDATES}
            onClick={addDraft}
            type="button"
          >
            {labels.addDraft}
          </Button>
          {target === "draft" ? (
            <Button
              aria-label={labels.removeDraft}
              onClick={removeDraft}
              type="button"
            >
              {labels.removeDraft}
            </Button>
          ) : null}
        </div>
        {value.draftSequence ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <label htmlFor={draftIdInputId}>
              <span>{labels.draftId}</span>
              <Input
                aria-label={labels.draftId}
                id={draftIdInputId}
                max={2 ** 31 - 1}
                min={1}
                onChange={(event) =>
                  updateSequenceNumber("draftId", event.target.value)
                }
                type="number"
                value={value.draftSequence.draftId ?? ""}
              />
            </label>
            <label htmlFor={intervalInputId}>
              <span>{labels.intervalMs}</span>
              <Input
                aria-label={labels.intervalMs}
                id={intervalInputId}
                max={2000}
                min={0}
                onChange={(event) =>
                  updateSequenceNumber("intervalMs", event.target.value)
                }
                type="number"
                value={value.draftSequence.intervalMs ?? ""}
              />
            </label>
          </div>
        ) : null}
      </div>

      <TelegramRichMessagePreview
        emptyLabel={labels.emptyPreview}
        label={labels.preview}
        message={activeMessage}
        target={target}
      />
    </div>
  )
}
