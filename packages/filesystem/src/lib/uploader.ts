import { randomUUID } from "node:crypto"
import type { Readable } from "node:stream"
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  type ListObjectsV2CommandInput,
  PutObjectCommand,
  type PutObjectCommandInput,
  S3Client,
} from "@aws-sdk/client-s3"
import { AwsClient } from "aws4fetch"
import { keys } from "../keys"
import { uploaderLogger } from "./logger"

const env = keys()

const RECOVERABLE_UPLOAD_STAGING_PREFIX = "_private/upload-staging"
const MAX_S3_KEY_BYTES = 1024
export const RECOVERABLE_UPLOAD_CLEANUP_GRACE_MS = 1000

const hasInvalidObjectKeyCharacter = (value: string) =>
  Array.from(value).some((character) => {
    const codePoint = character.codePointAt(0) ?? 0
    return character === "\\" || codePoint <= 0x1f || codePoint === 0x7f
  })

export type UploadDeadline = {
  readonly deadlineAt: number
  readonly signal: AbortSignal
}

export type UploadReconciliationRecord = {
  readonly destinationPath: string
  readonly stagingPath: string
  readonly cleanupRequired: string[]
}

class RecoverableUploadCleanupError extends AggregateError {
  readonly reconciliation: UploadReconciliationRecord

  constructor(errors: unknown[], reconciliation: UploadReconciliationRecord) {
    super(errors, "Recoverable public upload cleanup requires reconciliation")
    this.name = "RecoverableUploadCleanupError"
    this.reconciliation = reconciliation
  }
}

class RecoverableUploadCommandIndeterminateError extends Error {
  readonly cleanupPath: string

  constructor(cleanupPath: string, cause: unknown) {
    super("Recoverable public upload command commit state is indeterminate", {
      cause,
    })
    this.name = "RecoverableUploadCommandIndeterminateError"
    this.cleanupPath = cleanupPath
  }
}

const getUniqueDestinationPath = (prefix: string, operationId: string) => {
  const normalizedPrefix = prefix.replace(/^\/+|\/+$/g, "")
  const segments = normalizedPrefix.split("/")
  if (
    !normalizedPrefix.startsWith("public/") ||
    segments.some(
      (segment) => !segment || segment === "." || segment === "..",
    ) ||
    hasInvalidObjectKeyCharacter(normalizedPrefix)
  ) {
    throw new Error("Recoverable public upload prefix is invalid")
  }

  const destinationPath = `${normalizedPrefix}/${operationId}`
  if (Buffer.byteLength(destinationPath) > MAX_S3_KEY_BYTES) {
    throw new Error("Recoverable public upload prefix is too long")
  }
  return destinationPath
}

const createCommandDeadline = (deadline: UploadDeadline) => {
  const controller = new AbortController()
  const abortFromCaller = () => {
    controller.abort(
      deadline.signal.reason ?? new Error("Upload operation was aborted"),
    )
  }
  const abortIfExpired = () => {
    if (deadline.signal.aborted) {
      abortFromCaller()
    } else if (Date.now() >= deadline.deadlineAt) {
      controller.abort(new Error("Upload operation deadline exceeded"))
    }
  }
  abortIfExpired()
  if (!deadline.signal.aborted) {
    deadline.signal.addEventListener("abort", abortFromCaller, { once: true })
  }

  const remainingMs = Math.max(0, deadline.deadlineAt - Date.now())
  const timeout = setTimeout(() => {
    controller.abort(new Error("Upload operation deadline exceeded"))
  }, remainingMs)

  return {
    abortIfExpired,
    dispose: () => {
      clearTimeout(timeout)
      deadline.signal.removeEventListener("abort", abortFromCaller)
    },
    signal: controller.signal,
  }
}

const throwIfUploadDeadlineExpired = (deadline: UploadDeadline) => {
  deadline.signal.throwIfAborted()
  if (Date.now() >= deadline.deadlineAt) {
    throw new Error("Upload operation deadline exceeded")
  }
}

const runUntilDeadline = async <T>(
  operation: (signal: AbortSignal) => Promise<T>,
  deadline: UploadDeadline,
  cleanupPath: string,
): Promise<T> => {
  throwIfUploadDeadlineExpired(deadline)
  const commandDeadline = createCommandDeadline(deadline)
  let removeAbortListener = () => undefined
  const indeterminateError = () =>
    new RecoverableUploadCommandIndeterminateError(
      cleanupPath,
      commandDeadline.signal.reason,
    )
  try {
    commandDeadline.abortIfExpired()
    commandDeadline.signal.throwIfAborted()
    const operationPromise = operation(commandDeadline.signal).then(
      (result) => {
        commandDeadline.abortIfExpired()
        if (commandDeadline.signal.aborted) {
          throw indeterminateError()
        }
        return result
      },
      (error: unknown) => {
        commandDeadline.abortIfExpired()
        if (commandDeadline.signal.aborted) {
          throw indeterminateError()
        }
        throw error
      },
    )

    const abortPromise = new Promise<never>((_resolve, reject) => {
      const rejectAsIndeterminate = () => reject(indeterminateError())
      if (commandDeadline.signal.aborted) {
        rejectAsIndeterminate()
      } else {
        commandDeadline.signal.addEventListener(
          "abort",
          rejectAsIndeterminate,
          {
            once: true,
          },
        )
        removeAbortListener = () => {
          commandDeadline.signal.removeEventListener(
            "abort",
            rejectAsIndeterminate,
          )
        }
      }
    })

    return await Promise.race([operationPromise, abortPromise])
  } finally {
    removeAbortListener()
    commandDeadline.dispose()
  }
}

