"use client";

import { Camera } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { toast } from "sonner";
import { setGuests } from "@/actions/meals";
import {
  deleteBazar,
  deleteBill,
  deleteDeposit,
  saveBazar,
  saveBill,
  saveDeposit,
  savePreviousBalance,
  undoDelete,
} from "@/actions/money";
import { FieldError } from "@/components/action-feedback";
import { HoldButton } from "@/components/hold-button";
import { useUndoToast } from "@/components/undo-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { attempt, safe, type ActionResult } from "@/lib/errors";
import { nextOpenDate, type Cutoffs } from "@/lib/meals/cutoff";
import { parseTaka, takaInputValue } from "@/lib/money";
import { formatTaka } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { RawBazar, RawBill, RawDeposit } from "@/lib/month-report";
import { resizeImage } from "@/lib/resize-image";

const safeSaveBazar = safe(saveBazar);
const safeSaveDeposit = safe(saveDeposit);
const safeSaveBill = safe(saveBill);
const safeSavePrevious = safe(savePreviousBalance);

export type Person = { id: string; name: string };

const selectClass =
  "mt-2 h-12 w-full rounded-2xl border border-line bg-surface px-3 text-[16px]";

/** Toast + close when an action succeeds; show the error otherwise. */
function useOutcome(
  state: ActionResult | null,
  success: string,
  onDone?: () => void,
) {
  const te = useTranslations("errors");
  const last = useRef(state);
  useEffect(() => {
    if (!state || state === last.current) return;
    last.current = state;
    if (state.ok) {
      toast.success(success);
      onDone?.();
    }
  }, [state, success, onDone]);
  return state && !state.ok ? te(state.error) : undefined;
}

/** Hold to delete, then "Deleted" with Undo. Sits apart from Save. */
function DeleteButton({
  table,
  id,
  action,
  onDone,
}: {
  table: Parameters<typeof undoDelete>[0];
  id: string;
  action: (id: string) => Promise<ActionResult>;
  onDone?: () => void;
}) {
  const t = useTranslations("forms");
  const te = useTranslations("errors");
  const undoToast = useUndoToast();
  const [pending, start] = useTransition();
  return (
    <HoldButton
      label={t("holdToDelete")}
      disabled={pending}
      className="ml-auto"
      onHeld={() =>
        start(async () => {
          const result = await attempt(() => action(id));
          if (result.ok) {
            undoToast(t("deleted"), () => undoDelete(table, id));
            onDone?.();
          } else toast.error(te(result.error));
        })
      }
    />
  );
}

function AmountField({ defaultValue }: { defaultValue?: number }) {
  const uid = useId();
  const t = useTranslations("forms");
  return (
    <div>
      <Label htmlFor={`${uid}-amount`}>{t("amount")}</Label>
      <Input
        id={`${uid}-amount`}
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        required
        defaultValue={defaultValue ? takaInputValue(defaultValue) : ""}
        placeholder={t("amountHint")}
        className="mt-2 font-heading text-[20px] tabular-nums"
      />
    </div>
  );
}

