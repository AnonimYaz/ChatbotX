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
import { useTranslations } from "next-intl"
import { type FormEvent, useEffect, useState } from "react"

export const TELEGRAM_DATE_TIME_FORMATS = [
  "r",
  "T",
  "D",
  "DT",
  "w",
  "wT",
  "wD",
  "wDT",
] as const

export type TelegramDateTimeFormat = (typeof TELEGRAM_DATE_TIME_FORMATS)[number]

export type TelegramDateTimeValue = Readonly<{
  fallback: string
  format: TelegramDateTimeFormat
  unix: number
}>

export type DateTimeDialogProps = Readonly<{
  onInsert: (value: TelegramDateTimeValue) => void
  onOpenChange: (open: boolean) => void
  open: boolean
}>

const TELEGRAM_DATE_TIME_FORMAT_SET = new Set<string>(
  TELEGRAM_DATE_TIME_FORMATS,
)
const UNSIGNED_INTEGER = /^(?:0|[1-9][0-9]*)$/u

export const isTelegramDateTimeFormat = (
  value: string,
): value is TelegramDateTimeFormat => TELEGRAM_DATE_TIME_FORMAT_SET.has(value)

const isSafeUnixTimestamp = (value: string): boolean => {
  if (!UNSIGNED_INTEGER.test(value)) {
    return false
  }
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= 0
}

export const DateTimeDialog = ({
  onInsert,
  onOpenChange,
  open,
}: DateTimeDialogProps) => {
  const t = useTranslations("telegramRichTextEditor")
  const [unix, setUnix] = useState("")
  const [format, setFormat] = useState<TelegramDateTimeFormat>("r")
  const [fallback, setFallback] = useState("")
  const [submitted, setSubmitted] = useState(false)

  useEffect(() => {
    if (open) {
      setUnix("")
      setFormat("r")
      setFallback("")
      setSubmitted(false)
    }
  }, [open])

  const validUnix = isSafeUnixTimestamp(unix)
  const validFallback = fallback.length > 0

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    setSubmitted(true)
    if (!(validUnix && validFallback)) {
      return
    }
    onInsert({ fallback, format, unix: Number(unix) })
    onOpenChange(false)
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{t("dateTime.title")}</DialogTitle>
            <DialogDescription>{t("dateTime.description")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="telegram-date-time-unix">
                {t("dateTime.unixLabel")}
              </Label>
              <Input
                aria-describedby={
                  submitted && !validUnix
                    ? "telegram-date-time-unix-error"
                    : undefined
                }
                aria-invalid={submitted && !validUnix}
                autoComplete="off"
                id="telegram-date-time-unix"
                inputMode="numeric"
                onChange={(event) => setUnix(event.target.value)}
                value={unix}
              />
              {submitted && !validUnix && (
                <p
                  className="text-destructive text-sm"
                  id="telegram-date-time-unix-error"
                  role="alert"
                >
                  {t("dateTime.unixError")}
                </p>
              )}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="telegram-date-time-format">
                {t("dateTime.formatLabel")}
              </Label>
              <select
                className="h-9 rounded-md border bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                id="telegram-date-time-format"
                onChange={(event) => {
                  if (isTelegramDateTimeFormat(event.target.value)) {
                    setFormat(event.target.value)
                  }
                }}
                value={format}
              >
                {TELEGRAM_DATE_TIME_FORMATS.map((candidate) => (
                  <option key={candidate} value={candidate}>
                    {t(`dateTime.formats.${candidate}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="telegram-date-time-fallback">
                {t("dateTime.fallbackLabel")}
              </Label>
              <Input
                aria-describedby={
                  submitted && !validFallback
                    ? "telegram-date-time-fallback-error"
                    : undefined
                }
                aria-invalid={submitted && !validFallback}
                id="telegram-date-time-fallback"
                onChange={(event) => setFallback(event.target.value)}
                value={fallback}
              />
              {submitted && !validFallback && (
                <p
                  className="text-destructive text-sm"
                  id="telegram-date-time-fallback-error"
                  role="alert"
                >
                  {t("dateTime.fallbackError")}
                </p>
              )}
            </div>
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
