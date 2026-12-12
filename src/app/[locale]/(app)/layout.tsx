import { setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { AppDock, DockList } from "@/components/app-dock";

export default async function AppLayout({
  children,
  params,
}: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <>
      <Suspense fallback={<DockList />}>
        <AppDock />
      </Suspense>
      <main className="mx-auto w-full max-w-[1120px] px-4 pt-6 pb-[calc(120px+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 lg:px-8 lg:pt-28 lg:pb-16">
        {children}
      </main>
    </>
  );
}