/** Who paid (bazar, pooled bills), or for bills collected separately: who collects everyone's share. */
function PaidFromField({
  people,
  defaultValue,
  collector = false,
  hint = false,
}: {
  people: Person[];
  defaultValue: string | null;
  collector?: boolean;
  /** Bazar: say that own money becomes a deposit for the shopper. */
  hint?: boolean;
}) {
  const uid = useId();
  const t = useTranslations("forms");
  return (
    <div>
      <Label htmlFor={`${uid}-paidBy`}>
        {t(collector ? "collectedBy" : "paidFrom")}
      </Label>
      <select
        id={`${uid}-paidBy`}
        name="paidBy"
        defaultValue={defaultValue ?? "cash"}
        className={selectClass}
      >
        <option value="cash">
          {t(collector ? "noCollector" : "messCash")}
        </option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {collector ? p.name : t("ownMoney", { name: p.name })}
          </option>
        ))}
      </select>
      {hint && (
        <p className="mt-1.5 text-[13px] text-ink-muted">{t("ownMoneyHint")}</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- bazar
export function BazarForm({
  people,
  myMemberId,
  isManager,
  today,
  entry,
  onDone,
}: {
  people: Person[];
  myMemberId: string;
  isManager: boolean;
  today: string;
  entry?: RawBazar;
  onDone?: () => void;
}) {
  const uid = useId();
  const t = useTranslations("forms");
  const [state, action, saving] = useActionState(safeSaveBazar, null);
  // "Save anyway" after the duplicate warning, unless the form was changed since (then check again).
  const [editedAfter, setEditedAfter] = useState<typeof state>(null);
  const [, start] = useTransition();
  const [photo, setPhoto] = useState<File | null>(null);
  const [preparing, setPreparing] = useState(false);
  const error = useOutcome(
    state,
    isManager || entry ? t("saved") : t("savedPending"),
    onDone,
  );

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    data.delete("receiptPicker");
    if (photo) data.set("receipt", photo);
    start(() => action(data));
  };

  return (
    <form
      onSubmit={submit}
      onChange={() => setEditedAfter(state)}
      className="flex flex-col gap-4"
    >
      {entry && <input type="hidden" name="id" value={entry.id} />}
      <AmountField defaultValue={entry?.amount} />
      <div>
        <Label htmlFor={`${uid}-date`}>{t("date")}</Label>
        <Input
          id={`${uid}-date`}
          name="date"
          type="date"
          required
          defaultValue={entry?.date ?? today}
          className="mt-2"
        />
      </div>
      <div>
        <Label htmlFor={`${uid}-note`}>{t("bazarNote")}</Label>
        <Input
          id={`${uid}-note`}
          name="note"
          maxLength={300}
          defaultValue={entry?.note ?? ""}
          className="mt-2"
        />
      </div>
      <fieldset>
        <legend className="text-sm font-medium">{t("shoppers")}</legend>
        <div className="mt-1 flex flex-wrap gap-x-5">
          {people.map((p) => (
            <label
              key={p.id}
              className="flex min-h-11 items-center gap-2 text-[16px]"
            >
              <input
                type="checkbox"
                name="shopperIds"
                value={p.id}
                defaultChecked={
                  entry ? entry.shopperIds.includes(p.id) : p.id === myMemberId
                }
                className="size-5 accent-[var(--night)]"
              />
              {p.name}
            </label>
          ))}
        </div>
      </fieldset>
      <PaidFromField
        people={isManager ? people : people.filter((p) => p.id === myMemberId)}
        defaultValue={entry?.paidBy ?? null}
        hint
      />
      <div>
        <Label htmlFor={`${uid}-receiptPicker`}>{t("receipt")}</Label>
        <label className="mt-2 flex min-h-12 cursor-pointer items-center gap-3 rounded-[14px] border border-dashed border-line bg-surface px-4 text-[15px] text-ink-muted">
          <Camera className="size-5" aria-hidden />
          <span className="truncate" aria-live="polite">
            {preparing
              ? t("photoPreparing")
              : photo
                ? photo.name
                : t("receipt")}
          </span>
          <input
            id={`${uid}-receiptPicker`}
            name="receiptPicker"
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={async (e) => {
              const input = e.currentTarget;
              const file = input.files?.[0];
              setPhoto(null);
              if (!file) return;
              setPreparing(true);
              try {
                setPhoto(await resizeImage(file));
              } catch {
                input.value = "";
                toast.error(t("photoUnreadable"));
              } finally {
                setPreparing(false);
              }
            }}
          />
        </label>
      </div>
      {state &&
        !state.ok &&
        state.error === "possible_duplicate" &&
        editedAfter !== state && (
          <input type="hidden" name="allowDuplicate" value="1" />
        )}
      <FieldError id="bazar-error" message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving || preparing}>
          {isManager || entry ? t("save") : t("sendForApproval")}
        </Button>
        {entry && (
          <DeleteButton
            table="bazar_entries"
            id={entry.id}
            action={deleteBazar}
            onDone={onDone}
          />
        )}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- deposits
export function DepositForm({
  people,
  myMemberId,
  isManager,
  today,
  entry,
  onDone,
}: {
  people: Person[];
  myMemberId: string;
  isManager: boolean;
  today: string;
  entry?: RawDeposit;
  onDone?: () => void;
}) {
  const uid = useId();
  const t = useTranslations("forms");
  const [state, action, saving] = useActionState(safeSaveDeposit, null);
  const [editedAfter, setEditedAfter] = useState<typeof state>(null);
  const error = useOutcome(
    state,
    isManager || entry ? t("saved") : t("savedPending"),
    onDone,
  );

  return (
    <form
      action={action}
      onChange={() => setEditedAfter(state)}
      className="flex flex-col gap-4"
    >
      {entry && <input type="hidden" name="id" value={entry.id} />}
      {isManager ? (
        <>
          <div>
            <Label htmlFor={`${uid}-memberId`}>{t("member")}</Label>
            <select
              id={`${uid}-memberId`}
              name="memberId"
              defaultValue={entry?.memberId ?? myMemberId}
              className={selectClass}
            >
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <fieldset>
            <legend className="text-sm font-medium">{t("type")}</legend>
            <div className="mt-1 flex flex-wrap gap-x-5">
              {(["deposit", "refund"] as const).map((type) => (
                <label
                  key={type}
                  className="flex min-h-11 items-center gap-2 text-[16px]"
                >
                  <input
                    type="radio"
                    name="type"
                    value={type}
                    defaultChecked={(entry?.type ?? "deposit") === type}
                    className="size-5 accent-[var(--night)]"
                  />
                  {t(type)}
                </label>
              ))}
            </div>
          </fieldset>
        </>
      ) : (
        <>
          <input type="hidden" name="memberId" value={myMemberId} />
          <input type="hidden" name="type" value="deposit" />
        </>
      )}
      <AmountField defaultValue={entry?.amount} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${uid}-method`}>{t("method")}</Label>
          <select
            id={`${uid}-method`}
            name="method"
            defaultValue={entry?.method ?? "cash"}
            className={selectClass}
          >
            {(["cash", "bkash", "nagad", "other"] as const).map((m) => (
              <option key={m} value={m}>
                {t(m)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor={`${uid}-trxId`}>{t("trxId")}</Label>
          <Input
            id={`${uid}-trxId`}
            name="trxId"
            maxLength={40}
            defaultValue={entry?.trxId ?? ""}
            autoComplete="off"
            className="mt-2"
          />
        </div>
      </div>
      <div>
        <Label htmlFor={`${uid}-date`}>{t("date")}</Label>
        <Input
          id={`${uid}-date`}
          name="date"
          type="date"
          required
          defaultValue={entry?.date ?? today}
          className="mt-2"
        />
      </div>
      <div>
        <Label htmlFor={`${uid}-note`}>{t("note")}</Label>
        <Input
          id={`${uid}-note`}
          name="note"
          maxLength={300}
          defaultValue={entry?.note ?? ""}
          className="mt-2"
        />
      </div>
      {state &&
        !state.ok &&
        state.error === "possible_duplicate" &&
        editedAfter !== state && (
          <input type="hidden" name="allowDuplicate" value="1" />
        )}
      <FieldError id="deposit-error" message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving}>
          {isManager || entry ? t("save") : t("sendForApproval")}
        </Button>
        {entry && (
          <DeleteButton
            table="deposits"
            id={entry.id}
            action={deleteDeposit}
            onDone={onDone}
          />
        )}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- a balance from before
export type Previous = Record<string, { byHand: number; carried: number }>;

/** An old due or extra money from before the month: the person's balance starts from it. Managers only. */
export function PreviousDueForm({
  people,
  monthId,
  monthName,
  previous,
  onDone,
}: {
  people: Person[];
  monthId: string;
  monthName: string;
  previous: Previous;
  onDone?: () => void;
}) {
  const uid = useId();
  const locale = useLocale();
  const t = useTranslations("forms");
  const [memberId, setMemberId] = useState(people[0]?.id ?? "");
  const [state, action, saving] = useActionState(safeSavePrevious, null);
  const error = useOutcome(state, t("saved"), onDone);
  const { byHand, carried } = previous[memberId] ?? { byHand: 0, carried: 0 };

  return (
    <form action={action} className="flex flex-col gap-4">
      <p className="text-[15px] text-ink-muted">
        {t("dueIntro", { month: monthName })}
      </p>
      <input type="hidden" name="monthId" value={monthId} />
      <div>
        <Label htmlFor={`${uid}-memberId`}>{t("member")}</Label>
        <select
          id={`${uid}-memberId`}
          name="memberId"
          value={memberId}
          onChange={(e) => setMemberId(e.target.value)}
          className={selectClass}
        >
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      {/* Choosing another person shows what is saved for them. */}
      <div key={memberId} className="flex flex-col gap-4">
        <fieldset>
          <legend className="text-sm font-medium">{t("dueLegend")}</legend>
          <div className="mt-1 flex flex-wrap gap-x-5">
            {(["due", "extra"] as const).map((side) => (
              <label
                key={side}
                className="flex min-h-11 items-center gap-2 text-[16px]"
              >
                <input
                  type="radio"
                  name="side"
                  value={side}
                  defaultChecked={byHand > 0 === (side === "extra")}
                  className="size-5 accent-[var(--night)]"
                />
                {t(`${side}Side`)}
              </label>
            ))}
          </div>
        </fieldset>
        <AmountField defaultValue={Math.abs(byHand)} />
      </div>
      <p className="text-[14px] text-ink-muted">
        {carried !== 0 && (
          <>{t("dueCarried", { amount: formatTaka(carried, locale) })} </>
        )}
        {byHand !== 0 && <>{t("dueRemove")} </>}
        {t("dueCash")}
      </p>
      <FieldError id="previous-error" message={error} />
      <Button type="submit" disabled={saving} className="self-start">
        {t("save")}
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------- bills
export function BillForm({
  people,
  categories,
  monthId,
  billsMode,
  entry,
  onDone,
}: {
  people: Person[];
  categories: { id: string; label: string }[];
  monthId: string;
  billsMode: "pool" | "separate";
  entry?: RawBill;
  onDone?: () => void;
}) {
  const uid = useId();
  const t = useTranslations("forms");
  const locale = useLocale();
  const [state, action, saving] = useActionState(safeSaveBill, null);
  const [editedAfter, setEditedAfter] = useState<typeof state>(null);
  const error = useOutcome(state, t("saved"), onDone);
  const [amount, setAmount] = useState(
    entry ? takaInputValue(entry.amount) : "",
  );
  const [split, setSplit] = useState<"days" | "custom">(
    entry?.shares ? "custom" : "days",
  );
  const [shares, setShares] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      people.map((p) => [
        p.id,
        entry?.shares?.[p.id] ? takaInputValue(entry.shares[p.id]) : "",
      ]),
    ),
  );

  // Live check that the per-person amounts add up to the bill.
  const total = parseTaka(amount) ?? 0;
  const shared = Object.values(shares).reduce(
    (a, v) => a + (v.trim() ? (parseTaka(v) ?? 0) : 0),
    0,
  );
  const gap = total - shared;

  return (
    <form
      action={action}
      onChange={() => setEditedAfter(state)}
      className="flex flex-col gap-4"
    >
      {entry && <input type="hidden" name="id" value={entry.id} />}
      <input type="hidden" name="monthId" value={monthId} />
      <div>
        <Label htmlFor={`${uid}-categoryId`}>{t("category")}</Label>
        <select
          id={`${uid}-categoryId`}
          name="categoryId"
          defaultValue={entry?.categoryId}
          className={selectClass}
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor={`${uid}-amount`}>{t("amount")}</Label>
        <Input
          id={`${uid}-amount`}
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={t("amountHint")}
          className="mt-2 font-heading text-[20px] tabular-nums"
        />
      </div>
      <fieldset>
        <legend className="text-sm font-medium">{t("split")}</legend>
        <div className="mt-1 flex flex-col">
          {(["days", "custom"] as const).map((value) => (
            <label
              key={value}
              className="flex min-h-11 items-center gap-2 text-[16px]"
            >
              <input
                type="radio"
                name="split"
                value={value}
                checked={split === value}
                onChange={() => setSplit(value)}
                className="size-5 accent-[var(--night)]"
              />
              {t(value === "days" ? "splitDays" : "splitCustom")}
            </label>
          ))}
        </div>
      </fieldset>
      {split === "custom" && (
        <div className="flex flex-col gap-3 rounded-block border border-line p-3">
          {people.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3">
              <Label htmlFor={`${uid}-share-${p.id}`} className="flex-1">
                {t("shareFor", { name: p.name })}
              </Label>
              <Input
                id={`${uid}-share-${p.id}`}
                name={`share:${p.id}`}
                inputMode="decimal"
                autoComplete="off"
                value={shares[p.id] ?? ""}
                onChange={(e) =>
                  setShares((s) => ({ ...s, [p.id]: e.target.value }))
                }
                className="w-32 text-right tabular-nums"
              />
            </div>
          ))}
          <p
            role="status"
            className={cn(
              "text-[14px] font-medium",
              gap === 0 ? "text-leaf" : "text-chili",
            )}
          >
            {gap === 0
              ? t("sharesMatch")
              : gap > 0
                ? t("leftToShare", { amount: formatTaka(gap, locale) })
                : t("overShared", { amount: formatTaka(-gap, locale) })}
          </p>
        </div>
      )}
      <PaidFromField
        people={people}
        defaultValue={entry?.paidBy ?? null}
        collector={billsMode === "separate"}
      />
      <div>
        <Label htmlFor={`${uid}-note`}>{t("note")}</Label>
        <Input
          id={`${uid}-note`}
          name="note"
          maxLength={300}
          defaultValue={entry?.note ?? ""}
          className="mt-2"
        />
      </div>
      <label className="flex min-h-11 items-center gap-3 text-[16px]">
        <input
          type="checkbox"
          name="recurring"
          defaultChecked={entry?.recurring}
          className="size-5 accent-[var(--night)]"
        />
        {t("recurring")}
      </label>
      {state &&
        !state.ok &&
        state.error === "possible_duplicate_bill" &&
        editedAfter !== state && (
          <input type="hidden" name="allowDuplicate" value="1" />
        )}
      <FieldError id="bill-error" message={error} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          disabled={saving || (split === "custom" && gap !== 0)}
        >
          {t("save")}
        </Button>
        {entry && (
          <DeleteButton
            table="bills"
            id={entry.id}
            action={deleteBill}
            onDone={onDone}
          />
        )}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- guest meals
export function GuestForm({
  people,
  myMemberId,
  isManager,
  cutoffs,
  onDone,
}: {
  people: Person[];
  myMemberId: string;
  isManager: boolean;
  cutoffs: Cutoffs;
  onDone?: () => void;
}) {
  const uid = useId();
  const t = useTranslations("forms");
  const tm = useTranslations("today.meals");
  const te = useTranslations("errors");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const count = Number(data.get("count"));
    start(async () => {
      const result = await attempt(() =>
        setGuests(
          String(data.get("memberId")),
          String(data.get("date")),
          String(data.get("meal")),
          count,
        ),
      );
      if (result.ok) {
        toast.success(t("guestSaved"));
        onDone?.();
      } else setError(te(result.error));
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {isManager ? (
        <div>
          <Label htmlFor={`${uid}-memberId`}>{t("guestFor")}</Label>
          <select
            id={`${uid}-memberId`}
            name="memberId"
            defaultValue={myMemberId}
            className={selectClass}
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <input type="hidden" name="memberId" value={myMemberId} />
      )}
      <fieldset>
        <legend className="text-sm font-medium">{t("meal")}</legend>
        <div className="mt-1 flex flex-wrap gap-x-5">
          {(["breakfast", "dinner"] as const).map((meal) => (
            <label
              key={meal}
              className="flex min-h-11 items-center gap-2 text-[16px]"
            >
              <input
                type="radio"
                name="meal"
                value={meal}
                defaultChecked={meal === "dinner"}
                className="size-5 accent-[var(--night)]"
              />
              {tm(meal)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor={`${uid}-date`}>{t("date")}</Label>
          <Input
            id={`${uid}-date`}
            name="date"
            type="date"
            required
            defaultValue={nextOpenDate("dinner", cutoffs, new Date())}
            className="mt-2"
          />
        </div>
        <div>
          <Label htmlFor={`${uid}-count`}>{t("guestCount")}</Label>
          <Input
            id={`${uid}-count`}
            name="count"
            type="number"
            min={0}
            max={20}
            required
            defaultValue={1}
            className="mt-2"
          />
        </div>
      </div>
      <FieldError id="guest-error" message={error} />
      <Button type="submit" disabled={pending}>
        {isManager ? t("save") : t("sendForApproval")}
      </Button>
    </form>
  );
}
