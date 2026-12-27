"use client";

import {
  Banknote,
  Check,
  ChevronRight,
  Paperclip,
  ReceiptText,
  Search,
  SearchX,
  ShoppingBasket,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { receiptUrl, setDuty, setEntryStatus } from "@/actions/money";
import {
  BazarForm,
  BillForm,
  DepositForm,
  type Person,
} from "@/components/entry-forms";
import { EmptyState } from "@/components/empty-state";
import { ResponsiveSheet } from "@/components/responsive-sheet";
import { Button, buttonVariants } from "@/components/ui/button";
import { useUndoToast } from "@/components/undo-toast";
import { Link } from "@/i18n/navigation";
import { matchesEntry } from "@/lib/find-entries";
import { formatDate, formatShortDate, formatTaka } from "@/lib/format";
import type { RawBazar, RawBill, RawDeposit } from "@/lib/month-report";
import { cn } from "@/lib/utils";
import { attempt } from "@/lib/errors";

type Common = {
  people: Person[];
  names: Record<string, string>;
  myMemberId: string;
  myUserId: string;
  isManager: boolean;
  isOpen: boolean;
  today: string;
};

type Editing =
  | { kind: "bazar"; entry: RawBazar }
  | { kind: "deposit"; entry: RawDeposit }
  | { kind: "bill"; entry: RawBill }
  | null;

function StatusBadge({
  status,
}: {
  status: "pending" | "approved" | "rejected";
}) {
  const t = useTranslations("moneyPage");
  if (status === "approved") return null;
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[12px] font-medium",
        status === "pending"
          ? "bg-turmeric text-on-turmeric"
          : "bg-chili/15 text-chili",
      )}
    >
      {t(status === "pending" ? "pending" : "rejected")}
    </span>
  );
}

