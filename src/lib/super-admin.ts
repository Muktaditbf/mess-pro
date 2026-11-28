import "server-only";

/** Super admins are listed by email in SUPER_ADMIN_EMAILS (comma separated). Server only. */
export function isSuperAdmin(email: string | null | undefined): boolean {
  const list = (process.env.SUPER_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return Boolean(email && list.includes(email.toLowerCase()));
}
