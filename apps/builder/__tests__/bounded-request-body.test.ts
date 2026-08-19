import { describe, expect, test } from "vitest"
import { readBoundedRequestBody } from "@/lib/http/bounded-request-body"

describe("readBoundedRequestBody", () => {
  test("rebuilds a request-shaped object without reading private Request state", async () => {
    const payload = JSON.stringify({ path: ["conversations", "list"] })
    const bytes = new TextEncoder().encode(payload)
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes)
        controller.close()
      },
    })
    const foreignRequest = {
      body,
      headers: new Headers({
        "content-length": String(bytes.byteLength),
        "content-type": "application/json",
        cookie: "session=preserved",
      }),
      method: "POST",
      signal: new AbortController().signal,
      url: "https://example.test/rpc/conversations/list",
    } as unknown as Request

    const result = await readBoundedRequestBody(foreignRequest)

    expect(result).toBeInstanceOf(Request)
    expect(result).not.toBeInstanceOf(Response)
    if (result instanceof Response) {
      throw new Error("Expected a reconstructed Request")
    }
    expect(result.method).toBe("POST")
    expect(result.url).toBe(foreignRequest.url)
    expect(result.headers.get("content-type")).toBe("application/json")
    expect(result.headers.get("cookie")).toBe("session=preserved")
    expect(await result.text()).toBe(payload)
  })
})
