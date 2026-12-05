"use client";

import { Copy, Download, FileSpreadsheet, Link2, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  useActionState,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import {
  applyImport,
  connectWithoutImport,
  discardSheetEdits,
  readSheet,
  type ImportDraft,
} from "@/actions/import";
import { FieldError } from "@/components/action-feedback";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRouter } from "@/i18n/navigation";
import { attempt } from "@/lib/errors";
import { formatDate, formatMonth, formatTaka } from "@/lib/format";
import {
  buildPlan,
  type ImportChoices,
  type NameChoice,
} from "@/lib/import/plan";
import { cn } from "@/lib/utils";

const monthLabel = (key: string, locale: string) =>
  formatMonth(Number(key.slice(0, 4)), Number(key.slice(5, 7)), locale);

const selectClass =
  "h-12 w-full rounded-[14px] border border-input bg-surface px-3 text-[16px]";

// ---------------------------------------------------------------- export
export function ExportCard({
  months,
}: {
  months: { key: string; year: number; month: number; closed: boolean }[];
}) {
  const t = useTranslations("importPage");
  const locale = useLocale();
  const [key, setKey] = useState(months[0]?.key ?? "");
  const chosen = months.find((m) => m.key === key);
  const link =
    "inline-flex h-12 items-center gap-2 rounded-[14px] border border-line bg-surface px-5 text-[16px] font-medium transition-colors hover:bg-accent";

  return (
    <section aria-labelledby="export-heading" className="flex flex-col gap-4">
      <h2
        id="export-heading"
        className="font-heading text-[20px] font-semibold"
      >
        {t("exportTitle")}
      </h2>
      <p className="max-w-prose text-[15px] text-ink-muted">
        {t("exportHint")}
      </p>
      <div className="max-w-xs">
        <Label htmlFor="export-month">{t("month")}</Label>
        <select
          id="export-month"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          className={cn(selectClass, "mt-2")}
        >
          {months.map((m) => (
            <option key={m.key} value={m.key}>
              {formatMonth(m.year, m.month, locale)}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        <a
          href={`/api/export?month=${key}&locale=${locale}`}
          download
          className={buttonVariants()}
        >
          <Download aria-hidden />
          {t("downloadExcel")}
        </a>
        <a
          href={`/api/export?month=${key}&locale=${locale}&template=1`}
          download
          className={link}
        >
          <FileSpreadsheet className="size-4" aria-hidden />
          {t("downloadTemplate")}
        </a>
        {chosen?.closed && (
          <a href={`/api/report?month=${key}`} download className={link}>
            <Download className="size-4" aria-hidden />
            {t("savedReport")}
          </a>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- import
const readSafely = async (
  prev: Parameters<typeof readSheet>[0],
  form: FormData,
) => {
  try {
    return await readSheet(prev, form);
  } catch {
    return { ok: false as const, error: "unexpected" };
  }
};

export function ImportCard({
  serviceEmail,
  initial,
}: {
  serviceEmail: string | null;
  /** A saved draft to review straight away (hand edits found in the Google Sheet). */
  initial?: ImportDraft;
}) {
  const t = useTranslations("importPage");
  const te = useTranslations("errors");
  const [mode, setMode] = useState<"file" | "link">("file");
  const [state, action, reading] = useActionState(readSafely, null);
  const form = useRef<HTMLFormElement>(null);
  const tabField = useRef<HTMLInputElement>(null);

  const copyEmail = async () => {
    if (!serviceEmail) return;
    try {
      await navigator.clipboard.writeText(serviceEmail);
      toast.success(t("emailCopied"));
    } catch {
      toast.message(serviceEmail);
    }
  };

  return (
    <section aria-labelledby="import-heading" className="flex flex-col gap-4">
      <h2
        id="import-heading"
        className="font-heading text-[20px] font-semibold"
      >
        {t("importTitle")}
      </h2>
      <p className="max-w-prose text-[15px] text-ink-muted">
        {t("importHint")}
      </p>

      <form ref={form} action={action} className="flex max-w-xl flex-col gap-4">
        <div
          role="radiogroup"
          aria-label={t("from")}
          className="flex flex-wrap gap-2"
        >
          {(["file", "link"] as const).map((m) => (
            <label
              key={m}
              className="flex min-h-12 cursor-pointer items-center gap-2 rounded-[14px] border border-line px-4 text-[16px] has-checked:border-ink has-checked:bg-accent"
            >
              <input
                type="radio"
                name="mode"
                value={m}
                checked={mode === m}
                onChange={() => setMode(m)}
                className="sr-only"
              />
              {m === "file" ? (
                <Upload className="size-4" aria-hidden />
              ) : (
                <Link2 className="size-4" aria-hidden />
              )}
              {t(m === "file" ? "fromFile" : "fromLink")}
            </label>
          ))}
        </div>

        {mode === "file" ? (
          <div>
            <Label htmlFor="import-file">{t("file")}</Label>
            <Input
              id="import-file"
              name="file"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              required
              className="mt-2 pt-2.5"
            />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Label htmlFor="import-link">{t("link")}</Label>
            {serviceEmail ? (
              <p className="text-[14px] text-ink-muted">
                {t("shareFirst")}{" "}
                <button
                  type="button"
                  onClick={copyEmail}
                  className="inline-flex items-center gap-1 font-medium break-all text-ink underline underline-offset-4"
                >
                  {serviceEmail}
                  <Copy className="size-3.5 shrink-0" aria-hidden />
                </button>
              </p>
            ) : (
              <p className="text-[14px] text-ink-muted">{t("noGoogle")}</p>
            )}
            <Input
              id="import-link"
              name="link"
              type="url"
              required
              placeholder="https://docs.google.com/spreadsheets/d/…"
            />
          </div>
        )}
        <input ref={tabField} type="hidden" name="tab" defaultValue="" />
        <FieldError
          id="import-error"
          message={state && !state.ok ? te(state.error) : undefined}
        />
        <Button type="submit" disabled={reading} className="self-start">
          {reading ? t("reading") : t("read")}
        </Button>
      </form>

      {!state && initial && (
        <ImportPreview key={initial.draftId} draft={initial} onTab={() => {}} />
      )}
      {state?.ok && (
        <ImportPreview
          key={`${state.draftId}`}
          draft={state}
          onTab={(tab) => {
            if (tabField.current) tabField.current.value = tab;
            form.current?.requestSubmit();
          }}
        />
      )}
    </section>
  );
}

function ImportPreview({
  draft,
  onTab,
}: {
  draft: ImportDraft;
  onTab: (tab: string) => void;
}) {
  const t = useTranslations("importPage");
  const te = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const money = (p: number) => formatTaka(p, locale);
  const [names, setNames] = useState<Record<string, NameChoice>>(() =>
    Object.fromEntries(draft.names.map((n) => [n.key, n.suggestion ?? "skip"])),
  );
  // From the app's own tab only the meals can be taken back: its money lists include entries made in the app.
  const handEdits = draft.source === "sheet_edits";
  const [sections, setSections] = useState<ImportChoices["sections"]>({
    meals: draft.found.meals.length > 0,
    deposits: !handEdits && draft.found.deposits.length > 0,
    bazar: !handEdits && draft.found.bazar.length > 0,
    bills: !handEdits && draft.found.bills.length > 0,
  });
  const [billsPaid, setBillsPaid] = useState(true);
  const [applying, start] = useTransition();
  const choices: ImportChoices = { names, sections, billsPaid };
  const { preview } = useMemo(
    () => buildPlan(draft.found, choices, draft.month, draft.source),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- choices is rebuilt from these three every render
    [draft, names, sections, billsPaid],
  );
  const month = monthLabel(draft.found.month!, locale);
  const members = draft.month.members.filter(
    (m) => !m.leftOn || m.leftOn >= `${draft.found.month}-01`,
  );
  const unmatched = draft.names.filter((n) => names[n.key] === "skip");

  const apply = () =>
    start(async () => {
      const result = await attempt(() => applyImport(draft.draftId, choices));
      if (result.ok) {
        toast.success(t("imported", { month }));
        router.push({
          pathname: "/money",
          query: { month: draft.found.month! },
        });
      } else toast.error(te(result.error));
    });

  const sectionRows: {
    key: keyof ImportChoices["sections"];
    label: string;
    detail: string;
    found: number;
  }[] = [
    {
      key: "meals",
      label: t("meals"),
      found: draft.found.meals.length,
      detail: t("mealsDetail", {
        changed: preview.mealsChanged,
        same: preview.mealsSame,
      }),
    },
    {
      key: "deposits",
      label: t("deposits"),
      found: draft.found.deposits.length,
      detail: t("listDetail", {
        count: preview.deposits.count,
        total: money(preview.deposits.total),
      }),
    },
    {
      key: "bazar",
      label: t("bazar"),
      found: draft.found.bazar.length,
      detail: t("listDetail", {
        count: preview.bazar.count,
        total: money(preview.bazar.total),
      }),
    },
    {
      key: "bills",
      label: t("bills"),
      found: draft.found.bills.length,
      detail: t("billsDetail", {
        count: preview.bills.count,
        total: money(preview.bills.total),
      }),
    },
  ];

  return (
    <div
      aria-labelledby="preview-heading"
      role="region"
      className="flex flex-col gap-6 rounded-block border border-line bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-col gap-1">
        <h3
          id="preview-heading"
          className="font-heading text-[20px] font-semibold"
        >
          {t(handEdits ? "editsTitle" : "previewTitle", { month })}
        </h3>
        <p className="text-[15px] text-ink-muted">
          {t(handEdits ? "editsHint" : "previewHint")}
        </p>
        {draft.connect && (
          <p role="status" className="text-[15px] font-medium">
            {t("connectBanner")}
          </p>
        )}
      </div>

      {draft.tabs.length > 1 && (
        <div className="max-w-xs">
          <Label htmlFor="import-tab">{t("tab")}</Label>
          <select
            id="import-tab"
            defaultValue={draft.tab}
            onChange={(e) => onTab(e.target.value)}
            className={cn(selectClass, "mt-2")}
          >
            {draft.tabs.map((tab) => (
              <option key={tab} value={tab}>
                {tab}
              </option>
            ))}
          </select>
        </div>
      )}

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-[17px] font-semibold">
          {t("people")}
        </legend>
        <p className="text-[14px] text-ink-muted">{t("peopleHint")}</p>
        {unmatched.length > 1 && (
          <Button
            type="button"
            variant="outline"
            className="self-start"
            onClick={() =>
              setNames((prev) => ({
                ...prev,
                ...Object.fromEntries(unmatched.map((n) => [n.key, "new"])),
              }))
            }
          >
            {t("addAllNew", { count: unmatched.length })}
          </Button>
        )}
        <ul className="divide-y divide-line border-y border-line">
          {draft.names.map((n) => (
            <li
              key={n.key}
              className="grid min-h-16 items-center gap-2 py-2 sm:grid-cols-[1fr_16rem]"
            >
              <span className="flex flex-col">
                <label
                  htmlFor={`who-${n.key}`}
                  className="text-[16px] font-medium"
                >
                  “{n.spelling}”
                </label>
                {names[n.key] === "skip" && (
                  <span
                    id={`who-${n.key}-hint`}
                    className="text-[13px] text-ink-muted"
                  >
                    {t("notImported")}
                  </span>
                )}
              </span>
              <select
                id={`who-${n.key}`}
                aria-describedby={
                  names[n.key] === "skip" ? `who-${n.key}-hint` : undefined
                }
                value={names[n.key]}
                onChange={(e) =>
                  setNames((prev) => ({ ...prev, [n.key]: e.target.value }))
                }
                className={selectClass}
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
                <option value="new">{t("newMember")}</option>
                <option value="skip">{t("skip")}</option>
              </select>
            </li>
          ))}
        </ul>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[17px] font-semibold">{t("what")}</legend>
        {sectionRows
          .filter((s) => s.found > 0 && (!handEdits || s.key === "meals"))
          .map((s) => (
            <label
              key={s.key}
              className="flex min-h-12 cursor-pointer items-start gap-3 rounded-[14px] border border-line px-4 py-3 has-checked:border-ink"
            >
              <input
                type="checkbox"
                checked={sections[s.key]}
                onChange={(e) =>
                  setSections((prev) => ({
                    ...prev,
                    [s.key]: e.target.checked,
                  }))
                }
                className="mt-1 size-5 accent-[var(--night)]"
              />
              <span>
                <span className="block text-[16px] font-medium">{s.label}</span>
                <span className="block text-[14px] text-ink-muted">
                  {s.detail}
                </span>
                {s.key !== "meals" &&
                  sections[s.key] &&
                  preview[s.key].replaced > 0 && (
                    <span className="block text-[14px] text-ink-muted">
                      {t("replaces", { count: preview[s.key].replaced })}
                    </span>
                  )}
                {s.key !== "meals" &&
                  sections[s.key] &&
                  preview[s.key].appEntered > 0 && (
                    <span className="block text-[14px] text-chili">
                      {t("appEntered", { count: preview[s.key].appEntered })}
                    </span>
                  )}
              </span>
            </label>
          ))}
        {sections.bills && draft.found.bills.length > 0 && (
          <label className="flex min-h-12 items-center gap-3 px-1 text-[15px]">
            <input
              type="checkbox"
              checked={billsPaid}
              onChange={(e) => setBillsPaid(e.target.checked)}
              className="size-5 accent-[var(--night)]"
            />
            {t("billsPaid")}
          </label>
        )}
      </fieldset>

      {(preview.joinDates.length > 0 ||
        preview.newMembers.length > 0 ||
        draft.found.notes.length > 0 ||
        preview.skipped.length > 0) && (
        <div className="flex flex-col gap-1 text-[15px]">
          <p className="text-[17px] font-semibold">{t("alsoHappens")}</p>
          <ul className="list-disc pl-5">
            {preview.joinDates.map((j) => (
              <li key={j.name}>
                {t("joinDate", {
                  name: j.name,
                  from: formatDate(j.from, locale),
                  to: formatDate(j.to, locale),
                })}
              </li>
            ))}
            {preview.newMembers.map((name) => (
              <li key={name}>{t("willAdd", { name })}</li>
            ))}
            {draft.found.notes.map((note, i) =>
              note.kind === "dateMoved" ? (
                <li key={i}>
                  {t("dateMoved", {
                    from: formatDate(note.from, locale),
                    to: formatDate(note.to, locale),
                  })}
                </li>
              ) : (
                <li key={i}>
                  {t("oddMeal", {
                    name: note.name,
                    date: formatDate(note.date, locale),
                    value: note.value,
                  })}
                </li>
              ),
            )}
            {preview.skipped.length > 0 && (
              <li>{t("skipped", { names: preview.skipped.join(", ") })}</li>
            )}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          onClick={apply}
          disabled={applying || !Object.values(sections).some(Boolean)}
        >
          {applying ? t("importing") : t("apply", { month })}
        </Button>
        {draft.connect && (
          <Button
            variant="outline"
            disabled={applying}
            onClick={() =>
              start(async () => {
                const result = await attempt(() =>
                  connectWithoutImport(draft.draftId),
                );
                if (result.ok) {
                  toast.success(t("connectedWithout"));
                  router.push("/mess/settings");
                } else toast.error(te(result.error));
              })
            }
          >
            {t("connectWithout")}
          </Button>
        )}
        {handEdits && (
          <Button
            variant="outline"
            disabled={applying}
            onClick={() =>
              start(async () => {
                const result = await attempt(() =>
                  discardSheetEdits(draft.draftId),
                );
                if (result.ok) {
                  toast.success(t("editsDiscarded"));
                  router.push("/mess/import");
                } else toast.error(te(result.error));
              })
            }
          >
            {t("discardEdits")}
          </Button>
        )}
      </div>
    </div>
  );
}
