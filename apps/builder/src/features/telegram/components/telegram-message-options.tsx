"use client"

import {
  type TelegramMessageOptions as TelegramMessageOptionsContract,
  telegramMessageOptionsSchema,
} from "@chatbotx.io/flow-config"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Switch } from "@chatbotx.io/ui/components/ui/switch"
import { useTranslations } from "next-intl"
import { useEffect, useId, useRef, useState } from "react"
import {
  TelegramRichMessageEditor,
  type TelegramRichMessageEditorLabels,
  type TelegramRichMessageEditorValue,
} from "./telegram-rich-message-editor"
import { TelegramRichTextEditor } from "./telegram-rich-text-editor"

type TelegramMessageMode = "advanced" | "conventional"

export type TelegramMessageOptionsProps = Readonly<{
  draftKey: string
  hasFiles: boolean
  onChange: (value: TelegramMessageOptionsContract | undefined) => void
  onTextChange: (value: string) => void
  text: string
  value?: TelegramMessageOptionsContract
}>

const DEFAULT_RICH_MESSAGE: TelegramRichMessageEditorValue = Object.freeze({
  richMessage: Object.freeze({ html: "<p>\u200B</p>" }),
})

const withoutConventionalRepresentation = (
  value: TelegramMessageOptionsContract | undefined,
): TelegramMessageOptionsContract => {
  if (!value) {
    return {}
  }
  const {
    entities: _entities,
    html: _html,
    richMessage: _richMessage,
    draftSequence: _draftSequence,
    ...delivery
  } = value
  return delivery
}

const withoutAdvancedRepresentation = (
  value: TelegramMessageOptionsContract | undefined,
): TelegramMessageOptionsContract => {
  if (!value) {
    return {}
  }
  const {
    richMessage: _richMessage,
    draftSequence: _draftSequence,
    entities: _entities,
    ...conventional
  } = value
  return conventional
}

const normalizeOptionalObject = <Value extends Record<string, unknown>>(
  value: Value,
): Value | undefined =>
  Object.values(value).some((entry) => entry !== undefined) ? value : undefined

