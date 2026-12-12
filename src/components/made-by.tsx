import { Cinzel } from "next/font/google";

// Only the maker's name uses it, so only latin, one weight, and not preloaded on every page.
const cinzel = Cinzel({ subsets: ["latin"], weight: "700", preload: false });

/** The maker's signature at the end of Today (the owner's design, 2026-12-12). The name is not translated. */
export function MadeBy({ label }: { label: string }) {
  return (
    <p className="flex flex-col items-center gap-1.5 pt-4 text-ink print:hidden">
      <span className="flex items-center gap-2.5 text-[10px] font-semibold tracking-[0.32em] text-ink-muted uppercase">
        <span
          aria-hidden
          className="h-px w-7 bg-gradient-to-r from-transparent to-ink-muted/60"
        />
        {label}
        <span
          aria-hidden
          className="h-px w-7 bg-gradient-to-l from-transparent to-ink-muted/60"
        />
      </span>
      <span
        className={`${cinzel.className} pl-[0.3em] text-[17px] tracking-[0.3em] text-ink`}
      >
        MUKTADI
      </span>
    </p>
  );
}
