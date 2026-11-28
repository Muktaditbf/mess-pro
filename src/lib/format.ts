// Display formatting. Money is always integer poisha (1 taka = 100 poisha).

const TIME_ZONE = "Asia/Dhaka";

// en-IN gives Bangladesh-style lakh grouping (1,00,000); bn-BD adds Bangla digits.
function intlLocale(locale: string) {
  return locale === "bn" ? "bn-BD" : "en-IN";
}

export function formatTaka(
  poisha: number,
  locale: string,
  { sign = false }: { sign?: boolean } = {},
) {
  const taka = Math.abs(poisha) / 100;
  const decimals = Number.isInteger(taka) ? 0 : 2;
  const number = new Intl.NumberFormat(intlLocale(locale), {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(taka);
  const prefix = poisha < 0 ? "−" : sign && poisha > 0 ? "+" : "";
  return `${prefix}৳${number}`;
}

export function formatCount(n: number, locale: string) {
  return new Intl.NumberFormat(intlLocale(locale)).format(n);
}

// "22:00" → "10:00 pm" / "রাত্রি ১০:০০" (Bangla puts the time of day first, in words)
export function formatTime(hhmm: string, locale: string) {
  const date = new Date(`2026-01-01T${hhmm}:00+06:00`);
  if (locale !== "bn") {
    return new Intl.DateTimeFormat("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: TIME_ZONE,
    }).format(date);
  }
  const parts = new Intl.DateTimeFormat("bn-BD", {
    hour: "numeric",
    minute: "2-digit",
    dayPeriod: "short",
    timeZone: TIME_ZONE,
  }).formatToParts(date);
  const period = parts.find((p) => p.type === "dayPeriod")?.value ?? "";
  const clock = parts
    .filter(
      (p) => p.type === "hour" || p.type === "minute" || p.type === "literal",
    )
    .map((p) => p.value)
    .join("")
    .trim();
  return `${period} ${clock}`.trim();
}

// "2026-11-21" → "Saturday, 21 November"
export function formatLongDate(isoDate: string, locale: string) {
  return new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: TIME_ZONE,
  }).format(new Date(`${isoDate}T12:00:00+06:00`));
}

// "2026-11-23" → "Mon 23 Nov"
export function formatShortDate(isoDate: string, locale: string) {
  return new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: TIME_ZONE,
  }).format(new Date(`${isoDate}T12:00:00+06:00`));
}

// "2026-11-23" → "23 Nov 2026"
export function formatDate(isoDate: string, locale: string) {
  return new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).format(new Date(`${isoDate}T12:00:00+06:00`));
}

/** Today in Asia/Dhaka as "YYYY-MM-DD". */
export function dhakaToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(
    new Date(),
  );
}

/** Text color for a balance: green when the mess owes them, red when they owe. Always shown with a word too. */
export function balanceTone(poisha: number) {
  return poisha > 0
    ? "text-leaf"
    : poisha < 0
      ? "text-chili"
      : "text-ink-muted";
}

/** Message key for the word next to a balance. */
export function balanceWord(poisha: number) {
  return poisha > 0 ? "getsBack" : poisha < 0 ? "owes" : "settled";
}

// (2026, 11) → "November 2026" / "নভেম্বর ২০২৬"
export function formatMonth(year: number, month: number, locale: string) {
  return new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 15)));
}

/** "12 minutes ago" for the last day, then "21 Nov, 10:30 pm". */
export function formatWhen(iso: string, locale: string, now = new Date()) {
  const then = new Date(iso);
  const minutes = Math.round((now.getTime() - then.getTime()) / 60_000);
  const rtf = new Intl.RelativeTimeFormat(locale === "bn" ? "bn" : "en", {
    numeric: "auto",
  });
  if (minutes < 60) return rtf.format(-Math.max(0, minutes), "minute");
  if (minutes < 24 * 60) return rtf.format(-Math.round(minutes / 60), "hour");
  return new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  }).format(then);
}
