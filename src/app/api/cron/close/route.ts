import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { closeFinishedMonths } from "@/lib/close-month";

/**
 * Closes finished months (the running month closes at its end). Called daily at 00:01 Dhaka time by Supabase
 * pg_cron + pg_net with the header `x-cron-secret: <CRON_SECRET>` (see docs/SELF-HOSTING.md). Safe to call any time.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret)
    return Response.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  const given = Buffer.from(request.headers.get("x-cron-secret") ?? "");
  const expected = Buffer.from(secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  const results = await closeFinishedMonths();
  return Response.json({ checked: results.length, results });
}
