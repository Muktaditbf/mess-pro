// Database rules raise stable keys (see the core migration); the UI shows errors.<key>.
const KNOWN = new Set([
  "not_signed_in",
  "not_member",
  "not_manager",
  "already_in_mess",
  "invalid_code",
  "already_decided",
  "last_manager",
  "meal_locked",
  "month_closed",
  "month_not_open",
  "month_not_ended",
  "month_not_closed",
  "later_month_closed",
  "pending_entries",
  "no_meals",
  "balance_mismatch",
  "reason_required",
  "not_allowed",
  "too_many_attempts",
  "bills_owed",
  "needs_approval",
  "future_date",
  "linked_to_bazar",
  "undo_expired",
]);

/** Sent to the window after every action. */
export const SAVED = "mess:saved";

/** `pending`: a member's change was sent for approval instead of being applied. */
export type ActionResult =
  | { ok: true; pending?: boolean; review?: string }
  | { ok: false; error: string };

export const ok = (): ActionResult => ({ ok: true });
export const sent = (): ActionResult => ({ ok: true, pending: true });
export const fail = (error: string): ActionResult => ({ ok: false, error });

/** Turns a Supabase/Postgres error into a translatable key. Unknown errors are logged, never shown raw. */
export function errorKey(
  error: { message?: string; code?: string } | null | undefined,
): string {
  if (error?.message && KNOWN.has(error.message)) return error.message;
  if (error?.code === "23505") return "duplicate";
  console.error("Unexpected database error", error);
  return "unexpected";
}

/**
 * Runs a server action from the browser. A dropped connection or server crash makes the call throw;
 * this turns it into a normal failed result, so the page shows a message instead of breaking.
 */
export async function attempt(
  call: () => Promise<ActionResult>,
): Promise<ActionResult> {
  try {
    return await call();
  } catch (error) {
    console.error(error);
    const offline = typeof navigator !== "undefined" && !navigator.onLine;
    return fail(offline ? "network" : "unexpected");
  } finally {
    // The bell counts again: this may have answered something it was waiting for.
    if (typeof window !== "undefined") window.dispatchEvent(new Event(SAVED));
  }
}

/** The same for actions used with useActionState. Wrap once at module level so the function stays stable. */
export function safe<A extends unknown[]>(
  action: (...args: A) => Promise<ActionResult>,
) {
  return (...args: A) => attempt(() => action(...args));
}
