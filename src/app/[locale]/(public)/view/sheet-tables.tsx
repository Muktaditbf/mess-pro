import { formatCount, formatShortDate } from "@/lib/format";
import type { Cell, SheetRows } from "@/lib/month-report/sheet";

/**
 * The month's sheet rows as page tables: row 1 is the title (shown as a line under the page title), each heading
 * starts a section, a table-header row starts a table, and blank rows end it. Columns whose header is in `hide`
 * are left out.
 */
export function SheetTables({
  sheet,
  locale,
  hide,
}: {
  sheet: SheetRows;
  locale: string;
  hide: string[];
}) {
  const { rows, headings, tableHeaders } = sheet;
  const show = (cell: Cell) =>
    typeof cell === "number"
      ? formatCount(Math.round(cell * 100) / 100, locale)
      : /^\d{4}-\d{2}-\d{2}$/.test(cell)
        ? formatShortDate(cell, locale)
        : cell;
  const sections = headings
    .map((h, i) => {
      const end = i + 1 < headings.length ? headings[i + 1] : rows.length;
      // Blocks of rows between blank lines, remembering where each starts.
      const blocks: { start: number; rows: Cell[][] }[] = [];
      for (let r = h + 1; r < end; r++) {
        const row = rows[r];
        if (!row || row.every((c) => c === "")) continue;
        const last = blocks[blocks.length - 1];
        if (
          last &&
          last.start + last.rows.length === r &&
          !tableHeaders.includes(r)
        )
          last.rows.push(row);
        else blocks.push({ start: r, rows: [row] });
      }
      return { title: String(rows[h][0] ?? ""), blocks };
    })
    .filter((section) => section.blocks.length > 0); // the title row is a heading too; it's shown above

  return (
    <>
      {rows[1] && (
        <p className="-mt-4 text-[15px] text-ink-muted">
          {rows[1].filter((c) => c !== "").join(" · ")}
        </p>
      )}
      {sections.map((section) => (
        <section key={section.title} className="flex flex-col gap-3">
          <h2 className="font-heading text-[20px] font-semibold">
            {section.title}
          </h2>
          {section.blocks.map((block) => {
            const header = tableHeaders.includes(block.start)
              ? block.rows[0]
              : null;
            const hidden = new Set(
              header
                ? header.flatMap((c, i) =>
                    hide.includes(String(c)) ? [i] : [],
                  )
                : [],
            );
            const keep = (row: Cell[]) => row.filter((_, i) => !hidden.has(i));
            const body = header ? block.rows.slice(1) : block.rows;
            return (
              // Focusable and named: wide tables scroll sideways on phones, and keyboard users must reach them.
              <div
                key={block.start}
                role="group"
                aria-label={section.title}
                tabIndex={0}
                className="overflow-x-auto rounded-block border border-line bg-surface focus-visible:outline-2 focus-visible:outline-ring"
              >
                <table className="w-full min-w-max border-collapse text-[15px]">
                  {header && (
                    <thead>
                      <tr>
                        {keep(header).map((c, i) => (
                          <th
                            key={i}
                            scope="col"
                            className="border-b border-line px-3 py-2 text-left font-semibold whitespace-nowrap"
                          >
                            {show(c)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {body.map((row, r) => (
                      <tr
                        key={r}
                        className="border-b border-line last:border-0"
                      >
                        {keep(row).map((c, i) => {
                          const Tag = i === 0 ? "th" : "td";
                          return (
                            <Tag
                              key={i}
                              scope={i === 0 ? "row" : undefined}
                              className={
                                typeof c === "number"
                                  ? "px-3 py-2 text-right whitespace-nowrap tabular-nums"
                                  : "px-3 py-2 text-left font-normal"
                              }
                            >
                              {show(c)}
                            </Tag>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </section>
      ))}
    </>
  );
}
