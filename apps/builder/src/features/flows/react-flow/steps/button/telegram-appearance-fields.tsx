"use client"

import { SelectField } from "@chatbotx.io/ui/components/form/select-field"
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@chatbotx.io/ui/components/ui/form"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { useTranslations } from "next-intl"
import { useFormContext } from "react-hook-form"

const TELEGRAM_BUTTON_STYLES = ["primary", "success", "danger"] as const

export const TelegramButtonAppearanceFields = () => {
  const t = useTranslations("telegramMessageOptions")
  const { control } = useFormContext()

  return (
    <fieldset className="space-y-3 rounded-lg border p-3">
      <legend className="px-1 font-medium text-sm">
        {t("buttonAppearance.title")}
      </legend>
      <SelectField
        allowClear
        clearLabel={t("buttonAppearance.default")}
        label={t("buttonAppearance.style")}
        name="telegram.style"
        options={TELEGRAM_BUTTON_STYLES.map((style) => ({
          label: t(`buttonAppearance.styles.${style}`),
          value: style,
        }))}
        placeholder={t("buttonAppearance.default")}
      />
      <FormField
        control={control}
        name="telegram.iconCustomEmojiId"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("buttonAppearance.customEmojiId")}</FormLabel>
            <FormControl>
              <Input
                aria-label={t("buttonAppearance.customEmojiId")}
                data-name="telegram.iconCustomEmojiId"
                onBlur={field.onBlur}
                onChange={(event) =>
                  field.onChange(event.target.value || undefined)
                }
                ref={field.ref}
                value={field.value ?? ""}
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <p className="text-muted-foreground text-xs">
        {t("buttonAppearance.description")}
      </p>
    </fieldset>
  )
}