export const TelegramMessageOptions = ({
  draftKey,
  hasFiles,
  onChange,
  onTextChange,
  value,
}: TelegramMessageOptionsProps) => {
  const t = useTranslations("telegramMessageOptions")
  const [enabled, setEnabled] = useState(value !== undefined)
  const [mode, setMode] = useState<TelegramMessageMode>(
    value?.richMessage ? "advanced" : "conventional",
  )
  const previousDraftKey = useRef(draftKey)
  const previewUrlId = useId()
  const messageEffectId = useId()

  useEffect(() => {
    if (previousDraftKey.current === draftKey) {
      return
    }
    previousDraftKey.current = draftKey
    setEnabled(false)
    setMode("conventional")
  }, [draftKey])

  useEffect(() => {
    if (value === undefined) {
      return
    }
    setEnabled(true)
    setMode(value.richMessage ? "advanced" : "conventional")
  }, [value])

  const emit = (candidate: TelegramMessageOptionsContract): void => {
    if (Object.keys(candidate).length === 0) {
      onChange(undefined)
      return
    }
    const parsed = telegramMessageOptionsSchema.safeParse(candidate)
    if (parsed.success) {
      onChange(parsed.data)
    }
  }

  const toggleEnabled = (): void => {
    const nextEnabled = !enabled
    setEnabled(nextEnabled)
    if (!nextEnabled) {
      onChange(undefined)
      return
    }
    if (value === undefined) {
      emit({})
    }
  }

  const selectMode = (nextMode: TelegramMessageMode): void => {
    setMode(nextMode)
    if (nextMode === "advanced") {
      const existing = value?.richMessage
        ? { draftSequence: value.draftSequence, richMessage: value.richMessage }
        : DEFAULT_RICH_MESSAGE
      emit({
        ...withoutConventionalRepresentation(value),
        ...existing,
      })
      return
    }
    emit(withoutAdvancedRepresentation(value))
  }

  const updateDelivery = (
    patch: Partial<TelegramMessageOptionsContract>,
  ): void => {
    emit({ ...(value ?? {}), ...patch })
  }

  const updateLinkPreview = (
    patch: Partial<
      NonNullable<TelegramMessageOptionsContract["linkPreviewOptions"]>
    >,
  ): void => {
    const current = value?.linkPreviewOptions ?? {}
    updateDelivery({
      linkPreviewOptions: normalizeOptionalObject({ ...current, ...patch }),
    })
  }

  const captionMediaOptions = () => ({
    hasSpoiler: value?.caption?.hasSpoiler,
    showCaptionAboveMedia: value?.caption?.showCaptionAboveMedia,
  })

  const updateCaptionMedia = (patch: {
    hasSpoiler?: boolean
    showCaptionAboveMedia?: boolean
  }): void => {
    const media = normalizeOptionalObject({
      ...captionMediaOptions(),
      ...patch,
    })
    if (value?.caption && "html" in value.caption && value.caption.html) {
      updateDelivery({ caption: { ...media, html: value.caption.html } })
      return
    }
    if (value?.caption && "text" in value.caption && value.caption.text) {
      updateDelivery({
        caption: {
          ...media,
          entities: value.caption.entities,
          text: value.caption.text,
        },
      })
      return
    }
    updateDelivery({ caption: media })
  }

  const updateCaptionHtml = (html: string | undefined): void => {
    const media = normalizeOptionalObject(captionMediaOptions())
    updateDelivery({ caption: html ? { ...media, html } : media })
  }

  const richMessageValue: TelegramRichMessageEditorValue = value?.richMessage
    ? { draftSequence: value.draftSequence, richMessage: value.richMessage }
    : DEFAULT_RICH_MESSAGE

  const advancedLabels: TelegramRichMessageEditorLabels = {
    addDraft: t("advanced.addDraft"),
    draft: (index) => t("advanced.draft", { number: index + 1 }),
    draftId: t("advanced.draftId"),
    emptyPreview: t("advanced.emptyPreview"),
    finalMessage: t("advanced.finalMessage"),
    intervalMs: t("advanced.intervalMs"),
    modeGroup: t("advanced.modeGroup"),
    modes: {
      blocks: t("advanced.modes.blocks"),
      html: t("advanced.modes.html"),
      markdown: t("advanced.modes.markdown"),
      media: t("advanced.modes.media"),
    },
    preview: t("advanced.preview"),
    removeDraft: t("advanced.removeDraft"),
    settingsGroup: t("advanced.settingsGroup"),
    source: t("advanced.source"),
    template: (id) => t("advanced.template", { id }),
    templateGroup: t("advanced.templateGroup"),
    toggleRtl: t("advanced.toggleRtl"),
    toggleSkipEntityDetection: t("advanced.toggleSkipEntityDetection"),
  }

  return (
    <section className="space-y-3 rounded-md border bg-muted/20 p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-medium text-sm">{t("title")}</p>
          <p className="text-muted-foreground text-xs">{t("description")}</p>
        </div>
        <Switch
          aria-label={t("toggle")}
          checked={enabled}
          onCheckedChange={toggleEnabled}
        />
      </div>

      {enabled ? (
        <div className="space-y-4">
          <fieldset className="flex gap-2">
            <legend className="sr-only">{t("mode.group")}</legend>
            <Button
              aria-label={t("mode.conventional")}
              aria-pressed={mode === "conventional"}
              onClick={() => selectMode("conventional")}
              type="button"
              variant={mode === "conventional" ? "default" : "outline"}
            >
              {t("mode.conventional")}
            </Button>
            <Button
              aria-label={t("mode.advanced")}
              aria-pressed={mode === "advanced"}
              onClick={() => selectMode("advanced")}
              type="button"
              variant={mode === "advanced" ? "default" : "outline"}
            >
              {t("mode.advanced")}
            </Button>
          </fieldset>

          {mode === "conventional" ? (
            <div className="space-y-4">
              <TelegramRichTextEditor
                initialContent={value?.html}
                key={`${draftKey}-body`}
                onChange={(editorValue) => {
                  onTextChange(editorValue.plainText)
                  emit({
                    ...withoutAdvancedRepresentation(value),
                    html: editorValue.html || undefined,
                  })
                }}
                placeholder={t("body.placeholder")}
              />

              <fieldset className="space-y-3 rounded-md border p-3">
                <legend className="px-1 font-medium text-sm">
                  {t("preview.title")}
                </legend>
                <label className="grid gap-1 text-sm" htmlFor={previewUrlId}>
                  <span>{t("preview.url")}</span>
                  <Input
                    aria-label={t("preview.url")}
                    id={previewUrlId}
                    onChange={(event) =>
                      updateLinkPreview({
                        url: event.target.value || undefined,
                      })
                    }
                    type="url"
                    value={value?.linkPreviewOptions?.url ?? ""}
                  />
                </label>
                <div className="flex flex-wrap gap-4">
                  <div className="flex items-center gap-2 text-sm">
                    <Switch
                      aria-label={t("preview.size.large")}
                      checked={
                        value?.linkPreviewOptions?.preferLargeMedia === true
                      }
                      onCheckedChange={(checked) =>
                        updateLinkPreview({
                          preferLargeMedia: checked || undefined,
                          preferSmallMedia: undefined,
                        })
                      }
                    />
                    {t("preview.size.large")}
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <Switch
                      aria-label={t("preview.above")}
                      checked={
                        value?.linkPreviewOptions?.showAboveText === true
                      }
                      onCheckedChange={(checked) =>
                        updateLinkPreview({
                          showAboveText: checked || undefined,
                        })
                      }
                    />
                    {t("preview.above")}
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <Switch
                      aria-label={t("preview.disabled")}
                      checked={value?.linkPreviewOptions?.isDisabled === true}
                      onCheckedChange={(checked) =>
                        updateLinkPreview({ isDisabled: checked || undefined })
                      }
                    />
                    {t("preview.disabled")}
                  </div>
                </div>
              </fieldset>
            </div>
          ) : (
            <TelegramRichMessageEditor
              labels={advancedLabels}
              onChange={(editorValue) =>
                emit({
                  ...withoutConventionalRepresentation(value),
                  draftSequence: editorValue.draftSequence,
                  richMessage: editorValue.richMessage,
                })
              }
              value={richMessageValue}
            />
          )}

          <fieldset className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
            <legend className="px-1 font-medium text-sm">
              {t("delivery.title")}
            </legend>
            <label
              className="grid gap-1 text-sm sm:col-span-2"
              htmlFor={messageEffectId}
            >
              <span>{t("effect.label")}</span>
              <Input
                aria-label={t("effect.label")}
                id={messageEffectId}
                onChange={(event) =>
                  updateDelivery({
                    messageEffectId: event.target.value || undefined,
                  })
                }
                value={value?.messageEffectId ?? ""}
              />
            </label>
            <div className="flex items-center gap-2 text-sm">
              <Switch
                aria-label={t("delivery.silent")}
                checked={value?.disableNotification === true}
                onCheckedChange={(checked) =>
                  updateDelivery({ disableNotification: checked || undefined })
                }
              />
              {t("delivery.silent")}
            </div>
            <div className="flex items-center gap-2 text-sm">
              <Switch
                aria-label={t("delivery.protected")}
                checked={value?.protectContent === true}
                onCheckedChange={(checked) =>
                  updateDelivery({ protectContent: checked || undefined })
                }
              />
              {t("delivery.protected")}
            </div>
          </fieldset>

          {hasFiles ? (
            <fieldset className="space-y-3 rounded-md border p-3">
              <legend className="px-1 font-medium text-sm">
                {t("caption.title")}
              </legend>
              <TelegramRichTextEditor
                initialContent={value?.caption?.html}
                key={`${draftKey}-caption`}
                onChange={(editorValue) =>
                  updateCaptionHtml(editorValue.html || undefined)
                }
                placeholder={t("caption.placeholder")}
              />
              <div className="flex flex-wrap gap-4">
                <div className="flex items-center gap-2 text-sm">
                  <Switch
                    aria-label={t("caption.spoiler")}
                    checked={value?.caption?.hasSpoiler === true}
                    onCheckedChange={(checked) =>
                      updateCaptionMedia({ hasSpoiler: checked || undefined })
                    }
                  />
                  {t("caption.spoiler")}
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <Switch
                    aria-label={t("caption.above")}
                    checked={value?.caption?.showCaptionAboveMedia === true}
                    onCheckedChange={(checked) =>
                      updateCaptionMedia({
                        showCaptionAboveMedia: checked || undefined,
                      })
                    }
                  />
                  {t("caption.above")}
                </div>
              </div>
            </fieldset>
          ) : null}

          <ul className="list-disc space-y-1 rounded-md bg-muted py-3 pr-3 pl-7 text-muted-foreground text-xs">
            <li>{t("eligibility.customEmoji")}</li>
            <li>{t("eligibility.effects")}</li>
            <li>{t("eligibility.richLimits")}</li>
            <li>{t("eligibility.drafts")}</li>
          </ul>
        </div>
      ) : null}
    </section>
  )
}
