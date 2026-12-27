"use client";

import { Search } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

// The palette (and the cmdk library) downloads only the first time someone opens search.
const CommandPalette = dynamic(
  () => import("@/components/command-palette").then((m) => m.CommandPalette),
  { ssr: false },
);

const EVENT = "mess:search";

/** Mounted once (in the dock): opens search on ⌘K / Ctrl+K or when a <SearchButton> is pressed. */
export function SearchHost() {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const show = () => {
      setLoaded(true);
      setOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setLoaded(true);
        setOpen((o) => !o);
      }
    };
    window.addEventListener(EVENT, show);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(EVENT, show);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  return loaded ? <CommandPalette open={open} onOpenChange={setOpen} /> : null;
}

export function SearchButton({ className }: { className?: string }) {
  const t = useTranslations("palette");
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(EVENT))}
      aria-label={t("open")}
      data-tip={t("open")}
      className={cn(
        "flex size-11 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-accent hover:text-ink",
        className,
      )}
    >
      <Search className="size-5" strokeWidth={1.75} aria-hidden />
    </button>
  );
}
