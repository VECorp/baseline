import { describe, expect, it } from "vitest"

import { FORM_LENGTH, formAndStreak } from "./card"

const W = true
const L = false

describe("formAndStreak", () => {
  it("is empty before a player's first counted match", () => {
    expect(formAndStreak([])).toEqual({ form: [], streak: null })
  })

  it("lists the latest results first", () => {
    expect(formAndStreak([L, W, W])).toEqual({ form: [W, W, L], streak: { won: true, length: 2 } })
  })

  it("keeps only the last few results", () => {
    const { form } = formAndStreak([W, W, L, L, W, L, W])
    expect(form).toHaveLength(FORM_LENGTH)
    expect(form).toEqual([W, L, W, L, L])
  })

  it("counts the current run, win or loss, however long", () => {
    expect(formAndStreak([W, L, L, L]).streak).toEqual({ won: false, length: 3 })
    expect(formAndStreak(Array(8).fill(W)).streak).toEqual({ won: true, length: 8 })
    expect(formAndStreak([L]).streak).toEqual({ won: false, length: 1 })
  })
})
