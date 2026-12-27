import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({
  icon: Icon,
  text,
  children,
}: {
  icon: LucideIcon;
  text: string;
  /** What to do next: a button or a link. */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-9 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-tone-soft text-tone">
        <Icon className="size-6" strokeWidth={1.75} aria-hidden />
      </span>
      <p className="max-w-xs text-[15px] text-ink-muted">{text}</p>
      {children}
    </div>
  );
}
