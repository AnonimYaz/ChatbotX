import { getTelegramFileUrl } from "@chatbotx.io/integration-telegram"
import type { NextRequest } from "next/server"
import { getTelegramCustomEmojiPreviewSource } from "@/features/telegram/server/telegram-custom-emoji-pack-service"
import { proxyTelegramCustomEmojiPreview } from "@/features/telegram/server/telegram-custom-emoji-preview"
import {
  assertCurrentUserCanAccessChatbot,
  getCurrentUserId,
} from "@/lib/auth/utils"

type PreviewRouteParams = {
  workspaceId: string
  packId: string
  customEmojiId: string
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<PreviewRouteParams> },
) {
  const { workspaceId, packId, customEmojiId } = await params

  if (!(await getCurrentUserId())) {
    return new Response("Unauthorized", {
      status: 401,
      headers: { "cache-control": "private, no-store" },
    })
  }

  try {
    await assertCurrentUserCanAccessChatbot(workspaceId)
    const source = await getTelegramCustomEmojiPreviewSource({
      workspaceId,
      packId,
      customEmojiId,
    })
    return await proxyTelegramCustomEmojiPreview(source, {
      getFileUrl: getTelegramFileUrl,
      fetchFile: (url, init) => fetch(url, init),
    })
  } catch {
    return new Response("Not found", {
      status: 404,
      headers: { "cache-control": "private, no-store" },
    })
  }
}
