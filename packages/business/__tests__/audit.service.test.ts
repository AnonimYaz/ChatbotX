import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  defaultQueueAdd: vi.fn(),
  loggerWarn: vi.fn(),
}))

vi.mock("@chatbotx.io/worker-config", () => ({
  DefaultJobAction: {
    sendAuditLog: "sendAuditLog",
  },
  defaultQueue: {
    add: (...args: unknown[]) => mocks.defaultQueueAdd(...args),
  },
}))

vi.mock("../src/logger", () => ({
  logger: {
    warn: (...args: unknown[]) => mocks.loggerWarn(...args),
  },
}))

const { getAuditActor, withAuditContext } = await import("../src/audit/context")
const { auditService } = await import("../src/audit/service")
const { BaseService } = await import("../src/base.service")

class TestService extends BaseService {
  emitAudit() {
    return this.audit("update", "Test detail")
  }
}

beforeEach(() => {
  mocks.defaultQueueAdd.mockReset()
  mocks.defaultQueueAdd.mockResolvedValue(undefined)
  mocks.loggerWarn.mockReset()
})

describe("audit context", () => {
  test("nests workspace context without dropping request actor details", () => {
    withAuditContext(
      {
        userId: "user-1",
        ipAddress: "203.0.113.10",
        userAgent: "Vitest",
      },
      () => {
        expect(getAuditActor()).toEqual({
          userId: "user-1",
          ipAddress: "203.0.113.10",
          userAgent: "Vitest",
        })

        withAuditContext(
          { ...getAuditActor(), workspaceId: "workspace-1" },
          () => {
            expect(getAuditActor()).toEqual({
              userId: "user-1",
              workspaceId: "workspace-1",
              ipAddress: "203.0.113.10",
              userAgent: "Vitest",
            })
          },
        )

        expect(getAuditActor()).toEqual({
          userId: "user-1",
          ipAddress: "203.0.113.10",
          userAgent: "Vitest",
        })
      },
    )

    expect(getAuditActor()).toBeUndefined()
  })

  test("keeps concurrent actors isolated", async () => {
    const [first, second] = await Promise.all([
      withAuditContext({ userId: "user-1" }, async () => getAuditActor()),
      withAuditContext({ userId: "user-2" }, async () => getAuditActor()),
    ])

    expect(first).toEqual({ userId: "user-1" })
    expect(second).toEqual({ userId: "user-2" })
  })
})

describe("audit service", () => {
  test("records an audit job from ambient context", async () => {
    await withAuditContext(
      {
        userId: "user-1",
        workspaceId: "workspace-1",
        ipAddress: "203.0.113.10",
        userAgent: "Vitest",
      },
      () => auditService.record({ action: "create", detail: "Created thing" }),
    )

    expect(mocks.defaultQueueAdd).toHaveBeenCalledWith("sendAuditLog", {
      type: "sendAuditLog",
      data: {
        userId: "user-1",
        workspaceId: "workspace-1",
        action: "create",
        detail: "Created thing",
        ipAddress: "203.0.113.10",
        userAgent: "Vitest",
        source: undefined,
      },
    })
  })

  test("lets explicit input override ambient actor fields", async () => {
    await withAuditContext(
      {
        userId: "ambient-user",
        workspaceId: "ambient-workspace",
        ipAddress: "203.0.113.10",
        userAgent: "Ambient",
      },
      () =>
        auditService.record({
          userId: "user-2",
          workspaceId: "workspace-2",
          action: "export",
          detail: "Exported contacts",
          ipAddress: "198.51.100.8",
          userAgent: "Override",
          source: "export-contacts",
        }),
    )

    expect(mocks.defaultQueueAdd).toHaveBeenCalledWith("sendAuditLog", {
      type: "sendAuditLog",
      data: {
        userId: "user-2",
        workspaceId: "workspace-2",
        action: "export",
        detail: "Exported contacts",
        ipAddress: "198.51.100.8",
        userAgent: "Override",
        source: "export-contacts",
      },
    })
  })

  test("does not enqueue when actor or workspace is missing", async () => {
    await auditService.record({ action: "update", detail: "No context" })

    await withAuditContext({ userId: "user-1" }, () =>
      auditService.record({ action: "update", detail: "No workspace" }),
    )

    expect(mocks.defaultQueueAdd).not.toHaveBeenCalled()
  })

  test("swallows enqueue failures and logs a warning", async () => {
    const error = new Error("redis unavailable")
    mocks.defaultQueueAdd.mockRejectedValueOnce(error)

    await auditService.record({
      userId: "user-1",
      workspaceId: "workspace-1",
      action: "delete",
      detail: "Deleted thing",
    })

    expect(mocks.loggerWarn).toHaveBeenCalledWith(
      { err: error },
      "audit log enqueue failed",
    )
  })

  test("BaseService.audit delegates using only ambient context", async () => {
    const service = new TestService()

    await withAuditContext(
      { userId: "user-1", workspaceId: "workspace-1" },
      () => service.emitAudit(),
    )

    expect(mocks.defaultQueueAdd).toHaveBeenCalledWith("sendAuditLog", {
      type: "sendAuditLog",
      data: {
        userId: "user-1",
        workspaceId: "workspace-1",
        action: "update",
        detail: "Test detail",
        ipAddress: undefined,
        userAgent: undefined,
        source: undefined,
      },
    })
  })
})
