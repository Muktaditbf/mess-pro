import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

const plainError = console.error;

/** Error text without personal details: no emails, ids, phone numbers or amounts. */
export function cleanMessage(parts: unknown[]): string {
  return parts
    .map((p) => {
      if (typeof p === "string") return p;
      if (!p || typeof p !== "object") return String(p);
      const { message, code, status } = p as Record<string, unknown>;
      return [message, code, status].filter(Boolean).join(" ") || "error";
    })
    .join(": ")
    .replace(/\S+@\S+/g, "[email]")
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "[id]")
    .replace(/\d{4,}/g, "[number]")
    .slice(0, 400);
}

/** Saves an error for the owner (/admin, /api/health). Never throws and never makes the visitor wait. */
export function logError(place: string, ...parts: unknown[]) {
  const write = async () => {
    try {
      const { error } = await createAdminClient().rpc("log_app_error", {
        p_place: place,
        p_message: cleanMessage(parts),
      });
      if (error) plainError("could not save an error", error);
    } catch (error) {
      plainError("could not save an error", error);
    }
  };
  try {
    after(write); // keeps the server alive until it's written
  } catch {
    void write(); // outside a request
  }
}

/** The code already reports what goes wrong with console.error("what failed", error): save those too. */
export function watchConsole() {
  console.error = (...args: unknown[]) => {
    plainError(...args);
    // Next.js prints crashes itself ("⨯ ..."); those come through onRequestError.
    if (typeof args[0] === "string" && /^[\p{L}]/u.test(args[0]))
      logError("server", ...args);
  };
}
