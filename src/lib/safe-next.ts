/** Only same-site paths like "/join?code=AB12CD" are allowed as a post-login target (no open redirects). */
export function safeNextPath(next: string | null | undefined): string {
  if (
    !next ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.includes("\\") ||
    // Browsers drop tabs and newlines, so "/\t/evil.com" would become "//evil.com".
    /[\u0000-\u001f\u007f]/.test(next)
  ) {
    return "/today";
  }
  return next;
}
