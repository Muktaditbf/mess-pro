import { setRequestLocale } from "next-intl/server";
import { LogoMark, SiteControls } from "@/components/site-controls";
import { Link } from "@/i18n/navigation";

export default async function PublicLayout({
  children,
  params,
}: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[1120px] flex-col px-4 sm:px-6 lg:px-8">
      <header className="flex items-center justify-between py-4">
        <Link
          href="/"
          // Leads to Overview once signed in. Loaded early, it would keep saying "you have no mess" after joining one.
          prefetch={false}
          className="-ml-1 flex h-11 items-center gap-2 rounded-full px-1"
        >
          <LogoMark className="size-7" />
          <span className="font-heading text-[20px] font-bold">Mess Pro</span>
        </Link>
        <SiteControls />
      </header>
      <main className="flex flex-1 flex-col pb-16">{children}</main>
    </div>
  );
}
