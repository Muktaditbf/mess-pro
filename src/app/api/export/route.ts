import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { monthKey } from "@/lib/data";
import { monthWorkbook } from "@/lib/excel";
import { buildOurSheet } from "@/lib/month-report/our-sheet";
import { buildSheetRows } from "@/lib/month-report/sheet";
import { loadReport } from "@/lib/report";
import { ourSheetLabels, sheetLabels } from "@/lib/sheet-labels";

/**
 * Excel download of one month: an "Our sheet" tab laid out like a hand-kept mess sheet (it imports
 * back), then the detailed tab, the same as the Google Sheet.
 */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session?.member) return new Response("Sign in first", { status: 401 });
  const member = session.member;
  const params = request.nextUrl.searchParams;
  const locale = params.get("locale") === "en" ? "en" : "bn";

  const { month, report } = await loadReport(
    { ...session, member },
    params.get("month") ?? undefined,
    locale,
  );
  const { data: all } = await session.supabase
    .from("mess_members")
    .select("id, display_name")
    .eq("mess_id", member.messId);
  const names = Object.fromEntries(
    (all ?? []).map((m) => [m.id, m.display_name]),
  );
  // ?template=1: the "Our sheet" layout with names and dates only, to fill in by hand and import later.
  const blank = params.get("template") === "1";
  const ours = await ourSheetLabels(locale, member.messName, month);
  const tabs = [
    {
      name: ours.tabName,
      sheet: buildOurSheet(report, names, ours, { blank }),
    },
  ];
  if (!blank) {
    const labels = await sheetLabels(locale, member.messName, month, "excel");
    tabs.push({
      name: monthKey(month),
      sheet: buildSheetRows(report, names, labels),
    });
  }
  const buffer = await monthWorkbook(tabs);

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="mess-pro-${monthKey(month)}${blank ? "-blank" : ""}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
