import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The hisab khata look (design system: used only on the statement and the math page):
 * faint ruled lines and a thin red margin, like an accounts notebook.
 */
export function KhataPage({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-sheet bg-surface py-6 pr-5 pl-12 shadow-raised sm:pl-16",
        "bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_31px,var(--line)_31px,var(--line)_32px)] bg-[length:100%_32px]",
        "print:rounded-none print:shadow-none",
        className,
      )}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-8 w-0.5 bg-margin-red sm:left-11"
      />
      <div className="relative leading-8">{children}</div>
    </div>
  );
}

export function KhataHeading({ children }: { children: ReactNode }) {
  return (
    <h2 className="mt-8 font-heading text-[18px] leading-8 font-semibold first:mt-0">
      {children}
    </h2>
  );
}

export function KhataLine({
  children,
  strong,
}: {
  children: ReactNode;
  strong?: boolean;
}) {
  return (
    <p className={cn("text-[15px] tabular-nums", strong && "font-semibold")}>
      {children}
    </p>
  );
}
