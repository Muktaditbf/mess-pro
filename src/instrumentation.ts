import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs")
    (await import("@/lib/error-log")).watchConsole();
}

/** Every crash while making a page, running an action or answering a request. */
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  _request,
  context,
) => {
  if (process.env.NEXT_RUNTIME === "nodejs")
    (await import("@/lib/error-log")).logError(context.routePath, error);
};
