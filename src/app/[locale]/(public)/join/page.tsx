import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { redirect } from "@/i18n/navigation";
import { requireUser } from "@/lib/auth";
import { JoinForm } from "./join-form";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/join">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "join" });
  return { title: t("title") };
}

export default async function JoinPage({
  params,
  searchParams,
}: PageProps<"/[locale]/join">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("join");

  return (
    <div className="mx-auto w-full max-w-md pt-8 sm:pt-16">
      <h1 className="font-heading text-[28px] font-semibold">{t("title")}</h1>
      <Suspense>
        <JoinWithSession locale={locale} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function JoinWithSession({
  locale,
  searchParams,
}: {
  locale: string;
  searchParams: PageProps<"/[locale]/join">["searchParams"];
}) {
  const session = await requireUser(locale);
  if (session.member) redirect({ href: "/today", locale });
  const code = (await searchParams).code;
  const { data: profile } = await session.supabase
    .from("profiles")
    .select("name")
    .single();
  return (
    <JoinForm
      defaultCode={
        typeof code === "string" ? code.toUpperCase().slice(0, 6) : ""
      }
      defaultName={profile?.name ?? ""}
    />
  );
}
