import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { reportPath } from "@/lib/close-month";

/** The Excel report saved when a month closed (members of the mess only; storage RLS checks it again). */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session?.member) return new Response("Sign in first", { status: 401 });
  const key = request.nextUrl.searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(key))
    return new Response("Bad month", { status: 400 });
  const month = { year: Number(key.slice(0, 4)), month: Number(key.slice(5)) };
  const { data, error } = await session.supabase.storage
    .from("reports")
    .download(reportPath(session.member.messId, month));
  if (error || !data) return new Response("Not found", { status: 404 });
  return new Response(data, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="mess-pro-${key}-saved.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
