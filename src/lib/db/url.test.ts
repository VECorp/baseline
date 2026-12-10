import { describe, expect, it } from "vitest"

import { withVerifiedSsl } from "./url"

describe("withVerifiedSsl", () => {
  it("asks for verify-full where pg already treats the mode as verify-full", () => {
    expect(
      withVerifiedSsl("postgresql://u:p@ep-x-pooler.aws.neon.tech/db?sslmode=require&channel_binding=require")
    ).toBe("postgresql://u:p@ep-x-pooler.aws.neon.tech/db?sslmode=verify-full&channel_binding=require")
    expect(withVerifiedSsl("postgresql://u:p@h/db?channel_binding=require&sslmode=prefer")).toBe(
      "postgresql://u:p@h/db?channel_binding=require&sslmode=verify-full"
    )
    expect(withVerifiedSsl("postgresql://u:p@h/db?sslmode=verify-ca")).toBe("postgresql://u:p@h/db?sslmode=verify-full")
  })

  it("leaves other URLs alone", () => {
    for (const url of [
      "postgres://baseline:baseline@localhost:3610/baseline",
      "postgresql://u:p@h/db?sslmode=verify-full",
      "postgresql://u:p@h/db?sslmode=disable",
      "postgresql://u:p@h/db?sslmode=required",
      "postgresql://u:sslmode=require@h/db",
    ]) {
      expect(withVerifiedSsl(url)).toBe(url)
    }
  })
})
