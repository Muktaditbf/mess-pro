"use client";

import {
  Banknote,
  History,
  Plus,
  ReceiptText,
  ShoppingBasket,
  UserPlus,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ResponsiveSheet } from "@/components/responsive-sheet";
import { Link } from "@/i18n/navigation";

const actions = [
  { key: "bazar", icon: ShoppingBasket },
  { key: "deposit", icon: Banknote },
  { key: "bill", icon: ReceiptText },
  { key: "guest", icon: UserPlus },
  { key: "due", icon: History },
] as const;

/** The dock's + button: a short menu of things to add, each opening its form. */
export function AddSheet() {
  const t = useTranslations("add");
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-label={t("title")}
        data-tip={t("title")}
        data-open={open || undefined}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="plus flex size-14 items-center justify-center rounded-full bg-tone text-on-tone shadow-[0_10px_22px_var(--tone-glow)]"
      >
        <Plus className="size-6" strokeWidth={2.25} aria-hidden />
      </button>
      <ResponsiveSheet open={open} onOpenChange={setOpen} title={t("title")}>
        <ul className="-mx-3">
          {actions.map(({ key, icon: Icon }) => (
            <li key={key}>
              <Link
                href={`/add/${key}`}
                onClick={() => setOpen(false)}
                className="flex min-h-16 w-full items-center gap-4 rounded-block px-3 text-left transition-colors hover:bg-accent"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-paper text-ink">
                  <Icon className="size-5" strokeWidth={1.75} aria-hidden />
                </span>
                <span className="flex flex-col">
                  <span className="text-[16px] font-medium">{t(key)}</span>
                  <span className="text-[13px] text-ink-muted">
                    {t(`${key}Hint`)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </ResponsiveSheet>
    </>
  );
}