export class Uploader {
  readonly supportsAbortSignal = true
  readonly supportsUploadDeadline = true
  readonly #client: S3Client
  readonly #bucketName: string

  static instance: Uploader

  constructor() {
    this.#client = new S3Client({
      endpoint: env.S3_ENDPOINT,
      credentials:
        env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
          ? {
              accessKeyId: env.S3_ACCESS_KEY_ID,
              secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            }
          : undefined,
      region: env.S3_REGION,
      forcePathStyle: Boolean(env.S3_ENDPOINT),
    })
    this.#bucketName = env.S3_BUCKET
  }

  get client(): S3Client {
    return this.#client
  }

  get bucketName(): string {
    return this.#bucketName
  }

  get accessKeyId(): string {
    return env.S3_ACCESS_KEY_ID ?? ""
  }

  get endpoint(): string | undefined {
    return env.S3_ENDPOINT
  }
  get region(): string {
    return env.S3_REGION
  }

  get secretAccessKey(): string {
    return env.S3_SECRET_ACCESS_KEY ?? ""
  }

  static getInstance(): Uploader {
    if (!Uploader.instance) {
      Uploader.instance = new Uploader()
    }
    return Uploader.instance
  }

  async putObject(
    path: string,
    body: string | Uint8Array | Buffer | Readable,
    options?: Partial<PutObjectCommandInput>,
    signal?: AbortSignal,
  ) {
    const command = new PutObjectCommand({
      Bucket: this.#bucketName,
      Key: path,
      Body: body,
      ...options,
    })
    return signal
      ? await this.#client.send(command, { abortSignal: signal })
      : await this.#client.send(command)
  }

  async putObjectWithDeadline(
    pathPrefix: string,
    body: string | Uint8Array | Buffer | Readable,
    options: Partial<PutObjectCommandInput>,
    deadline: UploadDeadline,
  ): Promise<{ path: string }> {
    if (options.ACL !== "public-read") {
      throw new Error("Recoverable upload requires a public-read destination")
    }
    if (
      !(
        Number.isFinite(deadline.deadlineAt) && deadline.deadlineAt > Date.now()
      )
    ) {
      throw new Error("Recoverable upload deadline must be in the future")
    }

    const operationId = randomUUID()
    const destinationPath = getUniqueDestinationPath(pathPrefix, operationId)
    const stagingPath = `${RECOVERABLE_UPLOAD_STAGING_PREFIX}/${operationId}`
    const { ACL: publicAcl, ...privateOptions } = options

    let promotionAttempted = false
    let operationFailed = false
    let operationError: unknown

    try {
      await runUntilDeadline(
        (abortSignal) =>
          this.#client.send(
            new PutObjectCommand({
              ...privateOptions,
              Bucket: this.#bucketName,
              Key: stagingPath,
              Body: body,
            }),
            { abortSignal },
          ),
        deadline,
        stagingPath,
      )
      deadline.signal.throwIfAborted()

      const encodedStagingPath = stagingPath
        .split("/")
        .map((segment) => encodeURIComponent(segment))
        .join("/")
      const promoteCommand = new CopyObjectCommand({
        ACL: publicAcl,
        Bucket: this.#bucketName,
        CopySource: `${this.#bucketName}/${encodedStagingPath}`,
        Key: destinationPath,
      })

      promotionAttempted = true
      await runUntilDeadline(
        (abortSignal) => this.#client.send(promoteCommand, { abortSignal }),
        deadline,
        destinationPath,
      )
      deadline.signal.throwIfAborted()
    } catch (error) {
      operationFailed = true
      operationError = error
    }

    const cleanupObject = async (cleanupPath: string) => {
      const cleanupController = new AbortController()
      let rejectAtDeadline: ((error: Error) => void) | undefined
      const cleanupDeadline = new Promise<never>((_resolve, reject) => {
        rejectAtDeadline = reject
      })
      const timeout = setTimeout(() => {
        const error = new Error("Upload cleanup deadline exceeded")
        cleanupController.abort(error)
        rejectAtDeadline?.(error)
      }, RECOVERABLE_UPLOAD_CLEANUP_GRACE_MS)
      try {
        const cleanupOperation = this.#client.send(
          new DeleteObjectCommand({
            Bucket: this.#bucketName,
            Key: cleanupPath,
          }),
          { abortSignal: cleanupController.signal },
        )
        cleanupOperation.catch(() => undefined)
        await Promise.race([cleanupOperation, cleanupDeadline])
      } finally {
        clearTimeout(timeout)
      }
    }

    const cleanupErrors: unknown[] = []
    const cleanupRequired = new Set<string>()
    if (operationError instanceof RecoverableUploadCommandIndeterminateError) {
      cleanupRequired.add(operationError.cleanupPath)
    }
    try {
      await cleanupObject(stagingPath)
    } catch (error) {
      cleanupErrors.push(error)
      cleanupRequired.add(stagingPath)
    }

    if (!operationFailed) {
      try {
        throwIfUploadDeadlineExpired(deadline)
      } catch (error) {
        operationFailed = true
        operationError = error
      }
    }

    if (promotionAttempted && (operationFailed || cleanupErrors.length > 0)) {
      try {
        await cleanupObject(destinationPath)
      } catch (error) {
        cleanupErrors.push(error)
        cleanupRequired.add(destinationPath)
      }
    }

    if (
      cleanupErrors.length > 0 ||
      operationError instanceof RecoverableUploadCommandIndeterminateError
    ) {
      const reconciliation = {
        cleanupRequired: [...cleanupRequired],
        destinationPath,
        stagingPath,
      }
      const error = new RecoverableUploadCleanupError(
        operationFailed ? [operationError, ...cleanupErrors] : cleanupErrors,
        reconciliation,
      )
      uploaderLogger.error(
        { err: error, reconciliation },
        "Recoverable public upload requires reconciliation",
      )
      throw error
    }
    if (operationFailed) {
      throw operationError
    }

    return { path: destinationPath }
  }

  async getPresignedUpload(filePath: string): Promise<string> {
    const client = new AwsClient({
      service: "s3",
      region: env.S3_REGION,
      accessKeyId: env.S3_ACCESS_KEY_ID ?? "",
      secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? "",
    })

    return (
      await client.sign(
        new Request(
          `${env.S3_ENDPOINT}/${env.S3_BUCKET}/${filePath}?X-Amz-Expires=${5 * 60}`,
          {
            method: "PUT",
          },
        ),
        {
          aws: { signQuery: true },
        },
      )
    ).url.toString()
  }

  async getPresignedDownload(
    filePath: string,
    expiresInSeconds = 60 * 60,
  ): Promise<string> {
    const client = new AwsClient({
      service: "s3",
      region: env.S3_REGION,
      accessKeyId: env.S3_ACCESS_KEY_ID ?? "",
      secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? "",
    })

    return (
      await client.sign(
        new Request(
          `${env.S3_ENDPOINT}/${env.S3_BUCKET}/${filePath}?X-Amz-Expires=${expiresInSeconds}`,
          {
            method: "GET",
          },
        ),
        {
          aws: { signQuery: true },
        },
      )
    ).url.toString()
  }

  async headObject(path: string) {
    const command = new HeadObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: path,
    })

    return await this.#client.send(command)
  }

  async getObject(path: string): Promise<Buffer> {
    const command = new GetObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: path,
    })

    const response = await this.#client.send(command)

    if (!response.Body) {
      throw new Error(`No body found for object: ${path}`)
    }

    // Convert stream to buffer
    const chunks: Uint8Array[] = []
    const stream = response.Body as Readable

    return new Promise((resolve, reject) => {
      stream.on("data", (chunk) => chunks.push(chunk))
      stream.on("error", reject)
      stream.on("end", () => resolve(Buffer.concat(chunks)))
    })
  }

  async getObjectStream(
    path: string,
  ): Promise<{ stream: Readable; contentLength?: number }> {
    const command = new GetObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: path,
    })

    const response = await this.#client.send(command)
    if (!response.Body) {
      throw new Error(`No body found for object: ${path}`)
    }
    return {
      stream: response.Body as Readable,
      contentLength: response.ContentLength,
    }
  }

  async copyObject(sourcePath: string, destinationPath: string) {
    const encodedSource = sourcePath
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/")

    const command = new CopyObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: destinationPath,
      CopySource: `${env.S3_BUCKET}/${encodedSource}`,
    })

    return await this.#client.send(command)
  }

  async deleteObject(path: string) {
    const command = new DeleteObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: path,
    })
    return await this.#client.send(command)
  }

  async listObjects(
    prefix: string,
    options: Partial<ListObjectsV2CommandInput> = {},
  ) {
    const command = new ListObjectsV2Command({
      ...options,
      Bucket: env.S3_BUCKET,
      Prefix: prefix,
    })
    return await this.#client.send(command)
  }
}

export const uploader = Uploader.getInstance()
