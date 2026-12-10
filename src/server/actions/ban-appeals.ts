"use server"

import { z } from "zod"

import { publicAction } from "@/server/action"
import { submitAppeal } from "@/server/services/bans"

/** A banned player appeals. They can't sign in, so the account's email and password prove it's theirs. */
export const appealBan = publicAction(
  z.object({
    email: z.email("Enter the email you sign in with"),
    password: z.string().min(1, "Enter your password"),
    message: z
      .string()
      .trim()
      .min(20, "Tell us a bit more (at least 20 characters)")
      .max(2000, "At most 2000 characters"),
  }),
  async (input) => submitAppeal(input)
)
