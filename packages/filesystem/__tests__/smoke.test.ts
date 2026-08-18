import { beforeEach, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
}))

vi.hoisted(() => {
  process.env.S3_BUCKET = "test-bucket"
  process.env.S3_REGION = "us-east-1"
})

vi.mock("@aws-sdk/client-s3", () => {
  class Command {
    readonly input: Record<string, unknown>

    constructor(input: Record<string, unknown>) {
      this.input = input
    }
  }

  return {
    CopyObjectCommand: class CopyObjectCommand extends Command {},
    DeleteObjectCommand: class DeleteObjectCommand extends Command {},
    GetObjectCommand: class GetObjectCommand extends Command {},
    HeadObjectCommand: class HeadObjectCommand extends Command {},
    ListObjectsV2Command: class ListObjectsV2Command extends Command {},
    PutObjectCommand: class PutObjectCommand extends Command {},
    S3Client: class S3Client {
      send = mocks.send
    },
  }
})

import {
  RECOVERABLE_UPLOAD_CLEANUP_GRACE_MS,
  uploader,
} from "../src/lib/uploader"

const uploadBody = Buffer.from([1, 2, 3])
const uploadOptions = {
  ACL: "public-read" as const,
  ContentType: "image/jpeg",
}
const privateStagingPathPattern = /^_private\/upload-staging\/[\da-f-]+$/
const privateStagingPrefixPattern = /^_private\/upload-staging\//
const publicDestinationPathPattern =
  /^public\/ws\/workspace-1\/telegram\/[\da-f-]+$/
const publicPrefixPattern = /^public\//

const createDeadline = (durationMs = 100) => ({
  deadlineAt: Date.now() + durationMs,
  signal: new AbortController().signal,
})

beforeEach(() => {
  mocks.send.mockReset()
  mocks.send.mockResolvedValue({})
  vi.useRealTimers()
})

test("filesystem uploader advertises recoverable deadline support", () => {
  expect(uploader.supportsUploadDeadline).toBe(true)
})

test("recoverable public uploads stage outside the public prefix", async () => {
  const result = await uploader.putObjectWithDeadline(
    "public/ws/workspace-1/telegram",
    uploadBody,
    uploadOptions,
    createDeadline(10_000),
  )

  const [stageCall, promoteCall, cleanupCall] = mocks.send.mock.calls
  expect(stageCall?.[0].constructor.name).toBe("PutObjectCommand")
  expect(stageCall?.[0].input).toEqual(
    expect.objectContaining({
      Bucket: "test-bucket",
      ContentType: "image/jpeg",
      Key: expect.stringMatching(privateStagingPathPattern),
    }),
  )
  expect(String(stageCall?.[0].input.Key)).not.toMatch(publicPrefixPattern)
  expect(stageCall?.[0].input).not.toHaveProperty("ACL")
  expect(stageCall?.[1]).toEqual({ abortSignal: expect.any(AbortSignal) })

  expect(promoteCall?.[0].constructor.name).toBe("CopyObjectCommand")
  expect(promoteCall?.[0].input).toEqual(
    expect.objectContaining({
      ACL: "public-read",
      Bucket: "test-bucket",
      Key: result.path,
    }),
  )
  expect(result.path).toMatch(publicDestinationPathPattern)
  expect(promoteCall?.[1]).toEqual({ abortSignal: expect.any(AbortSignal) })
  expect(cleanupCall?.[0].constructor.name).toBe("DeleteObjectCommand")
  expect(cleanupCall?.[1]).toEqual({ abortSignal: expect.any(AbortSignal) })
})

test("recoverable upload options cannot override uploader-owned staging", async () => {
  await uploader.putObjectWithDeadline(
    "public/ws/workspace-1/telegram",
    uploadBody,
    {
      ...uploadOptions,
      Body: Buffer.from([9, 9, 9]),
      Bucket: "caller-bucket",
      Key: "public/pre-existing",
    },
    createDeadline(10_000),
  )

  const [stageCall] = mocks.send.mock.calls
  expect(stageCall?.[0].input).toEqual(
    expect.objectContaining({
      Body: uploadBody,
      Bucket: "test-bucket",
      Key: expect.stringMatching(privateStagingPathPattern),
    }),
  )
})

