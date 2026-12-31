"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { changed } from "@/lib/changed";
import { closeMonthNow } from "@/lib/close-month";
import { monthKey } from "@/lib/data";
import { errorKey, fail, ok, type ActionResult } from "@/lib/errors";
import { dhakaToday } from "@/lib/format";
import { asciiDigits, parseTaka } from "@/lib/money";
import { createAdminClient } from "@/lib/supabase/admin";

// Every action re-checks the session. The database enforces the same rules again (RLS + triggers):
// members can only add their own pending entries; managers can do anything in an open month.

const id = z.uuid();
const isoDate = z.iso.date();
const note = z.string().trim().max(300).optional();
const paidBy = z.union([z.literal("cash"), id]);
const MAX_RECEIPT = 2 * 1024 * 1024;

async function memberSession() {
  const session = await getSession();
  return session?.member ? { ...session, member: session.member } : null;
}

function amountFrom(form: FormData) {
  return parseTaka(String(form.get("amount") ?? ""));
}

async function uploadReceipt(
  session: NonNullable<Awaited<ReturnType<typeof memberSession>>>,
  file: FormDataEntryValue | null,
): Promise<string | null | "invalid"> {
  if (!(file instanceof File) || file.size === 0) return null;
  if (
    file.size > MAX_RECEIPT ||
    !["image/jpeg", "image/webp", "image/png"].includes(file.type)
  ) {
    return "invalid";
  }
  const path = `${session.member.messId}/${randomUUID()}.${file.type.split("/")[1]}`;
  const { error } = await session.supabase.storage
    .from("receipts")
    .upload(path, file, {
      contentType: file.type,
    });
  if (error) {
    console.error("Receipt upload failed", error);
    return "invalid";
  }
  return path;
}

/**
 * Deletes a receipt photo once the database has allowed the change to its entry. Uses the service role
 * because members may not delete files themselves; the path must be inside this mess's folder.
 */
async function removeReceipt(messId: string, path: string | null) {
  if (!path || !path.startsWith(`${messId}/`)) return;
  const { error } = await createAdminClient()
    .storage.from("receipts")
    .remove([path]);
  if (error) console.error("Could not remove receipt", error);
}

// ---------------------------------------------------------------- bazar
const bazarSchema = z.object({
  id: id.optional(),
  date: isoDate,
  note,
  paidBy,
});

export async function saveBazar(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session) return fail("not_signed_in");
  const input = bazarSchema.safeParse({
    id: form.get("id") || undefined,
    date: form.get("date"),
    note: form.get("note") ?? undefined,
    paidBy: form.get("paidBy"),
  });
  const amount = amountFrom(form);
  if (!input.success || amount === null) return fail("invalid");

  const shopperIds = form.getAll("shopperIds").map(String);
  if (!shopperIds.every((s) => id.safeParse(s).success)) return fail("invalid");
  if (
    !input.data.id &&
    form.get("allowDuplicate") !== "1" &&
    (await looksDuplicate(session, "bazar_entries", input.data.date, amount))
  )
    return fail("possible_duplicate");

  const receipt = await uploadReceipt(session, form.get("receipt"));
  if (receipt === "invalid") return fail("bad_receipt");

  const row = {
    date: input.data.date,
    amount_poisha: amount,
    note: input.data.note || null,
    paid_by_member_id: input.data.paidBy === "cash" ? null : input.data.paidBy,
    shopper_ids: shopperIds,
    ...(receipt ? { receipt_path: receipt } : {}),
  };
  // A new photo replaces the old one once the change is saved.
  const previous =
    input.data.id && receipt
      ? (
          await session.supabase
            .from("bazar_entries")
            .select("receipt_path")
            .eq("id", input.data.id)
            .maybeSingle()
        ).data?.receipt_path
      : null;
  const { data: saved, error } = input.data.id
    ? await session.supabase
        .from("bazar_entries")
        .update(row)
        .eq("id", input.data.id)
        .select("id")
    : await session.supabase
        .from("bazar_entries")
        .insert({ ...row, mess_id: session.member.messId })
        .select("id");
  if (error || !saved?.length) {
    await removeReceipt(session.member.messId, receipt); // don't leave the unused upload behind
    return fail(error ? errorKey(error) : "not_allowed");
  }
  await removeReceipt(session.member.messId, previous ?? null);
  await changed();
  return ok();
}

