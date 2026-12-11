// What to tell someone Google sign-in (or linking Google) sent back with ?error=<code>.

export type OAuthProblem = { message: string; appeal?: boolean }

export function oauthProblem(code: string | null, description: string | null): OAuthProblem | null {
  if (!code) return null
  switch (code) {
    case "account_not_linked":
      return {
        message:
          "There's already a Baseline account with this email. Sign in with your email and password below, then link Google from Edit profile. Or confirm your email first (the link is in your inbox), and Continue with Google will link it.",
      }
    case "BANNED_USER":
      return { message: description || "This account is banned.", appeal: true }
    case "access_denied":
      return { message: "Google sign-in was canceled." }
    case "account_already_linked_to_different_user":
      return { message: "That Google account is already linked to a different Baseline account." }
    case "email_does_not_match":
      return {
        message: "That Google account uses a different email. Pick the Google account with your Baseline email.",
      }
    case "email_not_verified":
    case "email_not_found":
      return {
        message: "Google didn't confirm an email for that account. Sign in with your email and password instead.",
      }
    default:
      return { message: "Couldn't sign you in with Google. Please try again." }
  }
}
