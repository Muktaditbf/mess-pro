import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { redirect } from "@/i18n/navigation";
import { requireUser } from "@/lib/auth";
import { CreateMessForm } from "./create-form";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/welcome/create">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "createMess" });
  return { title: t("title") };
}

export default async function CreateMessPage({
  params,
}: PageProps<"/[locale]/welcome/create">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("createMess");

  return (
    <div className="mx-auto w-full max-w-md pt-8 sm:pt-16">
      <h1 className="font-heading text-[28px] font-semibold">{t("title")}</h1>
      <Suspense>
        <CreateMessWithName locale={locale} />
      </Suspense>
    </div>
  );
}

async function CreateMessWithName({ locale }: { locale: string }) {
  const session = await requireUser(locale);
  if (session.member) redirect({ href: "/today", locale });
  const { data: profile } = await session.supabase
    .from("profiles")
    .select("name")
    .single();
  return <CreateMessForm defaultName={profile?.name ?? ""} />;
}