export function Approvals({
  bazar,
  deposits,
  names,
}: {
  bazar: RawBazar[];
  deposits: RawDeposit[];
  names: Record<string, string>;
}) {
  const t = useTranslations("moneyPage");
  const tf = useTranslations("forms");
  const te = useTranslations("errors");
  const locale = useLocale();
  const undoToast = useUndoToast();
  const [, start] = useTransition();
  // Answered rows fold away at once; the server's fresh list then leaves them out.
  const [gone, setGone] = useState<string[]>([]);
  const decide = (
    entries: { kind: "bazar" | "deposit"; id: string }[],
    status: "approved" | "rejected",
  ) => {
    const ids = entries.map((e) => e.id);
    const comeBack = () => setGone((g) => g.filter((id) => !ids.includes(id)));
    setGone((g) => [...g, ...ids]);
    start(async () => {
      const result = await attempt(() => setEntryStatus(entries, status));
      if (result.ok)
        undoToast(
          t(status === "approved" ? "approvedToast" : "rejectedToast"),
          () => setEntryStatus(entries, "pending"),
          comeBack,
        );
      else {
        comeBack();
        toast.error(te(result.error));
      }
    });
  };

  const items = [
    ...bazar.map((b) => ({
      kind: "bazar" as const,
      id: b.id,
      amount: b.amount,
      date: b.date,
      title: b.note || t("bazar"),
      who: names[b.paidBy ?? ""],
    })),
    // A deposit that comes from a bazar is approved together with that bazar, so it isn't listed twice.
    ...deposits
      .filter((d) => !d.bazarEntryId)
      .map((d) => ({
        kind: "deposit" as const,
        id: d.id,
        amount: d.amount,
        date: d.date,
        title: `${tf("deposit")}: ${names[d.memberId] ?? ""}`,
        who: d.trxId ? `TrxID ${d.trxId}` : tf(d.method),
      })),
  ];
  if (items.length === 0) return null;
  const waiting = items.filter((i) => !gone.includes(i.id));

  return (
    <section
      aria-labelledby="approvals-heading"
      hidden={waiting.length === 0}
      className="rounded-block bg-surface p-5 shadow-raised"
    >
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
        <h2
          id="approvals-heading"
          className="font-heading text-[18px] font-semibold sm:text-[20px]"
        >
          {t("approvals")}
        </h2>
        {waiting.length > 1 && (
          <button
            type="button"
            onClick={() => decide(waiting, "approved")}
            className="h-11 rounded-full bg-tone-soft px-3 text-[14px] font-semibold text-ink sm:px-4 sm:text-[15px]"
          >
            {t("approveAll")}
          </button>
        )}
      </div>
      <ul className="mt-2 divide-y divide-line">
        {items.map((item) => (
          <li
            key={item.id}
            data-gone={gone.includes(item.id) || undefined}
            inert={gone.includes(item.id)}
            className="fold"
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="my-3 flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[16px] font-medium">
                  {item.title}
                </span>
                <span className="text-[13px] text-ink-muted">
                  {formatDate(item.date, locale)}
                  {item.who ? `, ${item.who}` : ""}
                </span>
              </span>
              <span className="font-heading text-[18px] font-semibold tabular-nums">
                {formatTaka(item.amount, locale)}
              </span>
              <span className="flex gap-2">
                <button
                  type="button"
                  aria-label={`${t("reject")}: ${item.title}`}
                  onClick={() => decide([item], "rejected")}
                  className="flex size-11 items-center justify-center rounded-full border border-line transition-colors hover:bg-accent"
                >
                  <X className="size-5 text-chili" aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={`${t("approve")}: ${item.title}`}
                  onClick={() => decide([item], "approved")}
                  className="flex size-11 items-center justify-center rounded-full bg-night text-on-night transition-opacity hover:opacity-90"
                >
                  <Check className="size-5" aria-hidden />
                </button>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Search and quick filters above a list. Short lists don't need them. */
function useFinder(filters: string[]) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const t = useTranslations("moneyPage");
  const tf = useTranslations("forms");
  const reset = () => {
    setQuery("");
    setFilter("all");
  };
  const label = (f: string) =>
    ["all", "pending", "fromCash", "ownMoney"].includes(f) ? t(f) : tf(f);
  const bar = (
    <div className="mt-3 flex flex-col gap-2.5">
      <label className="flex h-12 items-center gap-2.5 rounded-full border border-line bg-surface px-4 focus-within:border-tone focus-within:ring-3 focus-within:ring-tone-soft">
        <Search className="size-5 shrink-0 text-ink-muted" aria-hidden />
        <input
          type="search"
          aria-label={t("find")}
          placeholder={t("find")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-muted"
        />
      </label>
      <div
        role="group"
        aria-label={t("filter")}
        className="-mx-4 flex [scrollbar-width:none] gap-2 overflow-x-auto px-4 py-0.5"
      >
        {["all", ...filters].map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className="h-11 shrink-0 rounded-full border border-line bg-surface px-4 text-[14px] font-medium aria-pressed:border-transparent aria-pressed:bg-tone aria-pressed:text-on-tone"
          >
            {label(f)}
          </button>
        ))}
      </div>
    </div>
  );
  const nothing = (
    <EmptyState icon={SearchX} text={t("nothingFound")}>
      <Button variant="outline" onClick={reset}>
        {t("showAll")}
      </Button>
    </EmptyState>
  );
  return { query, filter, bar, nothing };
}
const FINDER_FROM = 5; // entries

function EntryRow({
  title,
  detail,
  amount,
  badge,
  editable,
  onEdit,
  extra,
  negative,
}: {
  title: string;
  detail: string;
  amount: number;
  badge?: React.ReactNode;
  editable: boolean;
  onEdit: () => void;
  extra?: React.ReactNode;
  negative?: boolean;
}) {
  const t = useTranslations("moneyPage");
  const locale = useLocale();
  const body = (
    <>
      <span className="flex min-w-0 flex-1 flex-col text-left">
        <span className="flex flex-wrap items-center gap-2 text-[16px] font-medium">
          <span className="truncate">{title}</span>
          {badge}
        </span>
        <span className="text-[13px] text-ink-muted">{detail}</span>
      </span>
      <span
        className={cn(
          "font-heading text-[18px] font-semibold tabular-nums",
          negative && "text-chili",
        )}
      >
        {formatTaka(negative ? -amount : amount, locale)}
      </span>
    </>
  );
  return (
    <li className="flex items-center gap-2">
      {editable ? (
        <button
          type="button"
          onClick={onEdit}
          className="flex min-h-16 flex-1 items-center gap-3 py-2 transition-colors hover:bg-accent"
        >
          <span className="sr-only">{t("change")}: </span>
          {body}
          <ChevronRight
            className="size-5 shrink-0 text-ink-muted"
            aria-hidden
          />
        </button>
      ) : (
        <span className="flex min-h-16 flex-1 items-center gap-3 py-2">
          {body}
        </span>
      )}
      {extra}
    </li>
  );
}

export function MoneyLists({
  bazar,
  bills,
  deposits,
  categories,
  monthId,
  billsMode,
  only,
  ...common
}: Common & {
  bazar: RawBazar[];
  bills: RawBill[];
  deposits: RawDeposit[];
  categories: { id: string; label: string }[];
  monthId: string;
  billsMode: "pool" | "separate";
  /** Show one list (a Money tab); all three by default. */
  only?: "bazar" | "bills" | "deposits";
}) {
  const t = useTranslations("moneyPage");
  const tf = useTranslations("forms");
  const locale = useLocale();
  const [editing, setEditing] = useState<Editing>(null);
  const close = () => setEditing(null);
  const bazarFinder = useFinder(["pending", "fromCash", "ownMoney"]);
  const depositFinder = useFinder([
    "pending",
    "cash",
    "bkash",
    "nagad",
    "other",
  ]);
  const { names, isManager, isOpen, myUserId } = common;

  // Managers can change anything in an open month; members their own entries while they wait.
  const canEdit = (createdBy: string | null, status: string) =>
    isOpen && (isManager || (createdBy === myUserId && status === "pending"));

  const shownBazar = bazar.filter(
    (b) =>
      matchesEntry(
        bazarFinder.query,
        [b.note, names[b.paidBy ?? ""], ...b.shopperIds.map((id) => names[id])],
        b.amount,
      ) &&
      (bazarFinder.filter === "all" ||
        (bazarFinder.filter === "pending" && b.status === "pending") ||
        (bazarFinder.filter === "fromCash" && !b.paidBy) ||
        (bazarFinder.filter === "ownMoney" && !!b.paidBy)),
  );
  const shownDeposits = deposits.filter(
    (d) =>
      matchesEntry(
        depositFinder.query,
        [names[d.memberId], d.note, d.trxId],
        d.amount,
      ) &&
      (depositFinder.filter === "all" ||
        depositFinder.filter ===
          (depositFinder.filter === "pending" ? d.status : d.method)),
  );
  const addLink = (href: string, text: string) =>
    isOpen && (
      <Link href={href} className={buttonVariants()}>
        {text}
      </Link>
    );

  // Open the tab right away (phones block pop-ups opened after a wait), then point it at the photo.
  const openReceipt = async (path: string) => {
    const tab = window.open("", "_blank");
    const url = await receiptUrl(path).catch(() => null);
    if (url && tab) tab.location.href = url;
    else {
      tab?.close();
      toast.error(t("receiptMissing"));
    }
  };

  return (
    <>
      {(!only || only === "bazar") && (
        <section aria-labelledby="bazar-heading">
          <h2
            id="bazar-heading"
            className="font-heading text-[20px] font-semibold"
          >
            {t("bazar")}
          </h2>
          {bazar.length >= FINDER_FROM && bazarFinder.bar}
          {bazar.length === 0 ? (
            <EmptyState icon={ShoppingBasket} text={t("bazarEmpty")}>
              {addLink("/add/bazar", tf("addBazar"))}
            </EmptyState>
          ) : shownBazar.length === 0 ? (
            bazarFinder.nothing
          ) : (
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {shownBazar.map((b) => (
                <EntryRow
                  key={b.id}
                  title={b.note || t("bazar")}
                  detail={[
                    formatShortDate(b.date, locale),
                    b.shopperIds.length > 0 &&
                      t("shoppedBy", {
                        names: b.shopperIds
                          .map((id) => names[id] ?? "")
                          .join(", "),
                      }),
                    b.paidBy
                      ? t("paidBy", { name: names[b.paidBy] ?? "" })
                      : t("paidByCash"),
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  amount={b.amount}
                  badge={<StatusBadge status={b.status} />}
                  editable={canEdit(b.createdBy, b.status)}
                  onEdit={() => setEditing({ kind: "bazar", entry: b })}
                  extra={
                    b.receiptPath ? (
                      <button
                        type="button"
                        aria-label={t("receipt")}
                        data-tip={t("receipt")}
                        onClick={() => openReceipt(b.receiptPath!)}
                        className="flex size-11 items-center justify-center rounded-full text-ink-muted hover:bg-accent"
                      >
                        <Paperclip className="size-5" aria-hidden />
                      </button>
                    ) : undefined
                  }
                />
              ))}
            </ul>
          )}
        </section>
      )}

      {(!only || only === "bills") && (
        <section aria-labelledby="bills-heading">
          <h2
            id="bills-heading"
            className="font-heading text-[20px] font-semibold"
          >
            {t("bills")}
          </h2>
          {bills.length === 0 ? (
            <EmptyState icon={ReceiptText} text={t("billsEmpty")}>
              {isManager && addLink("/add/bill", tf("addBill"))}
            </EmptyState>
          ) : (
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {bills.map((b) => (
                <EntryRow
                  key={b.id}
                  title={b.category}
                  detail={[
                    billsMode === "separate"
                      ? b.paidBy
                        ? t("collectedBy", { name: names[b.paidBy] ?? "" })
                        : null
                      : b.paidBy
                        ? t("paidBy", { name: names[b.paidBy] ?? "" })
                        : t("paidByCash"),
                    b.note,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  amount={b.amount}
                  badge={
                    <>
                      {b.recurring && (
                        <span className="rounded-full bg-accent px-2 py-0.5 text-[12px] font-medium">
                          {t("recurring")}
                        </span>
                      )}
                      {b.shares && (
                        <span className="rounded-full bg-accent px-2 py-0.5 text-[12px] font-medium">
                          {t("byPerson")}
                        </span>
                      )}
                    </>
                  }
                  editable={isOpen && isManager}
                  onEdit={() => setEditing({ kind: "bill", entry: b })}
                />
              ))}
            </ul>
          )}
        </section>
      )}

      {(!only || only === "deposits") && (
        <section aria-labelledby="deposits-heading">
          <h2
            id="deposits-heading"
            className="font-heading text-[20px] font-semibold"
          >
            {t("deposits")}
          </h2>
          {deposits.length >= FINDER_FROM && depositFinder.bar}
          {deposits.length === 0 ? (
            <EmptyState icon={Banknote} text={t("depositsEmpty")}>
              {addLink("/add/deposit", tf("addDeposit"))}
            </EmptyState>
          ) : shownDeposits.length === 0 ? (
            depositFinder.nothing
          ) : (
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {shownDeposits.map((d) => (
                <EntryRow
                  key={d.id}
                  title={names[d.memberId] ?? ""}
                  detail={[
                    formatShortDate(d.date, locale),
                    tf(d.method),
                    d.trxId && `TrxID ${d.trxId}`,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  amount={d.amount}
                  negative={d.type === "refund"}
                  badge={
                    <>
                      {d.type === "refund" && (
                        <span className="rounded-full bg-accent px-2 py-0.5 text-[12px] font-medium">
                          {t("refund")}
                        </span>
                      )}
                      {d.bazarEntryId && (
                        <span className="rounded-full bg-accent px-2 py-0.5 text-[12px] font-medium">
                          {t("fromBazar")}
                        </span>
                      )}
                      <StatusBadge status={d.status} />
                    </>
                  }
                  editable={!d.bazarEntryId && canEdit(d.createdBy, d.status)}
                  onEdit={() => setEditing({ kind: "deposit", entry: d })}
                />
              ))}
            </ul>
          )}
        </section>
      )}

      <ResponsiveSheet
        open={editing !== null}
        onOpenChange={(open) => !open && close()}
        title={tf(
          editing?.kind === "bazar"
            ? "editBazar"
            : editing?.kind === "bill"
              ? "editBill"
              : "editDeposit",
        )}
      >
        {editing?.kind === "bazar" && (
          <BazarForm {...common} entry={editing.entry} onDone={close} />
        )}
        {editing?.kind === "deposit" && (
          <DepositForm {...common} entry={editing.entry} onDone={close} />
        )}
        {editing?.kind === "bill" && (
          <BillForm
            people={common.people}
            categories={categories}
            monthId={monthId}
            billsMode={billsMode}
            entry={editing.entry}
            onDone={close}
          />
        )}
      </ResponsiveSheet>
    </>
  );
}

export function DutyRota({
  days,
  duty,
  people,
  isManager,
}: {
  days: string[];
  duty: Record<string, string>;
  people: Person[];
  isManager: boolean;
}) {
  const t = useTranslations("moneyPage");
  const te = useTranslations("errors");
  const locale = useLocale();
  const [pending, start] = useTransition();
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));

  const assign = (date: string, memberId: string) =>
    start(async () => {
      const result = await attempt(() => setDuty(date, memberId || null));
      if (result.ok) toast.success(t("dutySaved"));
      else toast.error(te(result.error));
    });

  return (
    <section aria-labelledby="duty-heading">
      <h2 id="duty-heading" className="font-heading text-[20px] font-semibold">
        {t("duty")}
      </h2>
      <p className="mt-1 text-[15px] text-ink-muted">
        {t("dutyHint")} {isManager && t("dutyHintManager")}
      </p>
      <ul className="mt-2 divide-y divide-line border-y border-line">
        {days.map((day) => (
          <li
            key={day}
            className="flex min-h-14 items-center justify-between gap-3 py-1"
          >
            <span className="text-[15px] tabular-nums">
              {formatShortDate(day, locale)}
            </span>
            {isManager ? (
              <select
                aria-label={t("dutyFor", {
                  date: formatShortDate(day, locale),
                })}
                value={duty[day] ?? ""}
                disabled={pending}
                onChange={(e) => assign(day, e.target.value)}
                className="h-11 min-w-44 rounded-[14px] border border-line bg-surface px-3 text-[15px]"
              >
                <option value="">{t("nobody")}</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            ) : (
              <span
                className={cn(
                  "text-[15px] font-medium",
                  !duty[day] && "text-ink-muted",
                )}
              >
                {duty[day] ? names[duty[day]] : t("nobody")}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
