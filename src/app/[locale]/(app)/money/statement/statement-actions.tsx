"use client";

import { Download, Printer, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Print / PDF, WhatsApp share and Excel download. Hidden when printing. */
export function StatementActions({
  shareText,
  excelHref,
  savedHref,
}: {
  shareText: string;
  excelHref: string;
  /** The report saved when the month closed (closed months only). */
  savedHref?: string;
}) {
  const t = useTranslations("statement");
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <Button onClick={() => window.print()}>
        <Printer aria-hidden />
        {t("print")}
      </Button>
      <a
        href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
        target="_blank"
        rel="noreferrer"
        className="inline-flex h-12 items-center gap-2 rounded-[14px] border border-line bg-surface px-5 text-[16px] font-medium transition-colors hover:bg-accent"
      >
        <Send className="size-4" aria-hidden />
        {t("share")}
      </a>
      <a
        href={excelHref}
        download
        className="inline-flex h-12 items-center gap-2 rounded-[14px] border border-line bg-surface px-5 text-[16px] font-medium transition-colors hover:bg-accent"
      >
        <Download className="size-4" aria-hidden />
        {t("excel")}
      </a>
      {savedHref && (
        <a
          href={savedHref}
          download
          className="inline-flex h-12 items-center gap-2 rounded-[14px] border border-line bg-surface px-5 text-[16px] font-medium transition-colors hover:bg-accent"
        >
          <Download className="size-4" aria-hidden />
          {t("savedReport")}
        </a>
      )}
    </div>
  );
}
