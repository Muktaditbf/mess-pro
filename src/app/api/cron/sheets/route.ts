import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import {
  checkConnectedSheets,
  previewTruthSync,
  syncAllDue,
} from "@/lib/sheets/sync";

/**
 * Sheets job: retries changed months, then checks every connected sheet for edits made there (they
 * come into the app). Called every minute by Supabase pg_cron + pg_net
 * with the header `x-cron-secret: <CRON_SECRET>` (see docs/SELF-HOSTING.md).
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
  // Review before switching a mess to its own sheet layout: ?preview=<month id>[&tab=<tab title>] changes nothing.
  const preview = request.nextUrl.searchParams.get("preview");
  if (preview) {
    if (!/^[0-9a-f-]{36}$/.test(preview))
      return Response.json({ error: "bad month id" }, { status: 400 });
    const tab = request.nextUrl.searchParams.get("tab") ?? undefined;
    return Response.json(await previewTruthSync(preview, tab));
  }
  const results = await syncAllDue();
  const checked = await checkConnectedSheets();
  return Response.json({ synced: results.length, results, checked });
}