test("wall-clock expiry after staging prevents promotion and success", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] })
  const deadline = createDeadline()
  mocks.send.mockImplementation((command) => {
    if (command.constructor.name === "PutObjectCommand") {
      vi.setSystemTime(deadline.deadlineAt + 1)
    }
    return Promise.resolve({})
  })

  const outcome = await uploader
    .putObjectWithDeadline(
      "public/ws/workspace-1/telegram",
      uploadBody,
      uploadOptions,
      deadline,
    )
    .then(
      () => "resolved",
      () => "rejected",
    )

  expect(outcome).toBe("rejected")
  expect(
    mocks.send.mock.calls.some(
      ([command]) => command.constructor.name === "CopyObjectCommand",
    ),
  ).toBe(false)
})

test("wall-clock expiry during cleanup prevents upload success", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] })
  const deadline = createDeadline()
  mocks.send.mockImplementation((command) => {
    if (command.constructor.name === "DeleteObjectCommand") {
      vi.setSystemTime(deadline.deadlineAt + 1)
    }
    return Promise.resolve({})
  })

  const outcome = await uploader
    .putObjectWithDeadline(
      "public/ws/workspace-1/telegram",
      uploadBody,
      uploadOptions,
      deadline,
    )
    .then(
      () => "resolved",
      () => "rejected",
    )

  expect(outcome).toBe("rejected")
  const copyCall = mocks.send.mock.calls.find(
    ([command]) => command.constructor.name === "CopyObjectCommand",
  )
  const deletedKeys = mocks.send.mock.calls
    .filter(([command]) => command.constructor.name === "DeleteObjectCommand")
    .map(([command]) => command.input.Key)
  expect(deletedKeys).toContain(copyCall?.[0].input.Key)
})

test("abort rejection with a delayed public commit requires reconciliation", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] })
  const objects = new Set<string>()
  const deletedKeys: string[] = []
  mocks.send.mockImplementation((command, options) => {
    const key = String(command.input.Key)
    if (command.constructor.name === "PutObjectCommand") {
      objects.add(key)
      return Promise.resolve({})
    }
    if (command.constructor.name === "CopyObjectCommand") {
      return new Promise((_resolve, reject) => {
        options.abortSignal.addEventListener(
          "abort",
          () => {
            reject(options.abortSignal.reason)
            setTimeout(() => objects.add(key), 1)
          },
          { once: true },
        )
      })
    }
    if (command.constructor.name === "DeleteObjectCommand") {
      deletedKeys.push(key)
      objects.delete(key)
    }
    return Promise.resolve({})
  })

  const rejection = uploader
    .putObjectWithDeadline(
      "public/ws/workspace-1/telegram",
      uploadBody,
      uploadOptions,
      createDeadline(),
    )
    .catch((error: unknown) => error)

  await vi.advanceTimersByTimeAsync(100)
  const error = await rejection
  const copyCall = mocks.send.mock.calls.find(
    ([command]) => command.constructor.name === "CopyObjectCommand",
  )
  const destinationPath = String(copyCall?.[0].input.Key)
  expect(deletedKeys).toContain(destinationPath)

  await vi.advanceTimersByTimeAsync(1)
  expect(objects).toContain(destinationPath)
  expect(error).toMatchObject({
    reconciliation: {
      cleanupRequired: expect.arrayContaining([destinationPath]),
      destinationPath,
      stagingPath: expect.stringMatching(privateStagingPathPattern),
    },
  })
})

test("stalled promotion aborts and settles within the upload deadline", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] })
  mocks.send.mockImplementation((command) =>
    command.constructor.name === "CopyObjectCommand"
      ? new Promise(() => undefined)
      : Promise.resolve({}),
  )

  const uploadPromise = uploader.putObjectWithDeadline(
    "public/ws/workspace-1/telegram",
    uploadBody,
    uploadOptions,
    createDeadline(),
  )
  let settled = false
  const rejection = uploadPromise.catch((error: unknown) => {
    settled = true
    return error
  })

  await vi.advanceTimersByTimeAsync(100)
  await vi.advanceTimersByTimeAsync(0)

  expect(settled).toBe(true)
  const error = await rejection
  expect(error).toMatchObject({
    reconciliation: {
      cleanupRequired: [expect.stringMatching(publicDestinationPathPattern)],
    },
  })
  const copyCall = mocks.send.mock.calls.find(
    ([command]) => command.constructor.name === "CopyObjectCommand",
  )
  expect(copyCall?.[1].abortSignal.aborted).toBe(true)
})

