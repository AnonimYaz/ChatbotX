// @vitest-environment node

import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  openAPIHandle: vi.fn(),
  rpcHandle: vi.fn(),
}))

vi.mock("@orpc/openapi/fetch", () => ({
  OpenAPIHandler: class OpenAPIHandler {
    handle = mocks.openAPIHandle
  },
}))

vi.mock("@orpc/server/fetch", () => ({
  RPCHandler: class RPCHandler {
    handle = mocks.rpcHandle
  },
}))

vi.mock("@orpc/json-schema", () => ({
  SmartCoercionPlugin: class SmartCoercionPlugin {},
}))

vi.mock("@orpc/openapi/plugins", () => ({
  OpenAPIReferencePlugin: class OpenAPIReferencePlugin {},
}))

vi.mock("@orpc/server", () => ({
  onError: vi.fn((callback) => callback),
}))

vi.mock("@orpc/server/plugins", () => ({
  BatchHandlerPlugin: class BatchHandlerPlugin {},
}))

vi.mock("@orpc/zod/zod4", () => ({
  ZodToJsonSchemaConverter: class ZodToJsonSchemaConverter {},
}))

vi.mock("@/lib/log", () => ({
  logger: { error: vi.fn() },
}))

vi.mock("@/routers", () => ({ router: {} }))

const openAPIRoute = await import("../src/app/api/[[...rest]]/route")
const rpcRoute = await import("../src/app/rpc/[[...rest]]/route")

const MAX_REQUEST_BODY_BYTES = 20 * 1024 * 1024

const createStreamingRequest = (
  url: string,
  chunks: Uint8Array[],
  headers?: HeadersInit,
  signal?: AbortSignal,
) =>
  new Request(url, {
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) {
          controller.enqueue(chunk)
        }
        controller.close()
      },
    }),
    // Node's fetch implementation requires duplex for a streamed request body.
    duplex: "half",
    headers,
    method: "POST",
    signal,
  } as RequestInit)

describe.each([
  ["OpenAPI", openAPIRoute.POST, mocks.openAPIHandle],
  ["RPC", rpcRoute.POST, mocks.rpcHandle],
] as const)("%s request body limit", (_label, handleRoute, handleORPC) => {
  beforeEach(() => {
    vi.clearAllMocks()
    handleORPC.mockResolvedValue({ response: new Response("ok") })
  })

  test("rejects an oversized declared Content-Length before oRPC parsing", async () => {
    const request = new Request("https://example.com/api/messages", {
      body: "x",
      headers: { "content-length": String(MAX_REQUEST_BODY_BYTES + 1) },
      method: "POST",
    })

    const response = await handleRoute(request)

    expect(response.status).toBe(413)
    expect(handleORPC).not.toHaveBeenCalled()
  })

  test("incrementally rejects an oversized streamed body before oRPC parsing", async () => {
    const request = createStreamingRequest("https://example.com/api/messages", [
      new Uint8Array(MAX_REQUEST_BODY_BYTES),
      new Uint8Array(1),
    ])

    const response = await handleRoute(request)

    expect(response.status).toBe(413)
    expect(handleORPC).not.toHaveBeenCalled()
  })

  test("reconstructs an accepted body while preserving method, headers, and signal", async () => {
    const controller = new AbortController()
    const request = createStreamingRequest(
      "https://example.com/api/messages",
      [new TextEncoder().encode("bounded body")],
      { "x-request-id": "request-1" },
      controller.signal,
    )

    const response = await handleRoute(request)

    expect(response.status).toBe(200)
    const forwarded = handleORPC.mock.calls[0]?.[0] as Request
    expect(forwarded).not.toBe(request)
    expect(forwarded.method).toBe("POST")
    expect(forwarded.headers.get("x-request-id")).toBe("request-1")
    expect(await forwarded.text()).toBe("bounded body")
    controller.abort()
    expect(forwarded.signal.aborted).toBe(true)
  })
})

test.each([
  ["OpenAPI", openAPIRoute.GET, mocks.openAPIHandle],
  ["RPC", rpcRoute.GET, mocks.rpcHandle],
] as const)("%s forwards GET requests unchanged", async (_label, handleRoute, handleORPC) => {
  vi.clearAllMocks()
  handleORPC.mockResolvedValue({ response: new Response("ok") })
  const request = new Request("https://example.com/api/messages")

  await handleRoute(request)

  expect(handleORPC.mock.calls[0]?.[0]).toBe(request)
})
