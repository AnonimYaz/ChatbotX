"use client"

import type { BroadcastScheduleType } from "@chatbotx.io/database/partials"
import { InfoIcon } from "lucide-react"
import { useTranslations } from "next-intl"

export const TelegramBroadcastFormattingNotice = ({
  scheduleType,
}: {
  scheduleType: BroadcastScheduleType | undefined
}) => {
  const t = useTranslations()
  const deliveryKey =
    scheduleType === "future"
      ? "broadcasts.telegramFormatting.scheduled"
      : "broadcasts.telegramFormatting.sendNow"

  return (
    <div
      className="flex gap-3 rounded-lg border border-sky-200 bg-sky-50 p-4 text-sky-950 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100"
      role="note"
    >
      <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="space-y-1">
        <p className="font-medium text-sm">
          {t("broadcasts.telegramFormatting.title")}
        </p>
        <p className="text-sm">{t(deliveryKey)}</p>
        <p className="text-xs opacity-80">
          {t("broadcasts.telegramFormatting.compatibility")}
        </p>
      </div>
    </div>
  )
}
