import { describe, expect, it } from "vitest"

import {
  cashAppUrl,
  manualHoldUntil,
  manualMethodsOf,
  methodList,
  newPaymentReference,
  NO_MANUAL_METHODS,
  parseCashtag,
  parsePaypalHandle,
  parseVenmoHandle,
  parseZelleRecipient,
  paymentMemo,
  paypalMeUrl,
  REFERENCE_PATTERN,
  venmoUrl,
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
      expect(code.startsWith("BT-")).toBe(true)
    }
  })

  it("still match codes from before the rename", () => {
    expect("NX-7K2P9X").toMatch(REFERENCE_PATTERN)
    expect("XX-7K2P9X").not.toMatch(REFERENCE_PATTERN)
  })
})

describe("paymentMemo", () => {
  it("is the tournament and the code", () => {
    expect(paymentMemo("Winter Open", "BT-7K2P9X")).toBe("Winter Open - BT-7K2P9X")
    expect(paymentMemo("  Late   Night  Singles ", "BT-7K2P9X")).toBe("Late Night Singles - BT-7K2P9X")
  })

  it("shortens long names so the code always fits", () => {
    const memo = paymentMemo("A".repeat(80), "BT-7K2P9X")
    expect(memo.endsWith("… - BT-7K2P9X")).toBe(true)
    expect(memo.length).toBeLessThanOrEqual(60)
  })
})

describe("venmo and cash app", () => {
  it("open with the amount (and Venmo with the memo) filled in", () => {
    expect(venmoUrl("baseline-tour", 1250, "Winter Open - BT-7K2P9X")).toBe(
      "https://venmo.com/baseline-tour?txn=pay&amount=12.50&note=Winter+Open+-+BT-7K2P9X"
    )
    expect(cashAppUrl("BaselineTour", 1000)).toBe("https://cash.app/$BaselineTour/10")
  })

  it("take a username or pull it out of a link", () => {
    expect(parseVenmoHandle("@baseline-tour")).toBe("baseline-tour")
    expect(parseVenmoHandle("https://account.venmo.com/u/baseline-tour")).toBe("baseline-tour")
    expect(parseVenmoHandle("venmo.com/baseline_tour")).toBe("baseline_tour")
    expect(parseVenmoHandle("abc")).toBeNull()
    expect(parseVenmoHandle("has space")).toBeNull()
    expect(parseCashtag("$BaselineTour")).toBe("BaselineTour")
    expect(parseCashtag("https://cash.app/$BaselineTour")).toBe("BaselineTour")
    expect(parseCashtag("12345")).toBeNull()
    expect(parseCashtag("a".repeat(21))).toBeNull()
  })

  it("are listed in plain words", () => {
    expect(methodList(["zelle"])).toBe("Zelle")
    expect(methodList(["zelle", "venmo"])).toBe("Zelle or Venmo")
    expect(methodList(["zelle", "venmo", "cashapp", "paypal"])).toBe("Zelle, Venmo, Cash App or PayPal")
  })
})

describe("paypalMeUrl", () => {
  it("fills in the amount in dollars", () => {
    expect(paypalMeUrl("baseline", 1000)).toBe("https://paypal.me/baseline/10USD")
    expect(paypalMeUrl("baseline", 1250)).toBe("https://paypal.me/baseline/12.50USD")
    expect(paypalMeUrl("baseline", 4005)).toBe("https://paypal.me/baseline/40.05USD")
  })
})

describe("parsePaypalHandle", () => {
  it("takes a name, or pulls it out of a PayPal.Me link", () => {
    expect(parsePaypalHandle("BaselineGA")).toBe("BaselineGA")
    expect(parsePaypalHandle("  @baseline ")).toBe("baseline")
    expect(parsePaypalHandle("paypal.me/baseline")).toBe("baseline")
    expect(parsePaypalHandle("https://www.paypal.me/baseline/10")).toBe("baseline")
    expect(parsePaypalHandle("https://paypal.me/baseline?locale.x=en_US")).toBe("baseline")
    expect(parsePaypalHandle("https://www.paypal.com/paypalme/baseline")).toBe("baseline")
  })

  it("refuses names PayPal.Me can't have", () => {
    expect(parsePaypalHandle("")).toBeNull()
    expect(parsePaypalHandle("home court")).toBeNull()
    expect(parsePaypalHandle("home-court")).toBeNull()
    expect(parsePaypalHandle("a".repeat(21))).toBeNull()
    expect(parsePaypalHandle("https://example.com/baseline")).toBeNull()
  })
})

describe("parseZelleRecipient", () => {
  it("takes an email", () => {
    expect(parseZelleRecipient(" Pay@Baseline.GG ")).toBe("pay@baseline.gg")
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
    expect(parseZelleRecipient("pay at baseline")).toBeNull()
  })
})

describe("manualMethodsOf", () => {
  it("lists the ways to pay that are on, Zelle first", () => {
    expect(manualMethodsOf(NO_MANUAL_METHODS)).toEqual([])
    expect(manualMethodsOf({ ...NO_MANUAL_METHODS, paypal: { handle: "x" } })).toEqual(["paypal"])
    expect(
      manualMethodsOf({
        zelle: { recipient: "a@b.co", name: "A" },
        venmo: { handle: "baseline-tour" },
        cashapp: { handle: "BaselineTour" },
        paypal: { handle: "x" },
      })
    ).toEqual(["zelle", "venmo", "cashapp", "paypal"])
  })
})
