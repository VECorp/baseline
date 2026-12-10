import { describe, expect, it } from "vitest"

import { defaultModeId } from "./modes"

const modes = [
  { id: "retired", active: false, formatIds: ["1v1", "5v5"] },
  { id: "aram", active: true, formatIds: ["1v1", "2v2", "5v5"] },
  { id: "rift", active: true, formatIds: ["5v5"] },
]

describe("defaultModeId", () => {
  it("picks the first active mode played in the format", () => {
    expect(defaultModeId(modes, "1v1")).toBe("aram")
    expect(defaultModeId(modes, "5v5")).toBe("aram")
  })

  it("is empty when the format has no modes", () => {
    expect(defaultModeId(modes, "3v3")).toBe("")
    expect(defaultModeId([], "1v1")).toBe("")
  })
})
