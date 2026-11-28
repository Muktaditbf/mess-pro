import { MonthSwitcher } from "@/components/month-switcher";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { initials } from "@/lib/auth";
import type { MonthRow } from "@/lib/data";

/** Page title, the section's tab bar and (for monthly pages) the month switcher: the top of every section page. */
export function SectionHeader({
  title,
  member,
  section,
  month,
}: {
  title: string;
  member: { messName: string; displayName: string; isManager: boolean };
  section: "meals" | "money" | "mess";
  month?: { path: string; months: MonthRow[]; current: MonthRow };
}) {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={title}
        subtitle={member.messName}
        initials={initials(member.displayName)}
      />
      <SectionTabs section={section} isManager={member.isManager} />
      {month && (
        <div className="print:hidden">
          <MonthSwitcher
            path={month.path}
            months={month.months}
            current={month.current}
          />
        </div>
      )}
    </div>
  );
}
