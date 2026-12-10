import { describe, expect, it } from "vitest"

import {
  manualHoldUntil,
  manualMethodsOf,
  newPaymentReference,
  parsePaypalHandle,
  parseZelleRecipient,
  paypalMeUrl,
  REFERENCE_PATTERN,
} from "./manual"

const now = new Date("2026-11-06T15:00:00Z")
const hours = (n: number) => new Date(now.getTime() + n * 60 * 60 * 1000)
const minutes = (n: number) => new Date(now.getTime() + n * 60 * 1000)

describe("manualHoldUntil", () => {
  it("holds a reserved spot for 24 hours", () => {
    expect(manualHoldUntil(now, hours(72))).toEqual(hours(24))
  })

  it("ends the hold when registration closes", () => {
    expect(manualHoldUntil(now, hours(5))).toEqual(hours(5))
  })

  it("still gives players time to pay right before (or after) the deadline", () => {
    expect(manualHoldUntil(now, minutes(10))).toEqual(minutes(31))
    expect(manualHoldUntil(now, minutes(-5))).toEqual(minutes(31))
    expect(manualHoldUntil(now, minutes(45))).toEqual(minutes(45))
  })
})

describe("payment references", () => {
  it("are short codes without look-alike characters", () => {
    for (let i = 0; i < 200; i++) {
      const code = newPaymentReference()
      expect(code).toMatch(REFERENCE_PATTERN)
      expect(code.slice(3)).not.toMatch(/[01OIL]/)
    }
  })
})

describe("paypalMeUrl", () => {
  it("fills in the amount in dollars", () => {
    expect(paypalMeUrl("nexus", 1000)).toBe("https://paypal.me/nexus/10USD")
    expect(paypalMeUrl("nexus", 1250)).toBe("https://paypal.me/nexus/12.50USD")
    expect(paypalMeUrl("nexus", 4005)).toBe("https://paypal.me/nexus/40.05USD")
  })
})

describe("parsePaypalHandle", () => {
  it("takes a name, or pulls it out of a PayPal.Me link", () => {
    expect(parsePaypalHandle("NexusGA")).toBe("NexusGA")
    expect(parsePaypalHandle("  @nexus ")).toBe("nexus")
    expect(parsePaypalHandle("paypal.me/nexus")).toBe("nexus")
    expect(parsePaypalHandle("https://www.paypal.me/nexus/10")).toBe("nexus")
    expect(parsePaypalHandle("https://paypal.me/nexus?locale.x=en_US")).toBe("nexus")
    expect(parsePaypalHandle("https://www.paypal.com/paypalme/nexus")).toBe("nexus")
  })

  it("refuses names PayPal.Me can't have", () => {
    expect(parsePaypalHandle("")).toBeNull()
    expect(parsePaypalHandle("home court")).toBeNull()
    expect(parsePaypalHandle("home-court")).toBeNull()
    expect(parsePaypalHandle("a".repeat(21))).toBeNull()
    expect(parsePaypalHandle("https://example.com/nexus")).toBeNull()
  })
})

describe("parseZelleRecipient", () => {
  it("takes an email", () => {
    expect(parseZelleRecipient(" Pay@Nexus.GG ")).toBe("pay@nexus.gg")
  })

  it("takes a U.S. mobile number in any common format", () => {
    expect(parseZelleRecipient("4045550123")).toBe("(404) 555-0123")
    expect(parseZelleRecipient("(404) 555-0123")).toBe("(404) 555-0123")
    expect(parseZelleRecipient("+1 404-555-0123")).toBe("(404) 555-0123")
    expect(parseZelleRecipient("1.404.555.0123")).toBe("(404) 555-0123")
  })

  it("refuses anything else", () => {
    expect(parseZelleRecipient("")).toBeNull()
    expect(parseZelleRecipient("555-0123")).toBeNull()
    expect(parseZelleRecipient("(104) 555-0123")).toBeNull()
    expect(parseZelleRecipient("+44 20 7946 0958")).toBeNull()
    expect(parseZelleRecipient("pay at nexus")).toBeNull()
  })
})

describe("manualMethodsOf", () => {
  it("lists the ways to pay that are on, Zelle first", () => {
    expect(manualMethodsOf({ zelle: null, paypal: null })).toEqual([])
    expect(manualMethodsOf({ zelle: null, paypal: { handle: "x" } })).toEqual(["paypal"])
    expect(manualMethodsOf({ zelle: { recipient: "a@b.co", name: "A" }, paypal: { handle: "x" } })).toEqual([
      "zelle",
      "paypal",
    ])
  })
})
