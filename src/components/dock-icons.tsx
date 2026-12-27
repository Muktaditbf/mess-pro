import { ClipboardList, LayoutDashboard, Utensils } from "lucide-react";
import type { ReactNode, SVGProps } from "react";
import { TAKA } from "@/components/taka";

type Props = SVGProps<SVGSVGElement>;

function Icon({ children, ...props }: Props & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {children}
    </svg>
  );
}

/** A coin with the taka sign. */
export const TakaCoin = (props: Props) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="9.5" />
    <path
      d={TAKA}
      transform="translate(12 12) scale(10.6)"
      fill="currentColor"
      stroke="none"
    />
  </Icon>
);

/** The mess: a home with someone in it. */
export const MessHome = (props: Props) => (
  <Icon {...props}>
    <path d="m3 10.5 7.7-6.7a2 2 0 0 1 2.6 0l7.7 6.7" />
    <path d="M5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9" />
    <circle cx="12" cy="12" r="2.1" />
    <path d="M8.3 21v-.8a3.7 3.7 0 0 1 7.4 0v.8" />
  </Icon>
);

export { ClipboardList, LayoutDashboard, Utensils };
