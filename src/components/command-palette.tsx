"use client";

import {
  Activity,
  Banknote,
  Calculator,
  FileSpreadsheet,
  FileText,
  House,
  ReceiptText,
  Scale,
  Settings,
  Sheet,
  ShoppingBasket,
  Soup,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useRouter } from "@/i18n/navigation";

/** Jump to any page or action. Opened by <SearchHost> (⌘K / Ctrl+K or a search button); loaded only then. */
export function CommandPalette({
  open,
  onOpenChange: setOpen,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("palette");
  const td = useTranslations("dock");
  const ta = useTranslations("forms");
  const tm = useTranslations("moneyPage");
  const tmess = useTranslations("messPage");
  const tmeals = useTranslations("mealsPage");
  const tt = useTranslations("tabs");
  const router = useRouter();

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  const pages: [string, string, LucideIcon][] = [
    ["/today", td("today"), House],
    ["/meals", tt("myMeals"), Soup],
    ["/meals/sheet", tt("mealSheet"), Sheet],
    ["/money", td("money"), Wallet],
    ["/money/deposits", tt("deposits"), Banknote],
    ["/money/costs", tt("costs"), ShoppingBasket],
    ["/money/bills", tt("bills"), ReceiptText],
    ["/money/balances", tm("balances"), Scale],
    ["/money/math", tm("math"), Calculator],
    ["/money/statement", tm("statement"), FileText],
    ["/mess", td("mess"), Users],
    ["/mess/activity", tmess("activity"), Activity],
    ["/mess/import", tt("importExport"), FileSpreadsheet],
    ["/mess/settings", tmess("settings"), Settings],
  ];
  const actions: [string, string, LucideIcon][] = [
    ["/add/bazar", ta("addBazar"), ShoppingBasket],
    ["/add/deposit", ta("addDeposit"), Banknote],
    ["/add/bill", ta("addBill"), ReceiptText],
    ["/add/guest", ta("addGuest"), UserPlus],
    ["/meals", tmeals("away"), Soup],
    ["/mess", tmess("invite"), Users],
  ];

  return (
    <>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title={t("title")}
        description={t("placeholder")}
      >
        <Command>
          <CommandInput placeholder={t("placeholder")} />
          <CommandList>
            <CommandEmpty>{t("empty")}</CommandEmpty>
            {(
              [
                [t("pages"), pages],
                [t("actions"), actions],
              ] as const
            ).map(([heading, items]) => (
              <CommandGroup key={heading} heading={heading}>
                {items.map(([href, label, Icon]) => (
                  <CommandItem
                    key={`${heading}-${label}`}
                    value={label}
                    onSelect={() => go(href)}
                    className="min-h-11 text-[15px]"
                  >
                    <Icon className="size-4" aria-hidden />
                    {label}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
