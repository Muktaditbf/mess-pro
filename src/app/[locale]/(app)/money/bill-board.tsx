"use client";

import { Check, Clock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  decideBillPayment,
  deleteBillPayment,
  recordBillPayment,
  undoDelete,
} from "@/actions/money";
import { HoldButton } from "@/components/hold-button";
import { ResponsiveSheet } from "@/components/responsive-sheet";
import { Button } from "@/components/ui/button";
import { useUndoToast } from "@/components/undo-toast";
import { attempt, type ActionResult } from "@/lib/errors";
import { formatDate, formatTaka } from "@/lib/format";
import type {
  BillShareStatus,
  RawBill,
  RawBillPayment,
} from "@/lib/month-report";
import { cn } from "@/lib/utils";

type Person = { id: string; name: string };

/**
 * Bills collected separately: people × bills, each cell the person's share and whether it's paid.
 * Managers and a bill's collector record payments; a member can say "I paid", which waits for them.
 */
export function BillBoard({
  bills,
  board: savedBoard,
  due: savedDue,
  payments,
  people,
  names,
  myMemberId,
  isManager,
}: {
  bills: RawBill[];
  board: Record<string, BillShareStatus>[];
  due: Record<string, number>;
  payments: RawBillPayment[];
  people: Person[];
  names: Record<string, string>;
  myMemberId: string;
  isManager: boolean;
}) {
  const t = useTranslations("billBoard");
  const te = useTranslations("errors");
  const undoToast = useUndoToast();
  const locale = useLocale();
  const money = (p: number) => formatTaka(p, locale);
  const [open, setOpen] = useState<{ bill: number; memberId: string } | null>(
    null,
  );
  const [pending, start] = useTransition();
  // A payment shows at once; if it's refused, React puts the saved numbers back.
  const [{ board, due }, show] = useOptimistic(
    { board: savedBoard, due: savedDue },
    (
      now,
      c: { bill: number; memberId: string; paid: number; waiting: number },
    ) => {
      const cell = now.board[c.bill]?.[c.memberId];
      if (!cell) return now;
      return {
        board: now.board.map((row, i) =>
          i === c.bill
            ? {
                ...now.board[c.bill],
                [c.memberId]: {
                  ...cell,
                  paid: cell.paid + c.paid,
                  pending: cell.pending + c.waiting,
                },
              }
            : row,
        ),
        due: {
          ...now.due,
          [c.memberId]: Math.max(0, (now.due[c.memberId] ?? 0) - c.paid),
        },
      };
    },
  );
  if (bills.length === 0) return null;

  // Everyone with a share or a payment, in the mess's order (left members too, if they owe).
  const rows = [
    ...people,
    ...Object.keys(due)
      .filter((id) => !people.some((p) => p.id === id))
      .map((id) => ({ id, name: names[id] ?? "" })),
  ].filter((p) => board.some((row) => row[p.id]));
  const totalDue = Object.values(due).reduce((a, b) => a + b, 0);

  /** `paid` and `waiting`: what the open cell gains. */
  const run = (
    call: () => Promise<ActionResult>,
    success: string,
    paid: number,
    waiting: number,
  ) => {
    const cell = open!;
    setOpen(null);
    start(async () => {
      show({ ...cell, paid, waiting });
      const result = await attempt(call);
      if (result.ok) toast.success(success);
      else toast.error(te(result.error));
    });
  };

  const selected = open && {
    bill: bills[open.bill],
    cell: board[open.bill][open.memberId] ?? { share: 0, paid: 0, pending: 0 },
    memberId: open.memberId,
    payments: payments.filter(
      (p) =>
        p.billId === bills[open.bill].id &&
        p.memberId === open.memberId &&
        p.status !== "rejected",
    ),
  };
  const trusted =
    !!selected && (isManager || selected.bill.paidBy === myMemberId);
  const owed = selected
    ? Math.max(0, selected.cell.share - selected.cell.paid)
    : 0;

  return (
    <section
      aria-labelledby="bill-board-heading"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="bill-board-heading"
          className="font-heading text-[20px] font-semibold"
        >
          {t("title")}
        </h2>
        <p className="text-[15px] text-ink-muted">
          {totalDue > 0
            ? t("totalOwed", { amount: money(totalDue) })
            : t("allPaid")}
        </p>
      </div>
      <p className="max-w-prose text-[15px] text-ink-muted">{t("hint")}</p>
      <div
        role="region"
        aria-label={t("title")}
        tabIndex={0}
        className="overflow-x-auto rounded-block border border-line bg-surface"
      >
        <table className="w-max min-w-full border-separate border-spacing-0 text-[15px]">
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 border-b border-line bg-surface px-3 py-3 text-left font-medium"
              >
                {t("member")}
              </th>
              {bills.map((b) => (
                <th
                  key={b.id}
                  scope="col"
                  className="border-b border-line px-3 py-2 text-right align-bottom font-medium"
                >
                  <span className="block whitespace-nowrap">{b.category}</span>
                  <span className="block text-[12px] font-normal whitespace-nowrap text-ink-muted">
                    {b.paidBy
                      ? t("collector", { name: names[b.paidBy] ?? "" })
                      : t("noCollector")}
                  </span>
                </th>
              ))}
              <th
                scope="col"
                className="border-b border-line px-3 py-3 text-right font-medium"
              >
                {t("owed")}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-b border-line bg-surface px-3 py-2 text-left font-medium whitespace-nowrap"
                >
                  {p.name}
                </th>
                {bills.map((b, i) => {
                  const cell = board[i][p.id];
                  if (!cell)
                    return (
                      <td
                        key={b.id}
                        className="border-b border-line px-3 text-right text-ink-muted"
                      >
                        –
                      </td>
                    );
                  const paidUp = cell.paid >= cell.share;
                  return (
                    <td key={b.id} className="border-b border-line p-1">
                      <button
                        type="button"
                        onClick={() => setOpen({ bill: i, memberId: p.id })}
                        aria-label={t("cellLabel", {
                          name: p.name,
                          bill: b.category,
                          share: money(cell.share),
                          state: paidUp
                            ? t("paid")
                            : cell.pending > 0
                              ? t("waiting")
                              : t("notPaid"),
                        })}
                        className={cn(
                          "flex min-h-11 w-full items-center justify-end gap-1.5 rounded-lg px-2 tabular-nums transition-colors hover:bg-accent",
                          paidUp ? "text-leaf" : "text-ink",
                        )}
                      >
                        {paidUp ? (
                          <Check className="size-4" aria-hidden />
                        ) : cell.pending > 0 ? (
                          <Clock
                            className="size-4 text-ink-muted"
                            aria-hidden
                          />
                        ) : null}
                        {money(cell.share)}
                      </button>
                    </td>
                  );
                })}
                <td
                  className={cn(
                    "border-b border-line px-3 text-right font-semibold tabular-nums",
                    (due[p.id] ?? 0) > 0 ? "text-chili" : "text-leaf",
                  )}
                >
                  {money(due[p.id] ?? 0)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ResponsiveSheet
        open={!!selected}
        onOpenChange={(next) => !next && setOpen(null)}
        title={
          selected
            ? t("sheetTitle", {
                name: names[selected.memberId] ?? "",
                bill: selected.bill.category,
              })
            : ""
        }
      >
        {selected && (
          <div className="flex flex-col gap-4 text-[16px]">
            <p>
              {t("shareLine", {
                share: money(selected.cell.share),
                paid: money(selected.cell.paid),
                owed: money(owed),
              })}
            </p>
            {selected.payments.length > 0 && (
              <ul className="divide-y divide-line border-y border-line">
                {selected.payments.map((pay) => (
                  <li
                    key={pay.id}
                    className="flex min-h-14 flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <span>
                      {formatDate(pay.paidOn, locale)}: {money(pay.amount)}
                      {pay.status === "pending" && (
                        <span className="ml-2 text-[14px] text-ink-muted">
                          {t("waiting")}
                        </span>
                      )}
                    </span>
                    <span className="flex gap-2">
                      {trusted && pay.status === "pending" && (
                        <>
                          <Button
                            disabled={pending}
                            onClick={() =>
                              run(
                                () => decideBillPayment(pay.id, true),
                                t("confirmed"),
                                pay.amount,
                                -pay.amount,
                              )
                            }
                          >
                            {t("confirm")}
                          </Button>
                          <Button
                            variant="outline"
                            disabled={pending}
                            onClick={() =>
                              run(
                                () => decideBillPayment(pay.id, false),
                                t("rejected"),
                                0,
                                -pay.amount,
                              )
                            }
                          >
                            {t("reject")}
                          </Button>
                        </>
                      )}
                      {(trusted ||
                        (pay.status === "pending" &&
                          pay.memberId === myMemberId)) && (
                        <HoldButton
                          label={t("remove")}
                          disabled={pending}
                          onHeld={() =>
                            start(async () => {
                              const result = await attempt(() =>
                                deleteBillPayment(pay.id),
                              );
                              if (result.ok)
                                undoToast(t("removed"), () =>
                                  undoDelete("bill_payments", pay.id),
                                );
                              else toast.error(te(result.error));
                            })
                          }
                        />
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {owed > 0 && trusted && (
              <Button
                disabled={pending}
                onClick={() =>
                  run(
                    () =>
                      recordBillPayment(
                        selected.bill.id,
                        selected.memberId,
                        owed,
                      ),
                    t("markedPaid"),
                    owed,
                    0,
                  )
                }
              >
                {t("markPaid", { amount: money(owed) })}
              </Button>
            )}
            {owed > 0 &&
              !trusted &&
              selected.memberId === myMemberId &&
              selected.cell.pending === 0 && (
                <Button
                  disabled={pending}
                  onClick={() =>
                    run(
                      () =>
                        recordBillPayment(
                          selected.bill.id,
                          selected.memberId,
                          owed,
                        ),
                      t("claimed"),
                      0,
                      owed,
                    )
                  }
                >
                  {t("iPaid", { amount: money(owed) })}
                </Button>
              )}
            {owed > 0 && !trusted && selected.memberId !== myMemberId && (
              <p className="text-[15px] text-ink-muted">{t("onlyCollector")}</p>
            )}
          </div>
        )}
      </ResponsiveSheet>
    </section>
  );
}
