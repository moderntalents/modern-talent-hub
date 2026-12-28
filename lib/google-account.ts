// Signing out of this site doesn't sign the phone or browser out of Google, so without this Google silently
// reuses the last account. It makes Google show its account list, with "Use another account", every time.
export const CHOOSE_GOOGLE_ACCOUNT = { prompt: "select_account" };
