// Entry fees paid by hand: the player sends the money by Zelle or PayPal, then
// an admin confirms it arrived. Shared by the server and the payment screens.

export type ManualMethod = "zelle" | "paypal"
/** How money paid by hand moved (cash only for payments an admin recorded in person). */
export type PaymentMethod = ManualMethod | "cash"

export const MANUAL_METHODS: readonly ManualMethod[] = ["zelle", "paypal"]

export const METHOD_LABEL: Record<PaymentMethod, string> = { zelle: "Zelle", paypal: "PayPal", cash: "Cash" }

/** "Paid $10 by Zelle", "with PayPal", "in cash". */
export const METHOD_PHRASE: Record<PaymentMethod, string> = {
  zelle: "by Zelle",
  paypal: "with PayPal",
  cash: "in cash",
}

/** Where players send entry fees, from Admin > Settings. Null: that way to pay is off. */
export type ManualPaymentDetails = {
  zelle: { recipient: string; name: string } | null
  paypal: { handle: string } | null
}

export function manualMethodsOf(details: ManualPaymentDetails): ManualMethod[] {
  return MANUAL_METHODS.filter((method) => details[method] !== null)
}

const HOUR = 60 * 60 * 1000
const MINUTE = 60 * 1000

/** How long a reserved spot is held for the player to send the money. */
export const MANUAL_HOLD_HOURS = 24
/** Even right before registration closes, players get this long to send it. */
export const MIN_MANUAL_HOLD_MINUTES = 30

/**
 * When a reserved spot is released if the player hasn't said they've paid:
 * 24 hours, but no later than the registration deadline, and never under 30
 * minutes (plus a minute of slack for clock skew). Once they say they've sent
 * it, the spot is held until an admin confirms the payment or declines it.
 */
export function manualHoldUntil(now: Date, registrationDeadline: Date) {
  const latest = Math.min(now.getTime() + MANUAL_HOLD_HOURS * HOUR, registrationDeadline.getTime())
  return new Date(Math.max(latest, now.getTime() + (MIN_MANUAL_HOLD_MINUTES + 1) * MINUTE))
}

// No 0/O or 1/I/L, so the code reads back the same from a Zelle memo.
const REFERENCE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
export const REFERENCE_PATTERN = /^NX-[2-9A-HJKMNP-Z]{6}$/

/** The code a player writes in the Zelle memo or PayPal note, e.g. "NX-7K2P9X". */
export function newPaymentReference() {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return `NX-${Array.from(bytes, (b) => REFERENCE_ALPHABET[b % REFERENCE_ALPHABET.length]).join("")}`
}

/** "12.50" for $12.50, "10" for $10. */
function plainAmount(cents: number) {
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2)
}

/** A PayPal.Me link that opens PayPal with the amount filled in: https://paypal.me/name/10USD */
export function paypalMeUrl(handle: string, amountCents: number) {
  return `https://paypal.me/${encodeURIComponent(handle)}/${plainAmount(amountCents)}USD`
}

/** PayPal.Me names are letters and numbers, up to 20 characters. */
const PAYPAL_HANDLE = /^[A-Za-z0-9]{1,20}$/

/**
 * The PayPal.Me name from what an admin typed: "baseline", "@baseline",
 * "paypal.me/baseline" or "https://www.paypal.com/paypalme/baseline/10".
 * Null if it isn't a valid name.
 */
export function parsePaypalHandle(input: string) {
  const value = input.trim()
  const link = value.match(/(?:^|\/\/|\.|\s)paypal\.(?:me|com\/paypalme)\/([^/?#\s]+)/i)
  const handle = (link ? link[1] : value).replace(/^@/, "")
  return PAYPAL_HANDLE.test(handle) ? handle : null
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Where Zelle payments go: an email (lowercased) or a U.S. mobile number,
 * written like "(404) 555-0123". Null if it's neither.
 */
export function parseZelleRecipient(input: string) {
  const value = input.trim()
  if (EMAIL.test(value)) return value.toLowerCase()
  if (/[^\d\s().+-]/.test(value)) return null
  const digits = value.replace(/\D/g, "")
  const national = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits
  // U.S. numbers: area code and exchange can't start with 0 or 1.
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(national)) return null
  return `(${national.slice(0, 3)}) ${national.slice(3, 6)}-${national.slice(6)}`
}