export async function deleteBazar(entryId: string): Promise<ActionResult> {
  const session = await memberSession();
  if (!session) return fail("not_signed_in");
  if (!id.safeParse(entryId).success) return fail("invalid");
  const { data, error } = await session.supabase
    .from("bazar_entries")
    .delete()
    .eq("id", entryId)
    .select("id");
  if (error) return fail(errorKey(error));
  if (!data?.length) return fail("not_allowed");
  // The photo stays for "Undo"; the nightly job removes it (lib/deleted-receipts.ts).
  await changed();
  return ok();
}

/** Puts back something you deleted in the last 10 minutes (the database checks who and when). */
export async function undoDelete(
  table: "bazar_entries" | "deposits" | "bills" | "bill_payments",
  entryId: string,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session) return fail("not_signed_in");
  if (!id.safeParse(entryId).success) return fail("invalid");
  const { error } = await session.supabase.rpc("undo_delete", {
    p_table: table,
    p_id: entryId,
  });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

export async function receiptUrl(path: string): Promise<string | null> {
  const session = await memberSession();
  if (!session || !path.startsWith(`${session.member.messId}/`)) return null;
  const { data } = await session.supabase.storage
    .from("receipts")
    .createSignedUrl(path, 300);
  return data?.signedUrl ?? null;
}

// ---------------------------------------------------------------- approvals
type Decided = { kind: "bazar" | "deposit"; id: string };

/** Approves or rejects waiting entries; "pending" undoes that. */
export async function setEntryStatus(
  entries: Decided[],
  status: "approved" | "rejected" | "pending",
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session?.member.isManager) return fail("not_manager");
  if (
    entries.length === 0 ||
    !entries.every((e) => id.safeParse(e.id).success) ||
    !["approved", "rejected", "pending"].includes(status)
  )
    return fail("invalid");
  const monthIds = new Set<string>();
  for (const [table, kind] of [
    ["bazar_entries", "bazar"],
    ["deposits", "deposit"],
  ] as const) {
    const ids = entries.filter((e) => e.kind === kind).map((e) => e.id);
    if (ids.length === 0) continue;
    const update = session.supabase
      .from(table)
      .update({ status })
      .in("id", ids);
    const { data, error } = await (
      status === "pending"
        ? update.neq("status", "pending")
        : update.eq("status", "pending")
    ).select("month_id");
    if (error) return fail(errorKey(error));
    for (const row of data) monthIds.add(row.month_id);
  }
  if (monthIds.size === 0) return fail("already_decided"); // another manager got there first, or it was deleted
  if (status !== "pending")
    for (const monthId of monthIds)
      await closeIfFinished(session.member.messId, monthId);
  await changed();
  return ok();
}

/**
 * A finished month closes by itself (daily job), unless entries were still waiting. When the last waiting
 * entry of a finished month is decided, close it right away instead of waiting for the next run.
 */
async function closeIfFinished(messId: string, monthId: string) {
  const { data: month } = await createAdminClient()
    .from("months")
    .select("year, month, status")
    .eq("id", monthId)
    .single();
  if (!month || month.status !== "open") return;
  if (monthKey(month) >= dhakaToday().slice(0, 7)) return;
  const result = await closeMonthNow(messId, monthId, null);
  if (!result.ok && result.error !== "pending_entries")
    console.error("closing a finished month failed", result.error);
}

// ---------------------------------------------------------------- a balance from before
/** What someone owed (or had extra) before this month started: their balance starts from it. 0 removes it. */
export async function savePreviousBalance(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session) return fail("not_signed_in");
  const input = z
    .object({ monthId: id, memberId: id, side: z.enum(["due", "extra"]) })
    .safeParse(Object.fromEntries(form));
  const typed = asciiDigits(String(form.get("amount") ?? "").trim());
  const amount = typed === "0" ? 0 : parseTaka(typed);
  if (!input.success || amount === null) return fail("invalid");
  const { error } = await session.supabase.rpc("set_previous_balance", {
    p_month_id: input.data.monthId,
    p_member_id: input.data.memberId,
    p_amount: input.data.side === "due" ? -amount : amount,
  });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

// ---------------------------------------------------------------- deposits and refunds
const depositSchema = z.object({
  id: id.optional(),
  memberId: id,
  type: z.enum(["deposit", "refund"]),
  method: z.enum(["cash", "bkash", "nagad", "other"]),
  trxId: z.string().trim().max(40).optional(),
  date: isoDate,
  note,
});

