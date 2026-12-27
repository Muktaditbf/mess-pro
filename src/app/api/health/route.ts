import { connection } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Is the app well? 200 = yes; 503 = the database doesn't answer, or something new went wrong in the last hour
 * (sign-in emails included). .github/workflows/uptime.yml asks every 30 minutes. Says nothing about what failed:
 * the owner reads that on /admin.
 */
export async function GET() {
  await connection();
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count, error } = await createAdminClient()
    .from("app_errors")
    .select("*", { count: "exact", head: true })
    .gte("first_seen", hourAgo);
  const newErrors = count ?? 0;
  const ok = !error && newErrors === 0;
  return Response.json(
    { ok, database: !error, newErrors },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
