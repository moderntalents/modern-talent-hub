"use client";

import { RETURN_COOKIE, RETURN_COOKIE_SECONDS, readReturnCookie, sharedPath } from "@/lib/share/rules";

const attributes = () => `path=/; samesite=lax${window.location.protocol === "https:" ? "; secure" : ""}`;

/** Remembers the shared page while someone signs in; anything that isn't one clears an older memory. */
export function rememberReturn(next: unknown): void {
  const path = sharedPath(next);
  document.cookie = `${RETURN_COOKIE}=${path ? encodeURIComponent(path) : ""}; max-age=${path ? RETURN_COOKIE_SECONDS : 0}; ${attributes()}`;
}

/** The remembered page, once: reading it forgets it. */
export function takeReturn(): string | null {
  const found = document.cookie.split("; ").find((c) => c.startsWith(`${RETURN_COOKIE}=`));
  rememberReturn(null);
  return readReturnCookie(found?.slice(RETURN_COOKIE.length + 1));
}