export async function saveDeposit(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session) return fail("not_signed_in");
  const input = depositSchema.safeParse({
    id: form.get("id") || undefined,
    memberId: form.get("memberId"),
    type: form.get("type") ?? "deposit",
    method: form.get("method"),
    trxId: form.get("trxId") ?? undefined,
    date: form.get("date"),
    note: form.get("note") ?? undefined,
  });
  const amount = amountFrom(form);
  if (!input.success || amount === null) return fail("invalid");
  if (
    !session.member.isManager &&
    (input.data.memberId !== session.member.id || input.data.type !== "deposit")
  ) {
    return fail("not_manager");
  }
  if (
    !input.data.id &&
    form.get("allowDuplicate") !== "1" &&
    (await looksDuplicate(
      session,
      "deposits",
      input.data.date,
      amount,
      input.data.memberId,
    ))
  ) {
    return fail("possible_duplicate");
  }

  const row = {
    member_id: input.data.memberId,
    type: input.data.type,
    method: input.data.method,
    trx_id: input.data.trxId || null,
    date: input.data.date,
    note: input.data.note || null,
    amount_poisha: amount,
  };
  const { data: saved, error } = input.data.id
    ? await session.supabase
        .from("deposits")
        .update(row)
        .eq("id", input.data.id)
        .select("id")
    : await session.supabase
        .from("deposits")
        .insert({ ...row, mess_id: session.member.messId })
        .select("id");
  if (error) return fail(errorKey(error));
  if (!saved?.length) return fail("not_allowed");
  await changed();
  return ok();
}

export async function deleteDeposit(entryId: string): Promise<ActionResult> {
  const session = await memberSession();
  if (!session) return fail("not_signed_in");
  if (!id.safeParse(entryId).success) return fail("invalid");
  const { data, error } = await session.supabase
    .from("deposits")
    .delete()
    .eq("id", entryId)
    .select("id");
  if (error) return fail(errorKey(error));
  if (!data?.length) return fail("not_allowed");
  await changed();
  return ok();
}

// ---------------------------------------------------------------- bills (managers)
const billSchema = z.object({
  id: id.optional(),
  monthId: id,
  categoryId: id,
  note,
  paidBy,
  recurring: z.boolean(),
  split: z.enum(["days", "custom"]),
});

/** Bills go through the save_bill database function so custom shares always add up. */
export async function saveBill(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session?.member.isManager) return fail("not_manager");
  const input = billSchema.safeParse({
    id: form.get("id") || undefined,
    monthId: form.get("monthId"),
    categoryId: form.get("categoryId"),
    note: form.get("note") ?? undefined,
    paidBy: form.get("paidBy"),
    recurring: form.get("recurring") === "on",
    split: form.get("split") ?? "days",
  });
  const amount = amountFrom(form);
  if (!input.success || amount === null) return fail("invalid");

  let shares: Record<string, number> | null = null;
  if (input.data.split === "custom") {
    shares = {};
    for (const [key, raw] of form.entries()) {
      if (!key.startsWith("share:") || String(raw).trim() === "") continue;
      const memberId = key.slice("share:".length);
      const share = String(raw).trim() === "0" ? 0 : parseTaka(String(raw));
      if (!id.safeParse(memberId).success || share === null)
        return fail("invalid");
      if (share > 0) shares[memberId] = share;
    }
    if (Object.values(shares).reduce((a, b) => a + b, 0) !== amount)
      return fail("shares_mismatch");
  }
  if (!input.data.id && form.get("allowDuplicate") !== "1") {
    const { count } = await session.supabase
      .from("bills")
      .select("id", { count: "exact", head: true })
      .eq("month_id", input.data.monthId)
      .eq("category_id", input.data.categoryId)
      .eq("amount_poisha", amount);
    if (count) return fail("possible_duplicate_bill");
  }

  const { error } = await session.supabase.rpc("save_bill", {
    p_id: (input.data.id ?? null) as string,
    p_month_id: input.data.monthId,
    p_category_id: input.data.categoryId,
    p_amount: amount,
    p_note: input.data.note ?? "",
    p_paid_by: (input.data.paidBy === "cash"
      ? null
      : input.data.paidBy) as string,
    p_recurring: input.data.recurring,
    p_shares: shares as Record<string, number>,
  });
  if (error)
    return fail(
      error.message === "shares_mismatch" ? "shares_mismatch" : errorKey(error),
    );
  await changed();
  return ok();
}