test("stalled cleanup fails bounded with a reconciliation record", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] })
  mocks.send.mockImplementation((command) => {
    if (command.constructor.name === "DeleteObjectCommand") {
      return new Promise(() => undefined)
    }
    return Promise.resolve({})
  })

  const uploadPromise = uploader.putObjectWithDeadline(
    "public/ws/workspace-1/telegram",
    uploadBody,
    uploadOptions,
    createDeadline(100),
  )
  const rejection = uploadPromise.catch((error: unknown) => error)

  await vi.advanceTimersByTimeAsync(
    100 + 2 * RECOVERABLE_UPLOAD_CLEANUP_GRACE_MS,
  )
  const error = await rejection

  expect(error).toMatchObject({
    reconciliation: {
      destinationPath: expect.stringMatching(publicDestinationPathPattern),
      stagingPath: expect.stringMatching(privateStagingPathPattern),
    },
  })
})

test("failed promotion never compensates a pre-existing destination", async () => {
  const copyError = new Error("copy response lost")
  const preExistingPath = "public/ws/workspace-1/telegram/pre-existing"
  mocks.send.mockImplementation((command) =>
    command.constructor.name === "CopyObjectCommand"
      ? Promise.reject(copyError)
      : Promise.resolve({}),
  )

  await expect(
    uploader.putObjectWithDeadline(
      "public/ws/workspace-1/telegram",
      uploadBody,
      uploadOptions,
      createDeadline(10_000),
    ),
  ).rejects.toBe(copyError)

  const copyCall = mocks.send.mock.calls.find(
    ([command]) => command.constructor.name === "CopyObjectCommand",
  )
  const deleteCalls = mocks.send.mock.calls.filter(
    ([command]) => command.constructor.name === "DeleteObjectCommand",
  )
  expect(copyCall?.[0].input.Key).not.toBe(preExistingPath)
  expect(deleteCalls.map(([command]) => command.input.Key)).not.toContain(
    preExistingPath,
  )
  expect(deleteCalls.map(([command]) => command.input.Key)).toContain(
    copyCall?.[0].input.Key,
  )
})

test("a storage rejection without an error value still fails safely", async () => {
  mocks.send.mockImplementation((command) =>
    command.constructor.name === "CopyObjectCommand"
      ? Promise.reject(undefined)
      : Promise.resolve({}),
  )

  const outcome = await uploader
    .putObjectWithDeadline(
      "public/ws/workspace-1/telegram",
      uploadBody,
      uploadOptions,
      createDeadline(10_000),
    )
    .then(
      () => "resolved",
      () => "rejected",
    )

  expect(outcome).toBe("rejected")
  const copyCall = mocks.send.mock.calls.find(
    ([command]) => command.constructor.name === "CopyObjectCommand",
  )
  const deletedKeys = mocks.send.mock.calls
    .filter(([command]) => command.constructor.name === "DeleteObjectCommand")
    .map(([command]) => command.input.Key)
  expect(deletedKeys).toContain(copyCall?.[0].input.Key)
})

test("successful deadline upload leaves only its unique promoted object", async () => {
  const objects = new Set<string>()
  mocks.send.mockImplementation((command) => {
    const key = String(command.input.Key)
    if (command.constructor.name === "PutObjectCommand") {
      objects.add(key)
    } else if (command.constructor.name === "CopyObjectCommand") {
      objects.add(key)
    } else if (command.constructor.name === "DeleteObjectCommand") {
      objects.delete(key)
    }
    return Promise.resolve({})
  })

  const result = await uploader.putObjectWithDeadline(
    "public/ws/workspace-1/telegram",
    uploadBody,
    uploadOptions,
    createDeadline(10_000),
  )

  expect([...objects]).toEqual([result.path])
  expect([...objects]).not.toEqual(
    expect.arrayContaining([
      expect.stringMatching(privateStagingPrefixPattern),
    ]),
  )
})

test("ordinary public uploads remain one-step puts", async () => {
  await uploader.putObject("public/ws/workspace-1/final-object", uploadBody, {
    ACL: "public-read",
    ContentType: "image/jpeg",
  })

  expect(mocks.send).toHaveBeenCalledTimes(1)
  const [putCall] = mocks.send.mock.calls
  expect(putCall?.[0].constructor.name).toBe("PutObjectCommand")
  expect(putCall?.[0].input).toEqual(
    expect.objectContaining({
      ACL: "public-read",
      Key: "public/ws/workspace-1/final-object",
    }),
  )
  expect(putCall?.[1]).toBeUndefined()
})
