import type { NextRequest } from "next/server";
import { cronRefusal } from "@/lib/cron";
import { closeFinishedMonths } from "@/lib/close-month";

/**
 * Closes finished months (the running month closes at its end). Called daily at 00:01 Dhaka time by Supabase
 * pg_cron + pg_net with the header `x-cron-secret: <CRON_SECRET>` (see docs/SELF-HOSTING.md). Safe to call any time.
 */
export async function POST(request: NextRequest) {
  const refused = cronRefusal(request);
  if (refused) return refused;
  const results = await closeFinishedMonths();
  return Response.json({ checked: results.length, results });
}
