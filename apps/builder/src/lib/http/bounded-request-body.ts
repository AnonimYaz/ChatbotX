const MAX_REQUEST_BODY_BYTES = 20 * 1024 * 1024

const requestEntityTooLarge = () =>
  new Response("Request body too large", { status: 413 })

const parseContentLength = (request: Request): number | undefined => {
  const rawContentLength = request.headers.get("content-length")
  if (rawContentLength === null) {
    return
  }

  const contentLength = Number(rawContentLength)
  return Number.isFinite(contentLength) && contentLength >= 0
    ? contentLength
    : undefined
}

const bridgeAbortSignal = (source: AbortSignal): AbortSignal => {
  const controller = new AbortController()
  if (source.aborted) {
    controller.abort(source.reason)
  } else {
    source.addEventListener("abort", () => controller.abort(source.reason), {
      once: true,
    })
  }
  return controller.signal
}

export const readBoundedRequestBody = async (
  request: Request,
): Promise<Request | Response> => {
  const contentLength = parseContentLength(request)
  if (contentLength !== undefined && contentLength > MAX_REQUEST_BODY_BYTES) {
    await request.body?.cancel().catch(() => undefined)
    return requestEntityTooLarge()
  }

  if (request.body === null) {
    return request
  }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }

      totalBytes += value.byteLength
      if (totalBytes > MAX_REQUEST_BODY_BYTES) {
        await reader.cancel().catch(() => undefined)
        return requestEntityTooLarge()
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const body = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }

  return new Request(request.url, {
    body,
    headers: request.headers,
    method: request.method,
    signal: bridgeAbortSignal(request.signal),
  })
}
