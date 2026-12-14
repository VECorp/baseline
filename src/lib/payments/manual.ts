// Entry fees paid by hand: the player sends the money by Zelle, Venmo, Cash App
// or PayPal, then an admin confirms it arrived. Shared by the server and the
// payment screens.

export type ManualMethod = "zelle" | "venmo" | "cashapp" | "paypal"
/** How money paid by hand moved (cash only for payments an admin recorded in person). */
export type PaymentMethod = ManualMethod | "cash"

/** In the order players see them. */
export const MANUAL_METHODS: readonly ManualMethod[] = ["zelle", "venmo", "cashapp", "paypal"]

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  zelle: "Zelle",
  venmo: "Venmo",
  cashapp: "Cash App",
  paypal: "PayPal",
  cash: "Cash",
}

/** "Paid $10 by Zelle", "with PayPal", "in cash". */
export const METHOD_PHRASE: Record<PaymentMethod, string> = {
  zelle: "by Zelle",
  venmo: "with Venmo",
  cashapp: "with Cash App",
  paypal: "with PayPal",
  cash: "in cash",
}

/** "Zelle", "Zelle or Venmo", "Zelle, Venmo or PayPal". */
export function methodList(methods: readonly PaymentMethod[]) {
  const labels = methods.map((m) => METHOD_LABEL[m])
  return labels.length <= 1 ? (labels[0] ?? "") : `${labels.slice(0, -1).join(", ")} or ${labels.at(-1)}`
}

/** Every way to pay by hand, for copy that doesn't depend on which are on: "Zelle, Venmo, Cash App or PayPal". */
export const ALL_MANUAL_METHODS = methodList(MANUAL_METHODS)

/** Where players send entry fees, from Admin > Settings. Null: that way to pay is off. */
export type ManualPaymentDetails = {
  zelle: { recipient: string; name: string } | null
  /** Venmo username, without the @. */
  venmo: { handle: string } | null
  /** Cash App $Cashtag, without the $. */
  cashapp: { handle: string } | null
  paypal: { handle: string } | null
}

/** No way to pay by hand is on. */
export const NO_MANUAL_METHODS: ManualPaymentDetails = { zelle: null, venmo: null, cashapp: null, paypal: null }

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
/** "BT-7K2P9X" (codes from before the rename start "NX-" and still match). */
export const REFERENCE_PATTERN = /^(?:BT|NX)-[2-9A-HJKMNP-Z]{6}$/

/** The code that matches a payment to its spot, e.g. "BT-7K2P9X". */
export function newPaymentReference() {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return `BT-${Array.from(bytes, (b) => REFERENCE_ALPHABET[b % REFERENCE_ALPHABET.length]).join("")}`
}

/** Room for the tournament name in a memo: Zelle memos can be as short as 60 characters at some banks. */
const MEMO_NAME_MAX = 48

/**
 * What a player writes in the Zelle memo (or Venmo, Cash App or PayPal note):
 * the tournament's name and the payment code, e.g. "Winter Open - BT-7K2P9X".
 * Long names are shortened so the code always fits.
 */
export function paymentMemo(tournamentName: string, reference: string) {
  const name = tournamentName.trim().replace(/\s+/g, " ")
  const short = name.length > MEMO_NAME_MAX ? `${name.slice(0, MEMO_NAME_MAX - 1).trimEnd()}…` : name
  return short ? `${short} - ${reference}` : reference
}

/** "12.50" for $12.50, "10" for $10. */
function plainAmount(cents: number) {
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2)
}

/** A PayPal.Me link that opens PayPal with the amount filled in: https://paypal.me/name/10USD */
export function paypalMeUrl(handle: string, amountCents: number) {
  return `https://paypal.me/${encodeURIComponent(handle)}/${plainAmount(amountCents)}USD`
}

/**
 * A Venmo link that opens a payment to `handle` with the amount and note filled in
 * (the app on phones, the website elsewhere).
 */
export function venmoUrl(handle: string, amountCents: number, note: string) {
  const query = new URLSearchParams({ txn: "pay", amount: plainAmount(amountCents), note })
  return `https://venmo.com/${encodeURIComponent(handle)}?${query}`
}

/** A Cash App link with the amount filled in: https://cash.app/$name/10 */
export function cashAppUrl(handle: string, amountCents: number) {
  return `https://cash.app/$${encodeURIComponent(handle)}/${plainAmount(amountCents)}`
}

/** Venmo usernames: 5 to 30 letters, numbers, dashes and underscores. */
const VENMO_HANDLE = /^[A-Za-z0-9_-]{5,30}$/

/**
 * The Venmo username from what an admin typed: "baseline-tour", "@baseline-tour"
 * or a link like "https://account.venmo.com/u/baseline-tour". Null if it isn't one.
 */
export function parseVenmoHandle(input: string) {
  const value = input.trim()
  const link = value.match(/venmo\.com\/(?:u\/)?([^/?#\s]+)/i)
  const handle = (link ? link[1] : value).replace(/^@/, "")
  return VENMO_HANDLE.test(handle) ? handle : null
}

/** Cashtags: up to 20 letters and numbers (dashes and underscores allowed), at least one letter. */
const CASHTAG = /^(?=.*[A-Za-z])[A-Za-z0-9_-]{1,20}$/

/**
 * The $Cashtag (without the $) from what an admin typed: "$BaselineTour",
 * "BaselineTour" or "https://cash.app/$BaselineTour". Null if it isn't one.
 */
export function parseCashtag(input: string) {
  const value = input.trim()
  const link = value.match(/cash\.app\/\$?([^/?#\s]+)/i)
  const handle = (link ? link[1] : value).replace(/^\$/, "")
  return CASHTAG.test(handle) ? handle : null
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
