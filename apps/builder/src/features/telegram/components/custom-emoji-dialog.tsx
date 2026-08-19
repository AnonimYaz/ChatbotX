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
import { Clock3, Loader2, RefreshCw, Search, Star, Trash2 } from "lucide-react"
import Image from "next/image"
import { useTranslations } from "next-intl"
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react"
import { useWorkspaceId } from "@/hooks/routing"
import { client } from "@/lib/orpc/orpc"
import {
  type CustomEmojiPickerPreferences,
  filterCustomEmojiPacks,
  getCustomEmojiPreviewPath,
  readCustomEmojiPickerPreferences,
  recordRecentCustomEmoji,
  type TelegramCustomEmojiPickerItem,
  type TelegramCustomEmojiPickerPack,
  toggleFavoriteCustomEmoji,
} from "./custom-emoji-picker-state"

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

const EMPTY_PICKER_PREFERENCES: CustomEmojiPickerPreferences = {
  favoriteIds: [],
  recentIds: [],
}

type PickerSelection = Readonly<{
  packId: string
  item: TelegramCustomEmojiPickerItem
}>

const OpenCustomEmojiDialog = ({
  onInsert,
  onOpenChange,
  open,
}: CustomEmojiDialogProps) => {
  const t = useTranslations("telegramRichTextEditor")
  const workspaceId = useWorkspaceId()
  const [emojiId, setEmojiId] = useState("")
  const [fallback, setFallback] = useState("")
  const [library, setLibrary] = useState<readonly CustomEmojiLibraryItem[]>([])
  const [submitted, setSubmitted] = useState(false)
  const [packs, setPacks] = useState<readonly TelegramCustomEmojiPickerPack[]>(
    [],
  )
  const [preferences, setPreferences] = useState<CustomEmojiPickerPreferences>(
    EMPTY_PICKER_PREFERENCES,
  )
  const [packLink, setPackLink] = useState("")
  const [query, setQuery] = useState("")
  const [selectedView, setSelectedView] = useState("all")
  const [loadingPacks, setLoadingPacks] = useState(false)
  const [packMutation, setPackMutation] = useState<string | null>(null)
  const [packError, setPackError] = useState<string | null>(null)

  const loadPacks = useCallback(async () => {
    if (!workspaceId) {
      return
    }
    setLoadingPacks(true)
    setPackError(null)
    try {
      const result =
        await client.telegramCustomEmojiAPIs.listTelegramCustomEmojiPacksAPI({
          workspaceId,
        })
      setPacks(result.data)
    } catch {
      setPackError("customEmoji.packs.loadError")
    } finally {
      setLoadingPacks(false)
    }
  }, [workspaceId])

  useEffect(() => {
    if (!open) {
      return
    }
    setEmojiId("")
    setFallback("")
    setSubmitted(false)
    setPackLink("")
    setQuery("")
    setSelectedView("all")
    const storage = browserStorage()
    setLibrary(storage ? readCustomEmojiLibrary(storage) : [])
    setPreferences(
      storage && workspaceId
        ? readCustomEmojiPickerPreferences(storage, workspaceId)
        : EMPTY_PICKER_PREFERENCES,
    )
    loadPacks().catch(() => undefined)
  }, [loadPacks, open, workspaceId])

  const filteredPacks = useMemo(
    () => filterCustomEmojiPacks(packs, query),
    [packs, query],
  )
  const filteredSelections = useMemo(
    () =>
      filteredPacks.flatMap((pack) =>
        pack.emojis.map((item) => ({ packId: pack.id, item })),
      ),
    [filteredPacks],
  )
  const visibleSelections = useMemo((): readonly PickerSelection[] => {
    if (selectedView === "favorites") {
      const byId = new Map(
        filteredSelections.map((selection) => [
          selection.item.customEmojiId,
          selection,
        ]),
      )
      return preferences.favoriteIds.flatMap((id) => {
        const selection = byId.get(id)
        return selection ? [selection] : []
      })
    }
    if (selectedView === "recents") {
      const byId = new Map(
        filteredSelections.map((selection) => [
          selection.item.customEmojiId,
          selection,
        ]),
      )
      return preferences.recentIds.flatMap((id) => {
        const selection = byId.get(id)
        return selection ? [selection] : []
      })
    }
    if (selectedView !== "all") {
      return filteredSelections.filter(
        (selection) => selection.packId === selectedView,
      )
    }
    return filteredSelections
  }, [filteredSelections, preferences, selectedView])
  const selectedPack = packs.find((pack) => pack.id === selectedView)
  const favoriteIds = useMemo(
    () => new Set(preferences.favoriteIds),
    [preferences.favoriteIds],
  )

  const validId = isCanonicalTelegramId(emojiId)
  const validFallback =
    fallback.length > 0 && fallback.length <= MAX_FALLBACK_CODE_UNITS

  const insert = (item: CustomEmojiLibraryItem): void => {
    onInsert(item)
    onOpenChange(false)
  }

  const insertPickerEmoji = (selection: PickerSelection): void => {
    const storage = browserStorage()
    if (storage && workspaceId) {
      setPreferences((current) =>
        recordRecentCustomEmoji(
          storage,
          workspaceId,
          current,
          selection.item.customEmojiId,
        ),
      )
    }
    insert({
      emojiId: selection.item.customEmojiId,
      fallback: selection.item.fallback,
    })
  }

  const toggleFavorite = (customEmojiId: string): void => {
    const storage = browserStorage()
    if (!(storage && workspaceId)) {
      return
    }
    setPreferences((current) =>
      toggleFavoriteCustomEmoji(storage, workspaceId, current, customEmojiId),
    )
  }

  const submitManual = (event: FormEvent<HTMLFormElement>): void => {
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

  const submitPack = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!(workspaceId && packLink.trim())) {
      return
    }
    setPackMutation("import")
    setPackError(null)
    try {
      await client.telegramCustomEmojiAPIs.importTelegramCustomEmojiPackAPI({
        workspaceId,
        link: packLink.trim(),
      })
      setPackLink("")
      setSelectedView("all")
      await loadPacks()
    } catch {
      setPackError("customEmoji.packs.importError")
    } finally {
      setPackMutation(null)
    }
  }

  const refreshPack = async (packId: string) => {
    if (!workspaceId) {
      return
    }
    setPackMutation(packId)
    setPackError(null)
    try {
      await client.telegramCustomEmojiAPIs.refreshTelegramCustomEmojiPackAPI({
        workspaceId,
        packId,
      })
      await loadPacks()
    } catch {
      setPackError("customEmoji.packs.refreshError")
    } finally {
      setPackMutation(null)
    }
  }

  const deletePack = async (packId: string) => {
    if (!workspaceId) {
      return
    }
    setPackMutation(packId)
    setPackError(null)
    try {
      await client.telegramCustomEmojiAPIs.deleteTelegramCustomEmojiPackAPI({
        workspaceId,
        packId,
      })
      setSelectedView("all")
      await loadPacks()
    } catch {
      setPackError("customEmoji.packs.deleteError")
    } finally {
      setPackMutation(null)
    }
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("customEmoji.title")}</DialogTitle>
          <DialogDescription>{t("customEmoji.description")}</DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto py-1">
          <form className="flex gap-2" onSubmit={submitPack}>
            <div className="min-w-0 flex-1">
              <Label
                className="sr-only"
                htmlFor="telegram-custom-emoji-pack-link"
              >
                {t("customEmoji.packs.linkLabel")}
              </Label>
              <Input
                id="telegram-custom-emoji-pack-link"
                onChange={(event) => setPackLink(event.target.value)}
                placeholder={t("customEmoji.packs.linkPlaceholder")}
                value={packLink}
              />
            </div>
            <Button
              disabled={!packLink.trim() || packMutation === "import"}
              type="submit"
            >
              {packMutation === "import" && (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              )}
              {t("customEmoji.packs.add")}
            </Button>
          </form>

          {packError && (
            <p className="text-destructive text-sm" role="alert">
              {t(packError)}
            </p>
          )}

          {(packs.length > 0 || loadingPacks) && (
            <div className="rounded-lg border bg-muted/20">
              <div className="flex items-center gap-2 border-b p-2">
                <Search
                  aria-hidden="true"
                  className="size-4 text-muted-foreground"
                />
                <Input
                  aria-label={t("customEmoji.packs.search")}
                  className="h-8 border-0 bg-transparent shadow-none focus-visible:ring-0"
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("customEmoji.packs.search")}
                  value={query}
                />
              </div>

              <div className="flex gap-1 overflow-x-auto border-b p-2">
                <Button
                  onClick={() => setSelectedView("all")}
                  size="sm"
                  type="button"
                  variant={selectedView === "all" ? "secondary" : "ghost"}
                >
                  {t("customEmoji.packs.all")}
                </Button>
                <Button
                  onClick={() => setSelectedView("recents")}
                  size="sm"
                  type="button"
                  variant={selectedView === "recents" ? "secondary" : "ghost"}
                >
                  <Clock3 aria-hidden="true" className="size-4" />
                  {t("customEmoji.packs.recents")}
                </Button>
                <Button
                  onClick={() => setSelectedView("favorites")}
                  size="sm"
                  type="button"
                  variant={selectedView === "favorites" ? "secondary" : "ghost"}
                >
                  <Star aria-hidden="true" className="size-4" />
                  {t("customEmoji.packs.favorites")}
                </Button>
                {packs.map((pack) => (
                  <Button
                    className="shrink-0"
                    key={pack.id}
                    onClick={() => setSelectedView(pack.id)}
                    size="sm"
                    type="button"
                    variant={selectedView === pack.id ? "secondary" : "ghost"}
                  >
                    {pack.title}
                  </Button>
                ))}
              </div>

              {selectedPack && (
                <div className="flex items-center justify-between border-b px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-sm">
                      {selectedPack.title}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {t("customEmoji.packs.emojiCount", {
                        count: selectedPack.emojis.length,
                      })}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      aria-label={t("customEmoji.packs.refresh", {
                        title: selectedPack.title,
                      })}
                      disabled={packMutation === selectedPack.id}
                      onClick={() => refreshPack(selectedPack.id)}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <RefreshCw
                        aria-hidden="true"
                        className={`size-4 ${packMutation === selectedPack.id ? "animate-spin" : ""}`}
                      />
                    </Button>
                    <Button
                      aria-label={t("customEmoji.packs.delete", {
                        title: selectedPack.title,
                      })}
                      disabled={packMutation === selectedPack.id}
                      onClick={() => deletePack(selectedPack.id)}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </Button>
                  </div>
                </div>
              )}

              <div className="min-h-40 p-3">
                {loadingPacks && (
                  <div className="flex h-36 items-center justify-center text-muted-foreground text-sm">
                    <Loader2
                      aria-hidden="true"
                      className="me-2 size-4 animate-spin"
                    />
                    {t("customEmoji.packs.loading")}
                  </div>
                )}
                {!loadingPacks && visibleSelections.length > 0 && (
                  <div className="grid grid-cols-6 gap-2 sm:grid-cols-8 md:grid-cols-10">
                    {visibleSelections.map((selection) => {
                      const previewPath =
                        workspaceId && selection.item.previewFileId
                          ? getCustomEmojiPreviewPath({
                              workspaceId,
                              packId: selection.packId,
                              customEmojiId: selection.item.customEmojiId,
                            })
                          : null
                      const favorite = favoriteIds.has(
                        selection.item.customEmojiId,
                      )
                      return (
                        <div
                          className="group relative aspect-square"
                          key={`${selection.packId}:${selection.item.customEmojiId}`}
                        >
                          <Button
                            aria-label={t("customEmoji.packs.select", {
                              fallback: selection.item.fallback,
                            })}
                            className="relative size-full overflow-hidden p-1 text-xl"
                            data-custom-emoji-id={selection.item.customEmojiId}
                            onClick={() => insertPickerEmoji(selection)}
                            title={selection.item.fallback}
                            type="button"
                            variant="outline"
                          >
                            <span aria-hidden="true">
                              {selection.item.fallback}
                            </span>
                            {previewPath &&
                              selection.item.previewFormat === "image" && (
                                <Image
                                  alt=""
                                  className="absolute inset-1 size-[calc(100%-0.5rem)] object-contain"
                                  height={48}
                                  loading="lazy"
                                  onError={(event) => {
                                    event.currentTarget.hidden = true
                                  }}
                                  src={previewPath}
                                  unoptimized
                                  width={48}
                                />
                              )}
                            {previewPath &&
                              selection.item.previewFormat === "video" && (
                                <video
                                  autoPlay
                                  className="absolute inset-1 size-[calc(100%-0.5rem)] object-contain"
                                  loop
                                  muted
                                  playsInline
                                  src={previewPath}
                                />
                              )}
                          </Button>
                          <Button
                            aria-label={
                              favorite
                                ? t("customEmoji.packs.unfavorite", {
                                    fallback: selection.item.fallback,
                                  })
                                : t("customEmoji.packs.favorite", {
                                    fallback: selection.item.fallback,
                                  })
                            }
                            className={`absolute -end-1 -top-1 size-5 rounded-full p-0 ${favorite ? "opacity-100" : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"}`}
                            onClick={() =>
                              toggleFavorite(selection.item.customEmojiId)
                            }
                            type="button"
                            variant={favorite ? "default" : "secondary"}
                          >
                            <Star
                              aria-hidden="true"
                              className={`size-3 ${favorite ? "fill-current" : ""}`}
                            />
                          </Button>
                        </div>
                      )
                    })}
                  </div>
                )}
                {!loadingPacks && visibleSelections.length === 0 && (
                  <div className="flex h-36 items-center justify-center text-center text-muted-foreground text-sm">
                    {packs.length === 0
                      ? t("customEmoji.packs.empty")
                      : t("customEmoji.packs.noResults")}
                  </div>
                )}
              </div>
            </div>
          )}

          <details className="rounded-lg border p-3">
            <summary className="cursor-pointer font-medium text-sm">
              {t("customEmoji.manual.title")}
            </summary>
            <form className="grid gap-4 pt-4" onSubmit={submitManual}>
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
                  <p className="font-medium text-sm">
                    {t("customEmoji.saved")}
                  </p>
                  <ul className="max-h-36 space-y-1 overflow-y-auto">
                    {library.map((item) => (
                      <li
                        className="flex items-center gap-1"
                        key={item.emojiId}
                      >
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
              <div className="flex justify-end">
                <Button type="submit">{t("actions.insert")}</Button>
              </div>
            </form>
          </details>
        </div>

        <DialogFooter>
          <Button
            onClick={() => onOpenChange(false)}
            type="button"
            variant="ghost"
          >
            {t("actions.cancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export const CustomEmojiDialog = (props: CustomEmojiDialogProps) =>
  props.open ? <OpenCustomEmojiDialog {...props} /> : null
