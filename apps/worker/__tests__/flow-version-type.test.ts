import type { FlowNode } from "@chatbotx.io/flow-config"
import { describe, expectTypeOf, test } from "vitest"
import type { detectFlowVersion } from "../src/lib/db"

const acceptFlowNodes = (nodes: FlowNode[]): FlowNode[] => nodes

const assertExecutionBoundary = (
  result: Awaited<ReturnType<typeof detectFlowVersion>>,
): FlowNode[] => acceptFlowNodes(result.flowVersion.nodes)

describe("flow version execution typing", () => {
  test("preserves validated FlowNode values at the worker boundary", () => {
    expectTypeOf(assertExecutionBoundary).returns.toEqualTypeOf<FlowNode[]>()
  })
})
