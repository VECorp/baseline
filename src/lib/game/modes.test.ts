import { describe, expect, it } from "vitest"

import { defaultModeId } from "./modes"

const modes = [
  { id: "retired", active: false, formatIds: ["Singles", "Doubles"] },
  { id: "hard", active: true, formatIds: ["Singles", "Doubles"] },
  { id: "grass", active: true, formatIds: ["Doubles"] },
]

describe("defaultModeId", () => {
  it("picks the first active mode played in the format", () => {
    expect(defaultModeId(modes, "Singles")).toBe("hard")
    expect(defaultModeId(modes, "Doubles")).toBe("hard")
  })

  it("is empty when the format has no modes", () => {
    expect(defaultModeId(modes, "Triples")).toBe("")
    expect(defaultModeId([], "Singles")).toBe("")
  })
})
