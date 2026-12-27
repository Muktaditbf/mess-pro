import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Deleting a bazar keeps its photo so "Undo" can bring both back. Once undo has passed, this nightly step removes
 * the photos no bazar uses any more. Looks a week back, in case the job missed some nights.
 */
export async function removeDeletedReceipts() {
  const admin = createAdminClient();
  const hour = 60 * 60 * 1000;
  const { data: deleted } = await admin
    .from("audit_log")
    .select("path:old->>receipt_path")
    .eq("table_name", "bazar_entries")
    .eq("action", "DELETE")
    .not("old->>receipt_path", "is", null)
    .lt("created_at", new Date(Date.now() - hour).toISOString())
    .gt("created_at", new Date(Date.now() - 7 * 24 * hour).toISOString())
    .throwOnError();
  const paths = [...new Set(deleted.map((d) => String(d.path)))];
  if (paths.length === 0) return 0;
  const { data: used } = await admin
    .from("bazar_entries")
    .select("receipt_path")
    .in("receipt_path", paths)
    .throwOnError();
  const kept = new Set(used.map((u) => u.receipt_path));
  const unused = paths.filter((p) => !kept.has(p));
  if (unused.length === 0) return 0;
  const { error } = await admin.storage.from("receipts").remove(unused);
  if (error) throw error;
  return unused.length;
}
