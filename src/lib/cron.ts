import "server-only";
import { timingSafeEqual } from "node:crypto";

/**
 * The scheduled-job routes are called by Supabase pg_cron + pg_net with `x-cron-secret: <CRON_SECRET>`
 * (see docs/SELF-HOSTING.md). Returns the error response to send, or null when the caller may go on.
 */
export function cronRefusal(request: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (!secret)
    return Response.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  const given = Buffer.from(request.headers.get("x-cron-secret") ?? "");
  const expected = Buffer.from(secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return Response.json({ error: "Forbidden" }, { status: 403 });
  return null;
}
