"use client"

import { TiptapEditorField } from "@/components/tiptap/tiptap-editor-field"
import { ButtonGroupEditor } from "../button/editor"
import { TelegramFlowMessageOptionsField } from "../telegram-message-options-field"

type SendTextStepEditorProps = {
  parentName: string
}

const SendTextStepEditor = (props: SendTextStepEditorProps) => {
  const { parentName } = props

  return (
    <div className="items-center justify-center overflow-hidden rounded-lg">
      <div className="bg-secondary px-4 py-2">
        <TiptapEditorField includeCouponVariables name={`${parentName}.text`} />
      </div>

      <div className="bg-slate-200 px-3 py-2 dark:bg-neutral-900">
        <ButtonGroupEditor parentName={`${parentName}.buttons`} />
      </div>
      <div className="border-t bg-background px-3 py-2">
        <TelegramFlowMessageOptionsField
          hasFiles={false}
          parentName={parentName}
          textName={`${parentName}.text`}
        />
      </div>
    </div>
  )
}

export default SendTextStepEditor
