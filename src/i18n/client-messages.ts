// Only the text the browser needs: the namespaces client components read with useTranslations(). Server components
// keep everything. tests/unit/client-messages.test.ts fails if a client component uses a namespace missing here.
export const CLIENT_NAMESPACES = [
  "add",
  "admin",
  "billBoard",
  "chrome",
  "common",
  "createMess",
  "dock",
  "errors",
  "failure",
  "forms",
  "importPage",
  "join",
  "login",
  "mealRequests",
  "mealsPage",
  "messPage",
  "moneyPage",
  "monthActions",
  "palette",
  "settings",
  "statement",
  "tabs",
  "today.meals",
  "whatsapp",
] as const;

type Messages = Record<string, unknown>;

/** The messages for <NextIntlClientProvider>: just CLIENT_NAMESPACES ("today.meals" keeps only that part). */
export function clientMessages(all: Messages): Messages {
  const out: Messages = {};
  for (const path of CLIENT_NAMESPACES) {
    const [top, sub] = path.split(".");
    const value = all[top];
    if (sub) {
      const parent = (out[top] ?? {}) as Messages;
      parent[sub] = (value as Messages | undefined)?.[sub];
      out[top] = parent;
    } else out[top] = value;
  }
  return out;
}
