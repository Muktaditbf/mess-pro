"use client";

import { RotateCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { reportClientError } from "@/actions/attention";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

/** What people see when a page fails (error.tsx) or doesn't exist (not-found.tsx), in their language. */
export function ErrorView({
  error,
  retry,
}: {
  error?: unknown;
  retry?: () => void;
}) {
  const t = useTranslations("failure");
  const digest =
    error instanceof Error && "digest" in error
      ? String((error as Error & { digest?: string }).digest ?? "")
      : "";

  useEffect(() => {
    if (!error) return;
    console.error(error);
    // A digest means the server had the error and saved it already.
    if (!digest) reportClientError(String(error)).catch(() => {});
  }, [error, digest]);

  return (
    <section
      role={retry ? "alert" : undefined}
      className="mx-auto flex max-w-md flex-col items-start gap-4 py-16"
    >
      <h1 className="font-heading text-[28px] leading-tight font-semibold">
        {retry ? t("title") : t("notFoundTitle")}
      </h1>
      <p className="text-[17px] text-ink-muted">
        {retry ? t("body") : t("notFoundBody")}
      </p>
      <div className="flex flex-wrap gap-3">
        {retry && (
          <Button onClick={() => retry()}>
            <RotateCw aria-hidden />
            {t("retry")}
          </Button>
        )}
        <Link
          href="/today"
          className={buttonVariants({
            variant: retry ? "outline" : "default",
          })}
        >
          {t("home")}
        </Link>
      </div>
      {digest && (
        <p className="text-[13px] text-ink-muted">
          {t("code")}: {digest}
        </p>
      )}
    </section>
  );
}
