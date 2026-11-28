"use server";

import { z } from "zod";
import { getSession } from "@/lib/auth";
import { changed } from "@/lib/changed";
import { errorKey, fail, ok, type ActionResult } from "@/lib/errors";
import { asciiDigits } from "@/lib/money";
import { createAdminClient } from "@/lib/supabase/admin";

// Every action re-checks the session; the database enforces the same rules again (RLS + triggers).
async function managerSession() {
  const session = await getSession();
  return session?.member?.isManager
    ? { ...session, member: session.member }
    : null;
}

const id = z.uuid();
const isoDate = z.iso.date();

/** `asMemberId`: approve as an existing member without an account, so their history stays with them. */
export async function decideJoin(
  requestId: string,
  approve: boolean,
  asMemberId?: string,
): Promise<ActionResult> {
  const session = await managerSession();
  if (!session) return fail("not_manager");
  if (
    !id.safeParse(requestId).success ||
    (asMemberId !== undefined && !id.safeParse(asMemberId).success)
  )
    return fail("invalid");
  const { error } = await session.supabase.rpc("decide_join", {
    p_request_id: requestId,
    p_approve: approve,
    ...(asMemberId ? { p_member_id: asMemberId } : {}),
  });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

const offlineSchema = z.object({
  displayName: z.string().trim().min(1).max(60),
  joinedOn: isoDate,
});

export async function addOfflineMember(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  const session = await managerSession();
  if (!session) return fail("not_manager");
  const input = offlineSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return fail("invalid");
  const { error } = await session.supabase.from("mess_members").insert({
    mess_id: session.member.messId,
    display_name: input.data.displayName,
    joined_on: input.data.joinedOn,
  });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

export async function setMemberRole(
  memberId: string,
  role: "manager" | "member",
): Promise<ActionResult> {
  const session = await managerSession();
  if (!session) return fail("not_manager");
  if (!id.safeParse(memberId).success || !["manager", "member"].includes(role))
    return fail("invalid");
  const { data, error } = await session.supabase
    .from("mess_members")
    .update({ role })
    .eq("id", memberId)
    .eq("mess_id", session.member.messId)
    .select("id");
  if (error) return fail(errorKey(error));
  if (!data?.length) return fail("not_allowed"); // nothing matched: stale page or already changed
  await changed();
  return ok();
}

export async function setMemberLastDay(
  memberId: string,
  lastDay: string | null,
): Promise<ActionResult> {
  const session = await managerSession();
  if (!session) return fail("not_manager");
  if (
    !id.safeParse(memberId).success ||
    (lastDay !== null && !isoDate.safeParse(lastDay).success)
  ) {
    return fail("invalid");
  }
  const { data, error } = await session.supabase
    .from("mess_members")
    .update({ left_on: lastDay })
    .eq("id", memberId)
    .eq("mess_id", session.member.messId)
    .select("id");
  if (error) return fail(errorKey(error));
  if (!data?.length) return fail("not_allowed"); // nothing matched: stale page or already changed
  await changed();
  return ok();
}

export async function makeNewInviteCode(): Promise<ActionResult> {
  const session = await managerSession();
  if (!session) return fail("not_manager");
  const { error } = await session.supabase.rpc("regenerate_invite_code", {
    p_mess_id: session.member.messId,
  });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const settingsSchema = z.object({
  name: z.string().trim().min(1).max(80),
  address: z.string().trim().max(200),
  breakfastCutoff: time,
  dinnerCutoff: time,
  billsMode: z.enum(["pool", "separate"]),
  whatsappLink: z
    .string()
    .trim()
    .max(220)
    .regex(
      /^(|https:\/\/(chat\.whatsapp\.com|wa\.me)\/[A-Za-z0-9/?=&_-]{4,200})$/,
    ),
});

export async function updateSettings(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  const session = await managerSession();
  if (!session) return fail("not_manager");
  const input = settingsSchema.safeParse(Object.fromEntries(form));
  if (!input.success) return fail("invalid");
  const { data, error } = await session.supabase
    .from("messes")
    .update({
      name: input.data.name,
      address: input.data.address || null,
      breakfast_cutoff: input.data.breakfastCutoff,
      dinner_cutoff: input.data.dinnerCutoff,
      bills_mode: input.data.billsMode,
      whatsapp_link: input.data.whatsappLink || null,
    })
    .eq("id", session.member.messId)
    .select("id");
  if (error) return fail(errorKey(error));
  if (!data?.length) return fail("not_allowed"); // nothing matched: stale page or already changed
  await changed();
  return ok();
}

const inviteSchema = z.object({
  email: z
    .email()
    .max(254)
    .transform((e) => e.trim().toLowerCase()),
  displayName: z.string().trim().min(1).max(60),
  role: z.enum(["member", "manager"]),
  /** Invite for an existing member without an account: signing in links the account to them. */
  memberId: id.optional(),
});

export async function inviteByEmail(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  const session = await managerSession();
  if (!session) return fail("not_manager");
  const input = inviteSchema.safeParse({
    ...Object.fromEntries(form),
    memberId: form.get("memberId") || undefined,
  });
  if (!input.success) return fail("invalid");
  const { error } = await session.supabase.from("mess_invites").insert({
    mess_id: session.member.messId,
    email: input.data.email,
    display_name: input.data.displayName,
    role: input.data.role,
    member_id: input.data.memberId ?? null,
  });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

export async function cancelInvite(inviteId: string): Promise<ActionResult> {
  const session = await managerSession();
  if (!session) return fail("not_manager");
  if (!id.safeParse(inviteId).success) return fail("invalid");
  const { data, error } = await session.supabase
    .from("mess_invites")
    .delete()
    .eq("id", inviteId)
    .select("id");
  if (error) return fail(errorKey(error));
  if (!data?.length) return fail("not_allowed"); // nothing matched: stale page or already changed
  await changed();
  return ok();
}

const contactSchema = z.object({
  name: z.string().trim().min(1).max(60),
  phone: z
    .string()
    .trim()
    .transform(asciiDigits) // people type Bangla digits too
    .pipe(z.string().regex(/^\+?[0-9][0-9 -]{4,19}$/)),
  isCook: z.boolean(),
});

export async function addContact(
  _prev: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  const session = await managerSession();
  if (!session) return fail("not_manager");
  const input = contactSchema.safeParse({
    name: form.get("name"),
    phone: form.get("phone"),
    isCook: form.get("isCook") === "on",
  });
  if (!input.success) return fail("invalid");
  const messId = session.member.messId;
  if (input.data.isCook) {
    // Only one cook: the new one replaces the old flag.
    await session.supabase
      .from("mess_contacts")
      .update({ is_cook: false })
      .eq("mess_id", messId)
      .eq("is_cook", true);
  }
  const { error } = await session.supabase.from("mess_contacts").insert({
    mess_id: messId,
    name: input.data.name,
    phone: input.data.phone,
    is_cook: input.data.isCook,
  });
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}

export async function deleteContact(contactId: string): Promise<ActionResult> {
  const session = await managerSession();
  if (!session) return fail("not_manager");
  if (!id.safeParse(contactId).success) return fail("invalid");
  const { data, error } = await session.supabase
    .from("mess_contacts")
    .delete()
    .eq("id", contactId)
    .select("id");
  if (error) return fail(errorKey(error));
  if (!data?.length) return fail("not_allowed"); // nothing matched: stale page or already changed
  await changed();
  return ok();
}

/** Member order ("serial"): move someone one place up or down. */
export async function moveMember(
  memberId: string,
  direction: "up" | "down",
): Promise<ActionResult> {
  const session = await managerSession();
  if (!session) return fail("not_manager");
  if (!id.safeParse(memberId).success || !["up", "down"].includes(direction))
    return fail("invalid");
  const { data: members } = await session.supabase
    .from("mess_members")
    .select("id, sort_order")
    .eq("mess_id", session.member.messId)
    .order("sort_order")
    .order("joined_on")
    .order("id");
  const list = (members ?? []).map((m) => m.id);
  const from = list.indexOf(memberId);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= list.length) return ok();
  [list[from], list[to]] = [list[to], list[from]];
  // Renumber 1..n so the order is always clean, writing only rows that change.
  for (const [i, mid] of list.entries()) {
    if (members!.find((m) => m.id === mid)!.sort_order === i + 1) continue;
    const { error } = await session.supabase
      .from("mess_members")
      .update({ sort_order: i + 1 })
      .eq("id", mid);
    if (error) return fail(errorKey(error));
  }
  await changed();
  return ok();
}

/** Managers rename anyone; members rename themselves. */
export async function renameMember(
  memberId: string,
  name: string,
): Promise<ActionResult> {
  const session = await getSession();
  if (!session?.member) return fail("not_member");
  const input = z.string().trim().min(1).max(60).safeParse(name);
  if (!id.safeParse(memberId).success || !input.success) return fail("invalid");
  if (memberId !== session.member.id && !session.member.isManager)
    return fail("not_manager");
  const { data, error } = await session.supabase
    .from("mess_members")
    .update({ display_name: input.data })
    .eq("id", memberId)
    .eq("mess_id", session.member.messId)
    .select("id");
  if (error) return fail(errorKey(error));
  if (!data?.length) return fail("not_allowed");
  await changed();
  return ok();
}

/** Managers remove a member: gone completely if nothing was recorded for them, otherwise their last day is today. */
export async function removeMember(
  memberId: string,
): Promise<ActionResult & { removed?: "deleted" | "left" }> {
  const session = await managerSession();
  if (!session) return fail("not_manager");
  if (!id.safeParse(memberId).success) return fail("invalid");
  const { data, error } = await session.supabase.rpc("remove_member", {
    p_member_id: memberId,
  });
  if (error) return fail(errorKey(error));
  await changed();
  return { ok: true, removed: data === "deleted" ? "deleted" : "left" };
}

// No look-alikes (0/O, 1/I). 256 is a multiple of 32, so every letter is equally likely.
const VIEW_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Guest view: anyone with the code sees the mess read-only without an account. `on` makes a new code (the old
 * link stops working); off removes it. Only the server writes the code, so it's always random.
 */
export async function setGuestView(on: boolean): Promise<ActionResult> {
  const session = await managerSession();
  if (!session) return fail("not_manager");
  const code = on
    ? Array.from(
        crypto.getRandomValues(new Uint8Array(10)),
        (b) => VIEW_LETTERS[b % 32],
      ).join("")
    : null;
  const { error } = await createAdminClient()
    .from("messes")
    .update({ view_code: code })
    .eq("id", session.member.messId);
  if (error) return fail(errorKey(error));
  await changed();
  return ok();
}
