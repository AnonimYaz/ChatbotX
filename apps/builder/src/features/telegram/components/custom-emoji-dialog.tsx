"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@chatbotx.io/ui/components/ui/dialog"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import { Trash2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { type FormEvent, useEffect, useState } from "react"

export const CUSTOM_EMOJI_LIBRARY_STORAGE_KEY =
  "chatbotx.telegram.custom-emoji-library.v1"
export const CUSTOM_EMOJI_LIBRARY_LIMIT = 24

const MAX_SIGNED_64_BIT_ID = 9_223_372_036_854_775_807n
const CANONICAL_POSITIVE_INTEGER = /^[1-9][0-9]*$/u
const MAX_FALLBACK_CODE_UNITS = 64

type EmojiLibraryStorage = Pick<Storage, "getItem" | "setItem">

export type CustomEmojiLibraryItem = Readonly<{
  emojiId: string
  fallback: string
}>

export type CustomEmojiDialogProps = Readonly<{
  onInsert: (item: CustomEmojiLibraryItem) => void
  onOpenChange: (open: boolean) => void
  open: boolean
}>

export const isCanonicalTelegramId = (value: string): boolean => {
  if (value.length > 19 || !CANONICAL_POSITIVE_INTEGER.test(value)) {
    return false
  }
  try {
    return BigInt(value) <= MAX_SIGNED_64_BIT_ID
  } catch {
    return false
  }
}

const isCustomEmojiLibraryItem = (
  value: unknown,
): value is CustomEmojiLibraryItem => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false
  }
  const keys = Object.keys(value)
  if (
    keys.length !== 2 ||
    !keys.includes("emojiId") ||
    !keys.includes("fallback")
  ) {
    return false
  }
  const item = value as Record<string, unknown>
  return (
    typeof item.emojiId === "string" &&
    isCanonicalTelegramId(item.emojiId) &&
    typeof item.fallback === "string" &&
    item.fallback.length > 0 &&
    item.fallback.length <= MAX_FALLBACK_CODE_UNITS
  )
}

export const readCustomEmojiLibrary = (
  storage: Pick<Storage, "getItem">,
): readonly CustomEmojiLibraryItem[] => {
  try {
    const serialized = storage.getItem(CUSTOM_EMOJI_LIBRARY_STORAGE_KEY)
    if (!serialized || serialized.length > 16_384) {
      return []
    }
    const parsed: unknown = JSON.parse(serialized)
    if (!Array.isArray(parsed)) {
      return []
    }
    const result: CustomEmojiLibraryItem[] = []
    const seen = new Set<string>()
    for (const candidate of parsed.slice(-CUSTOM_EMOJI_LIBRARY_LIMIT)) {
      if (isCustomEmojiLibraryItem(candidate) && !seen.has(candidate.emojiId)) {
        result.push({
          emojiId: candidate.emojiId,
          fallback: candidate.fallback,
        })
        seen.add(candidate.emojiId)
      }
    }
    return result
  } catch {
    return []
  }
}

const persistCustomEmojiLibrary = (
  storage: EmojiLibraryStorage,
  items: readonly CustomEmojiLibraryItem[],
): void => {
  try {
    storage.setItem(CUSTOM_EMOJI_LIBRARY_STORAGE_KEY, JSON.stringify(items))
  } catch {
    // Device storage may be unavailable, full, or blocked. Editing still works.
  }
}

export const addCustomEmojiToLibrary = (
  storage: EmojiLibraryStorage,
  item: CustomEmojiLibraryItem,
): readonly CustomEmojiLibraryItem[] => {
  if (
    !isCanonicalTelegramId(item.emojiId) ||
    item.fallback.length === 0 ||
    item.fallback.length > MAX_FALLBACK_CODE_UNITS
  ) {
    throw new TypeError("Invalid custom emoji library item")
  }
  const existing = readCustomEmojiLibrary(storage).filter(
    (candidate) => candidate.emojiId !== item.emojiId,
  )
  const next = [
    ...existing,
    { emojiId: item.emojiId, fallback: item.fallback },
  ].slice(-CUSTOM_EMOJI_LIBRARY_LIMIT)
  persistCustomEmojiLibrary(storage, next)
  return next
}

export const removeCustomEmojiFromLibrary = (
  storage: EmojiLibraryStorage,
  emojiId: string,
): readonly CustomEmojiLibraryItem[] => {
  const next = readCustomEmojiLibrary(storage).filter(
    (candidate) => candidate.emojiId !== emojiId,
  )
  persistCustomEmojiLibrary(storage, next)
  return next
}

