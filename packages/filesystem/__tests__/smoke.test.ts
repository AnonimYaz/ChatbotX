import { beforeEach, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
}))

vi.hoisted(() => {
  process.env.S3_BUCKET = "test-bucket"
  process.env.S3_REGION = "us-east-1"
})

const finalObjectPathPattern = /^workspace\/final-object$/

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

import { uploader } from "../src/lib/uploader"

beforeEach(() => {
  mocks.send.mockReset()
  mocks.send.mockResolvedValue({})
})

test("filesystem uploader advertises abort-signal support", () => {
  expect(uploader.supportsAbortSignal).toBe(true)
})

test("abort-capable public uploads stage privately before promotion", async () => {
  const controller = new AbortController()

  await uploader.putObject(
    "workspace/final-object",
    Buffer.from([1, 2, 3]),
    { ACL: "public-read", ContentType: "image/jpeg" },
    controller.signal,
  )

  const [stageCall, promoteCall, cleanupCall] = mocks.send.mock.calls
  expect(stageCall?.[0].constructor.name).toBe("PutObjectCommand")
  expect(stageCall?.[0].input).toEqual(
    expect.objectContaining({
      Bucket: "test-bucket",
      ContentType: "image/jpeg",
      Key: expect.not.stringMatching(finalObjectPathPattern),
    }),
  )
  expect(stageCall?.[0].input).not.toHaveProperty("ACL")
  expect(stageCall?.[1]).toEqual({ abortSignal: controller.signal })
  expect(promoteCall?.[0].constructor.name).toBe("CopyObjectCommand")
  expect(promoteCall?.[0].input).toEqual(
    expect.objectContaining({
      ACL: "public-read",
      Bucket: "test-bucket",
      Key: "workspace/final-object",
    }),
  )
  expect(cleanupCall?.[0].constructor.name).toBe("DeleteObjectCommand")
})

test("rolls back a promoted public object when abort wins the copy race", async () => {
  const controller = new AbortController()
  mocks.send.mockImplementation((command) => {
    if (command.constructor.name === "CopyObjectCommand") {
      controller.abort()
    }
    return Promise.resolve({})
  })

  await expect(
    uploader.putObject(
      "workspace/final-object",
      Buffer.from([1, 2, 3]),
      { ACL: "public-read", ContentType: "image/jpeg" },
      controller.signal,
    ),
  ).rejects.toThrow("aborted")

  const commandNames = mocks.send.mock.calls.map(
    ([command]) => command.constructor.name,
  )
  expect(commandNames).toEqual([
    "PutObjectCommand",
    "CopyObjectCommand",
    "DeleteObjectCommand",
    "DeleteObjectCommand",
  ])
  const deletedKeys = mocks.send.mock.calls
    .filter(([command]) => command.constructor.name === "DeleteObjectCommand")
    .map(([command]) => command.input.Key)
  expect(deletedKeys).toEqual([
    expect.stringContaining(".uploading-"),
    "workspace/final-object",
  ])
})

test("rechecks abort after staging cleanup before committing promotion", async () => {
  const controller = new AbortController()
  let finishStagingCleanup: (() => void) | undefined
  mocks.send.mockImplementation((command) => {
    if (
      command.constructor.name === "DeleteObjectCommand" &&
      String(command.input.Key).includes(".uploading-")
    ) {
      return new Promise<Record<string, never>>((resolve) => {
        finishStagingCleanup = () => resolve({})
      })
    }
    return Promise.resolve({})
  })

  const uploadPromise = uploader.putObject(
    "workspace/final-object",
    Buffer.from([1, 2, 3]),
    { ACL: "public-read", ContentType: "image/jpeg" },
    controller.signal,
  )
  await vi.waitFor(() => {
    expect(finishStagingCleanup).toBeTypeOf("function")
  })
  controller.abort()
  finishStagingCleanup?.()

  await expect(uploadPromise).rejects.toThrow("aborted")
  const deleteCalls = mocks.send.mock.calls.filter(
    ([command]) => command.constructor.name === "DeleteObjectCommand",
  )
  expect(deleteCalls.map(([command]) => command.input.Key)).toEqual([
    expect.stringContaining(".uploading-"),
    "workspace/final-object",
  ])
})

test("cleans staged and possibly promoted objects when copy fails", async () => {
  const copyError = new Error("copy response lost")
  mocks.send.mockImplementation((command) => {
    if (command.constructor.name === "CopyObjectCommand") {
      return Promise.reject(copyError)
    }
    return Promise.resolve({})
  })

  await expect(
    uploader.putObject(
      "workspace/final-object",
      Buffer.from([1, 2, 3]),
      { ACL: "public-read", ContentType: "image/jpeg" },
      new AbortController().signal,
    ),
  ).rejects.toBe(copyError)

  const deleteCalls = mocks.send.mock.calls.filter(
    ([command]) => command.constructor.name === "DeleteObjectCommand",
  )
  expect(deleteCalls.map(([command]) => command.input.Key)).toEqual([
    expect.stringContaining(".uploading-"),
    "workspace/final-object",
  ])
})

test("ordinary public uploads without a signal remain one-step puts", async () => {
  await uploader.putObject("workspace/final-object", Buffer.from([1, 2, 3]), {
    ACL: "public-read",
    ContentType: "image/jpeg",
  })

  expect(mocks.send).toHaveBeenCalledTimes(1)
  const [putCall] = mocks.send.mock.calls
  expect(putCall?.[0].constructor.name).toBe("PutObjectCommand")
  expect(putCall?.[0].input).toEqual(
    expect.objectContaining({
      ACL: "public-read",
      Key: "workspace/final-object",
    }),
  )
  expect(putCall?.[1]).toBeUndefined()
})

test("vitest smoke: runner is wired up", () => {
  expect(true).toBe(true)
})
