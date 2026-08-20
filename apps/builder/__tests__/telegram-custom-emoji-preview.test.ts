import { describe, expect, test, vi } from "vitest"
import { proxyTelegramCustomEmojiPreview } from "../src/features/telegram/server/telegram-custom-emoji-preview"

const source = {
  auth: {
    authType: "secretText" as const,
    secretText: "123456789:TEST_ONLY_BOT_TOKEN",
  },
  fileId: "thumbnail-file",
  format: "image" as const,
}

const createDeps = (response: Response) => ({
  fetchFile: vi.fn(async () => response),
  getFileUrl: vi.fn(
    async () =>
      "https://api.telegram.org/file/bot123456789:TEST_ONLY_BOT_TOKEN/stickers/thumbnail.webp",
  ),
})

describe("Telegram custom emoji preview proxy", () => {
  test("returns a private token-free image response", async () => {
    const deps = createDeps(
      new Response(new Uint8Array([1, 2, 3]), {
        headers: { "content-type": "image/webp", "content-length": "3" },
      }),
    )

    const response = await proxyTelegramCustomEmojiPreview(source, deps)

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("image/webp")
    expect(response.headers.get("cache-control")).toBe(
      "private, max-age=86400, stale-while-revalidate=604800",
    )
    expect(response.headers.get("x-content-type-options")).toBe("nosniff")
    expect(await response.arrayBuffer()).toEqual(
      new Uint8Array([1, 2, 3]).buffer,
    )
    const responseHeaders = [
      response.headers.get("cache-control"),
      response.headers.get("content-type"),
      response.headers.get("x-content-type-options"),
    ].join("\n")
    expect(responseHeaders).not.toContain(source.auth.secretText)
    expect(deps.fetchFile).toHaveBeenCalledWith(
      expect.stringContaining("api.telegram.org/file/bot"),
      expect.objectContaining({ redirect: "error" }),
    )
  })

  test("detects a Telegram WebP preview served as generic binary data", async () => {
    const webpHeader = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ])
    const deps = createDeps(
      new Response(webpHeader, {
        headers: {
          "content-type": "application/octet-stream",
          "content-length": String(webpHeader.byteLength),
        },
      }),
    )

    const response = await proxyTelegramCustomEmojiPreview(source, deps)

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("image/webp")
    expect(await response.arrayBuffer()).toEqual(webpHeader.buffer)
  })

  test("rejects generic binary data without a recognized preview signature", async () => {
    const binary = new Uint8Array([1, 2, 3, 4])
    const deps = createDeps(
      new Response(binary, {
        headers: {
          "content-type": "application/octet-stream",
          "content-length": String(binary.byteLength),
        },
      }),
    )

    await expect(
      proxyTelegramCustomEmojiPreview(source, deps),
    ).rejects.toThrowError("Unsupported Telegram preview content type")
  })

  test("rejects an unexpected upstream content type", async () => {
    const deps = createDeps(
      new Response("<html>no</html>", {
        headers: { "content-type": "text/html" },
      }),
    )

    await expect(
      proxyTelegramCustomEmojiPreview(source, deps),
    ).rejects.toThrowError("Unsupported Telegram preview content type")
  })

  test("rejects an oversized upstream response before reading it", async () => {
    const deps = createDeps(
      new Response(new Uint8Array([1]), {
        headers: {
          "content-type": "image/webp",
          "content-length": "2000001",
        },
      }),
    )

    await expect(
      proxyTelegramCustomEmojiPreview(source, deps),
    ).rejects.toThrowError("Telegram preview is too large")
  })

  test("stops reading a chunked response as soon as it exceeds the limit", async () => {
    let pulls = 0
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          pulls += 1
          if (pulls === 1) {
            controller.enqueue(new Uint8Array(1_500_000))
            return
          }
          if (pulls === 2) {
            controller.enqueue(new Uint8Array(600_001))
            return
          }
          throw new Error("read past the byte limit")
        },
      },
      { highWaterMark: 0 },
    )
    const deps = createDeps(
      new Response(stream, { headers: { "content-type": "image/webp" } }),
    )

    await expect(
      proxyTelegramCustomEmojiPreview(source, deps),
    ).rejects.toThrowError("Telegram preview is too large")
    expect(pulls).toBe(2)
  })

  test("rejects non-Telegram file origins", async () => {
    const deps = createDeps(
      new Response(new Uint8Array([1]), {
        headers: { "content-type": "image/webp" },
      }),
    )
    deps.getFileUrl.mockResolvedValueOnce(
      "https://attacker.example/telegram-preview.webp",
    )

    await expect(
      proxyTelegramCustomEmojiPreview(source, deps),
    ).rejects.toThrowError("Invalid Telegram preview URL")
    expect(deps.fetchFile).not.toHaveBeenCalled()
  })
})