const browserStorage = (): Storage | null => {
  if (typeof window === "undefined") {
    return null
  }
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export const CustomEmojiDialog = ({
  onInsert,
  onOpenChange,
  open,
}: CustomEmojiDialogProps) => {
  const t = useTranslations("telegramRichTextEditor")
  const [emojiId, setEmojiId] = useState("")
  const [fallback, setFallback] = useState("")
  const [library, setLibrary] = useState<readonly CustomEmojiLibraryItem[]>([])
  const [submitted, setSubmitted] = useState(false)

  useEffect(() => {
    if (!open) {
      return
    }
    setEmojiId("")
    setFallback("")
    setSubmitted(false)
    const storage = browserStorage()
    setLibrary(storage ? readCustomEmojiLibrary(storage) : [])
  }, [open])

  const validId = isCanonicalTelegramId(emojiId)
  const validFallback =
    fallback.length > 0 && fallback.length <= MAX_FALLBACK_CODE_UNITS

  const insert = (item: CustomEmojiLibraryItem): void => {
    onInsert(item)
    onOpenChange(false)
  }

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    setSubmitted(true)
    if (!(validId && validFallback)) {
      return
    }
    const item = { emojiId, fallback }
    const storage = browserStorage()
    if (storage) {
      setLibrary(addCustomEmojiToLibrary(storage, item))
    }
    insert(item)
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t("customEmoji.title")}</DialogTitle>
            <DialogDescription>
              {t("customEmoji.description")}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="telegram-custom-emoji-id">
                {t("customEmoji.idLabel")}
              </Label>
              <Input
                aria-describedby={
                  submitted && !validId
                    ? "telegram-custom-emoji-id-error"
                    : undefined
                }
                aria-invalid={submitted && !validId}
                autoComplete="off"
                id="telegram-custom-emoji-id"
                inputMode="numeric"
                onChange={(event) => setEmojiId(event.target.value)}
                value={emojiId}
              />
              {submitted && !validId && (
                <p
                  className="text-destructive text-sm"
                  id="telegram-custom-emoji-id-error"
                  role="alert"
                >
                  {t("customEmoji.idError")}
                </p>
              )}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="telegram-custom-emoji-fallback">
                {t("customEmoji.fallbackLabel")}
              </Label>
              <Input
                aria-describedby={
                  submitted && !validFallback
                    ? "telegram-custom-emoji-fallback-error"
                    : undefined
                }
                aria-invalid={submitted && !validFallback}
                id="telegram-custom-emoji-fallback"
                maxLength={MAX_FALLBACK_CODE_UNITS}
                onChange={(event) => setFallback(event.target.value)}
                value={fallback}
              />
              {submitted && !validFallback && (
                <p
                  className="text-destructive text-sm"
                  id="telegram-custom-emoji-fallback-error"
                  role="alert"
                >
                  {t("customEmoji.fallbackError")}
                </p>
              )}
            </div>
            {library.length > 0 && (
              <div className="grid gap-2">
                <p className="font-medium text-sm">{t("customEmoji.saved")}</p>
                <ul className="max-h-48 space-y-1 overflow-y-auto">
                  {library.map((item) => (
                    <li className="flex items-center gap-1" key={item.emojiId}>
                      <Button
                        className="min-w-0 flex-1 justify-start"
                        onClick={() => insert(item)}
                        type="button"
                        variant="outline"
                      >
                        <span aria-hidden="true">{item.fallback}</span>
                        <span className="truncate text-muted-foreground text-xs">
                          {item.emojiId}
                        </span>
                      </Button>
                      <Button
                        aria-label={t("customEmoji.remove", {
                          fallback: item.fallback,
                        })}
                        onClick={() => {
                          const storage = browserStorage()
                          if (storage) {
                            setLibrary(
                              removeCustomEmojiFromLibrary(
                                storage,
                                item.emojiId,
                              ),
                            )
                          }
                        }}
                        size="icon"
                        type="button"
                        variant="ghost"
                      >
                        <Trash2 aria-hidden="true" className="size-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              onClick={() => onOpenChange(false)}
              type="button"
              variant="ghost"
            >
              {t("actions.cancel")}
            </Button>
            <Button type="submit">{t("actions.insert")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
