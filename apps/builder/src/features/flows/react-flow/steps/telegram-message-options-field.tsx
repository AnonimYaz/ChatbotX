"use client"

import {
  type TelegramMessageOptions as TelegramMessageOptionsContract,
  telegramMessageOptionsSchema,
} from "@chatbotx.io/flow-config"
import { useFormContext, useWatch } from "react-hook-form"
import { TelegramMessageOptions } from "@/features/telegram/components/telegram-message-options"

type TelegramFlowMessageOptionsFieldProps = Readonly<{
  hasFiles: boolean
  parentName: string
  textName?: string
}>

type TelegramOptionsControlProps = Readonly<{
  hasFiles: boolean
  onTextChange: (value: string) => void
  parentName: string
  text: string
}>

const TelegramOptionsControl = ({
  hasFiles,
  onTextChange,
  parentName,
  text,
}: TelegramOptionsControlProps) => {
  const { control, setValue } = useFormContext()
  const rawOptions = useWatch({
    control,
    name: `${parentName}.telegram`,
  })
  const value = telegramMessageOptionsSchema.safeParse(rawOptions).data

  const updateOptions = (
    options: TelegramMessageOptionsContract | undefined,
  ): void => {
    setValue(`${parentName}.telegram`, options, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: true,
    })
  }

  return (
    <TelegramMessageOptions
      draftKey={parentName}
      hasFiles={hasFiles}
      onChange={updateOptions}
      onTextChange={onTextChange}
      text={text}
      value={value}
    />
  )
}

const TelegramOptionsWithText = ({
  hasFiles,
  parentName,
  textName,
}: Required<TelegramFlowMessageOptionsFieldProps>) => {
  const { control, setValue } = useFormContext()
  const watchedText = useWatch({ control, name: textName })
  const text = typeof watchedText === "string" ? watchedText : ""

  const updateText = (nextText: string): void => {
    setValue(textName, nextText, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: true,
    })
  }

  return (
    <TelegramOptionsControl
      hasFiles={hasFiles}
      onTextChange={updateText}
      parentName={parentName}
      text={text}
    />
  )
}

export const TelegramFlowMessageOptionsField = ({
  hasFiles,
  parentName,
  textName,
}: TelegramFlowMessageOptionsFieldProps) =>
  textName ? (
    <TelegramOptionsWithText
      hasFiles={hasFiles}
      parentName={parentName}
      textName={textName}
    />
  ) : (
    <TelegramOptionsControl
      hasFiles={hasFiles}
      onTextChange={() => undefined}
      parentName={parentName}
      text=""
    />
  )