export async function deleteBill(entryId: string): Promise<ActionResult> {
  const session = await memberSession();
  if (!session?.member.isManager) return fail("not_manager");
  if (!id.safeParse(entryId).success) return fail("invalid");
  const { data, error } = await session.supabase
    .from("bills")
    .delete()
    .eq("id", entryId)
    .select("id");
  if (error) return fail(errorKey(error));
  if (!data?.length) return fail("not_allowed"); // nothing matched: stale page or already changed
  await changed();
  return ok();
}

// ---------------------------------------------------------------- bazar duty and bill types (managers)
export async function setDuty(
  date: string,
  memberId: string | null,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session?.member.isManager) return fail("not_manager");
  if (
    !isoDate.safeParse(date).success ||
    (memberId !== null && !id.safeParse(memberId).success)
  ) {
    return fail("invalid");
  }
  const messId = session.member.messId;
  const { error } = memberId
    ? await session.supabase
        .from("bazar_duty")
        .upsert(
          { mess_id: messId, date, member_id: memberId },
          { onConflict: "mess_id,date" },
        )
    : await session.supabase
        .from("bazar_duty")
        .delete()
        .eq("mess_id", messId)
        .eq("date", date);
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

export async function addCategory(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session?.member.isManager) return fail("not_manager");
  const name = z.string().trim().min(1).max(40).safeParse(form.get("name"));
  if (!name.success) return fail("invalid");
  const { error } = await session.supabase
    .from("bill_categories")
    .insert({ mess_id: session.member.messId, name: name.data });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

export async function deleteCategory(
  categoryId: string,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session?.member.isManager) return fail("not_manager");
  if (!id.safeParse(categoryId).success) return fail("invalid");
  const { data, error } = await session.supabase
    .from("bill_categories")
    .delete()
    .eq("id", categoryId)
    .select("id");
  if (error)
    return fail(error.code === "23503" ? "category_in_use" : errorKey(error));
  if (!data?.length) return fail("not_allowed");
  await changed();
  return ok();
}

// ---------------------------------------------------------------- bill payments (bills collected separately)
/** A manager or the bill's collector records money received; a member says "I paid" for their own share. */
export async function recordBillPayment(
  billId: string,
  memberId: string,
  amount: number,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session) return fail("not_signed_in");
  if (
    !id.safeParse(billId).success ||
    !id.safeParse(memberId).success ||
    !Number.isSafeInteger(amount) ||
    amount <= 0
  )
    return fail("invalid");
  const { error } = await session.supabase.rpc("record_bill_payment", {
    p_bill_id: billId,
    p_member_id: memberId,
    p_amount: amount,
    p_paid_on: dhakaToday(),
  });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

export async function decideBillPayment(
  paymentId: string,
  approve: boolean,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session) return fail("not_signed_in");
  if (!id.safeParse(paymentId).success) return fail("invalid");
  const { error } = await session.supabase.rpc("decide_bill_payment", {
    p_id: paymentId,
    p_approve: approve,
  });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

export async function deleteBillPayment(
  paymentId: string,
): Promise<ActionResult> {
  const session = await memberSession();
  if (!session) return fail("not_signed_in");
  if (!id.safeParse(paymentId).success) return fail("invalid");
  const { error } = await session.supabase.rpc("delete_bill_payment", {
    p_id: paymentId,
  });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

/**
 * A new entry with the same date and amount as one already there is often typed twice by mistake (QA item 09).
 * The form asks once; saving again adds it anyway.
 */
async function looksDuplicate(
  session: NonNullable<Awaited<ReturnType<typeof memberSession>>>,
  table: "bazar_entries" | "deposits",
  date: string,
  amount: number,
  memberId?: string,
) {
  const { count } =
    table === "deposits"
      ? await session.supabase
          .from("deposits")
          .select("id", { count: "exact", head: true })
          .eq("mess_id", session.member.messId)
          .eq("member_id", memberId ?? "")
          .eq("date", date)
          .eq("amount_poisha", amount)
          .neq("status", "rejected")
      : await session.supabase
          .from("bazar_entries")
          .select("id", { count: "exact", head: true })
          .eq("mess_id", session.member.messId)
          .eq("date", date)
          .eq("amount_poisha", amount)
          .neq("status", "rejected");
  return (count ?? 0) > 0;
}
