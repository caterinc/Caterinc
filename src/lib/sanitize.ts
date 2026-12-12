// Input sanitization utilities — call at API route boundaries, never trust client input

const HTML_CHARS = /[<>"'`]/g;

export function sanitizeString(input: unknown, maxLen = 10_000): string {
  if (typeof input !== "string") return "";
  return input.replace(HTML_CHARS, "").trim().slice(0, maxLen);
}

export function sanitizeEmail(input: unknown): string {
  const s = sanitizeString(input, 320);
  // Basic email format validation
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s.toLowerCase() : "";
}

export function sanitizeUrl(input: unknown): string {
  const s = sanitizeString(input, 2048);
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return s;
  } catch {
    return "";
  }
}

export function sanitizePositiveNumber(input: unknown): number {
  const n = parseFloat(String(input));
  return isNaN(n) || n < 0 ? 0 : n;
}

export function sanitizeInt(input: unknown, min = 0, max = 999_999): number {
  const n = parseInt(String(input), 10);
  if (isNaN(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function sanitizeSlug(input: unknown): string {
  return sanitizeString(input, 200).replace(/[^a-z0-9-_]/gi, "");
}

// Verify request Origin/Referer for state-changing routes
export function verifyOrigin(req: Request, allowedOrigin?: string): boolean {
  const rawAllowed = allowedOrigin || process.env.NEXTAUTH_URL || "";
  let allowedHost = "";
  try { allowedHost = rawAllowed ? new URL(rawAllowed).origin : ""; } catch { allowedHost = ""; }

  const isAllowed = (url: string): boolean => {
    if (url.startsWith("http://localhost")) return true;
    if (!allowedHost) return true;
    try { return new URL(url).origin === allowedHost; } catch { return false; }
  };

  const origin  = req.headers.get("origin");
  const referer = req.headers.get("referer");
  // "null" (the literal string) is what some sandboxed/in-app-browser contexts
  // send instead of a real Origin — not a spoofed value, just "can't tell".
  // Treating it as a real mismatch 403's legit checkouts from exactly the
  // in-app browsers (Instagram/Facebook) that most of this store's traffic
  // comes from, so it's handled the same as "no Origin header at all".
  if (origin && origin !== "null") return isAllowed(origin);
  if (referer) return isAllowed(referer);
  return true;
}
